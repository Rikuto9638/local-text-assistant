import { randomUUID } from 'node:crypto'
import {
  browserProviderCapabilities,
  type BrowserPageProbeResult,
  type BrowserScreenRect,
  type BrowserFamily,
} from '@local-text-assistant/protocols/providers/browser'
import type { PhysicalRect } from '@shared/contracts/context'
import type { ActionContextPort, ContextInspectionPort } from '../actions/ports'
import type {
  CompletionTargetCaptureResult,
  CompletionTargetProvider,
  CompletionTargetSession,
} from '../completion/ports'
import { ProviderLease } from './lease'
import type { ProviderRegistry } from './registry'
import {
  providerCapabilities,
  type ActivationSnapshot,
  type BrowserPageProviderContract,
  type NativeApplicationProviderContract,
  type ProviderCapability,
  type ProviderRegistration,
  type ProviderTarget,
} from './types'

type NativeProviderLease = ProviderLease<NativeApplicationProviderContract>
type BrowserProviderLease = ProviderLease<BrowserPageProviderContract>

export type ProviderRoute =
  | {
      kind: 'native-application'
      reason: 'not-browser' | 'no-browser-proof' | 'ambiguous-browser-proof'
      lease: NativeProviderLease
    }
  | {
      kind: 'browser-page'
      reason: 'unique-browser-proof'
      lease: BrowserProviderLease
    }

const browserExecutables: Readonly<Record<string, BrowserFamily>> = {
  'brave.exe': 'chromium',
  'chrome.exe': 'chromium',
  'chromium.exe': 'chromium',
  'firefox.exe': 'firefox',
  'msedge.exe': 'chromium',
  'opera.exe': 'chromium',
  'vivaldi.exe': 'chromium',
}
const windowBoundsTolerance = 16

function browserFamily(executableName: string | null): BrowserFamily | null {
  return executableName ? (browserExecutables[executableName.toLowerCase()] ?? null) : null
}

function rectsMatch(left: PhysicalRect | null, right: BrowserScreenRect): boolean {
  return (
    left !== null &&
    Math.abs(left.x - right.x) <= windowBoundsTolerance &&
    Math.abs(left.y - right.y) <= windowBoundsTolerance &&
    Math.abs(left.width - right.width) <= windowBoundsTolerance &&
    Math.abs(left.height - right.height) <= windowBoundsTolerance
  )
}

function titlesMatch(windowTitle: string, tabTitle: string): boolean {
  const window = windowTitle.trim().toLocaleLowerCase()
  const tab = tabTitle.trim().toLocaleLowerCase()
  return tab.length === 0 || window.includes(tab)
}

function proofMatches(
  proof: BrowserPageProbeResult,
  activation: ActivationSnapshot,
  provider: BrowserPageProviderContract,
  family: BrowserFamily,
  nonce: string,
): proof is Extract<BrowserPageProbeResult, { owned: true }> {
  return (
    proof.owned &&
    proof.activationId === activation.activationId &&
    proof.nonce === nonce &&
    proof.sessionId === provider.identity.sessionId &&
    proof.browser.family === family &&
    proof.browser.windowId === proof.tab.windowId &&
    rectsMatch(activation.foregroundWindow.bounds, proof.browser.bounds) &&
    titlesMatch(activation.foregroundWindow.title, proof.tab.title)
  )
}

export class ProviderRouter
  implements ContextInspectionPort, ActionContextPort, CompletionTargetProvider
{
  private readonly contextLeases = new Map<string, NativeProviderLease>()
  private readonly observerLeases = new Map<string, NativeProviderLease>()
  private readonly subscriptions = new Set<() => void>()
  private disposed = false

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly nativeProviderId: string,
  ) {}

  async routeActivation(activation: ActivationSnapshot): Promise<ProviderRoute> {
    const family = browserFamily(activation.foregroundWindow.executableName)
    if (!family) {
      return this.nativeRoute(activation, 'not-browser')
    }

    const nonce = randomUUID()
    const candidates = this.registry
      .list('browser-page')
      .map((provider) => provider as BrowserPageProviderContract)
      .filter((provider) => provider.identity.browser.family === family)
      .filter(
        (provider) =>
          provider.capabilities.has(browserProviderCapabilities.probePage) &&
          activation.operation.requiredCapabilities.every((capability) =>
            provider.capabilities.has(capability),
          ),
      )
    const probes = await Promise.all(
      candidates.map(async (provider) => {
        try {
          const proof = await provider.probePage({
            activationId: activation.activationId,
            nonce,
            browserFamily: family,
            foregroundWindow: {
              title: activation.foregroundWindow.title,
              bounds: activation.foregroundWindow.bounds,
              clientBounds: activation.foregroundWindow.clientBounds,
              displayScaleFactor: activation.displayScaleFactor,
            },
            requiredCapabilities: [...activation.operation.requiredCapabilities],
          })
          return proofMatches(proof, activation, provider, family, nonce)
            ? { provider, proof }
            : null
        } catch (error) {
          console.warn('Could not probe a browser extension.', {
            activationId: activation.activationId,
            providerId: provider.id,
            error,
          })
          return null
        }
      }),
    )

    await this.verifyForegroundWindow(activation)
    const matches = probes.filter((probe) => probe !== null)
    if (matches.length !== 1) {
      if (matches.length > 1) {
        console.warn('Multiple browser extensions claimed the same activation target.', {
          activationId: activation.activationId,
          providerIds: matches.map(({ provider }) => provider.id),
        })
      }
      return this.nativeRoute(
        activation,
        matches.length === 0 ? 'no-browser-proof' : 'ambiguous-browser-proof',
      )
    }

    const { provider, proof } = matches[0]
    const registration = this.registry.get(provider.id)
    if (!registration || registration.provider !== provider) {
      throw new Error('The selected browser extension disconnected during routing.')
    }
    const target: ProviderTarget = {
      kind: 'browser-page',
      endpointId: provider.id,
      instanceId: provider.identity.instanceId,
      sessionId: provider.identity.sessionId,
      tabId: proof.tab.id,
      documentId: proof.targetDocument.documentId,
      documentRevision: proof.targetDocument.revision,
      frameId: proof.targetDocument.frameId,
    }
    const lease = new ProviderLease(
      this.registry,
      registration as ProviderRegistration<BrowserPageProviderContract>,
      target,
    )
    lease.useAll(activation.operation.requiredCapabilities)
    return {
      kind: 'browser-page',
      reason: 'unique-browser-proof',
      lease,
    }
  }

  inspectContext: ContextInspectionPort['inspectContext'] = async (activationId) => {
    const lease = this.acquire()
    try {
      return await lease.use(providerCapabilities.inspectContext).inspectContext(activationId)
    } finally {
      lease.release()
    }
  }

  captureRich: ActionContextPort['captureRich'] = async (activationId) => {
    const lease = this.acquire()
    try {
      const result = await lease.use(providerCapabilities.captureContext).captureRich(activationId)
      const contextToken = result.ok ? result.capture.contextToken : null
      if (!contextToken) {
        lease.release()
        return result
      }
      if (this.contextLeases.has(contextToken)) {
        throw new Error(`Context token "${contextToken}" is already active.`)
      }
      this.contextLeases.set(contextToken, lease)
      return result
    } catch (error) {
      lease.release()
      throw error
    }
  }

  restoreContext: ActionContextPort['restoreContext'] = (contextToken) =>
    this.contextProvider(contextToken, providerCapabilities.editContext).restoreContext(
      contextToken,
    )

  applyTextEdit: ActionContextPort['applyTextEdit'] = (contextToken, operation, text) =>
    this.contextProvider(contextToken, providerCapabilities.editContext).applyTextEdit(
      contextToken,
      operation,
      text,
    )

  releaseContext: ActionContextPort['releaseContext'] = async (contextToken) => {
    const lease = this.contextLeases.get(contextToken)
    if (!lease) {
      throw new Error(`Context token "${contextToken}" does not have an active provider lease.`)
    }
    this.contextLeases.delete(contextToken)
    try {
      return await lease.use(providerCapabilities.captureContext).releaseContext(contextToken)
    } finally {
      lease.release()
    }
  }

  captureTarget: CompletionTargetProvider['captureTarget'] = async (activationId) => {
    const lease = this.acquire()
    try {
      const result = await lease
        .use(providerCapabilities.captureCompletion)
        .captureTarget(activationId)
      if (!result.ok) {
        lease.release()
        return result
      }
      return {
        ok: true,
        session: this.wrapCompletionSession(lease, result.session),
      } satisfies CompletionTargetCaptureResult
    } catch (error) {
      lease.release()
      throw error
    }
  }

  startInputObservation: CompletionTargetProvider['startInputObservation'] = async (observerId) => {
    if (this.observerLeases.has(observerId)) {
      throw new Error(`Input observer "${observerId}" is already active.`)
    }
    const lease = this.acquire()
    try {
      const started = await lease
        .use(providerCapabilities.observeInput)
        .startInputObservation(observerId)
      if (started) {
        this.observerLeases.set(observerId, lease)
      } else {
        lease.release()
      }
      return started
    } catch (error) {
      lease.release()
      throw error
    }
  }

  stopInputObservation: CompletionTargetProvider['stopInputObservation'] = async (observerId) => {
    const lease = this.observerLeases.get(observerId)
    if (!lease) {
      return false
    }
    this.observerLeases.delete(observerId)
    try {
      return await lease.use(providerCapabilities.observeInput).stopInputObservation(observerId)
    } finally {
      lease.release()
    }
  }

  onInputActivity: CompletionTargetProvider['onInputActivity'] = (listener) =>
    this.subscribe(providerCapabilities.observeInput, (provider) =>
      provider.onInputActivity(listener),
    )

  onInputCommandRequested: CompletionTargetProvider['onInputCommandRequested'] = (listener) =>
    this.subscribe(providerCapabilities.interceptInput, (provider) =>
      provider.onInputCommandRequested(listener),
    )

  onInputInterceptionDismissed: CompletionTargetProvider['onInputInterceptionDismissed'] = (
    listener,
  ) =>
    this.subscribe(providerCapabilities.interceptInput, (provider) =>
      provider.onInputInterceptionDismissed(listener),
    )

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true

    for (const dispose of this.subscriptions) {
      dispose()
    }
    for (const [observerId, lease] of this.observerLeases) {
      this.observerLeases.delete(observerId)
      void lease
        .use(providerCapabilities.observeInput)
        .stopInputObservation(observerId)
        .catch((error) => console.error('Could not stop provider input observation.', error))
        .finally(() => lease.release())
    }
    for (const [contextToken, lease] of this.contextLeases) {
      this.contextLeases.delete(contextToken)
      void lease
        .use(providerCapabilities.captureContext)
        .releaseContext(contextToken)
        .catch((error) => console.error('Could not release provider context.', error))
        .finally(() => lease.release())
    }
  }

  private acquire(target: ProviderTarget | null = null): NativeProviderLease {
    if (this.disposed) {
      throw new Error('The provider router has been disposed.')
    }
    const registration = this.registry.get(this.nativeProviderId)
    if (!registration) {
      throw new Error(`Provider "${this.nativeProviderId}" is not registered.`)
    }
    if (registration.provider.kind !== 'native-application') {
      throw new Error(
        `Provider "${registration.provider.id}" is not a native application provider.`,
      )
    }
    return new ProviderLease(
      this.registry,
      registration as ProviderRegistration<NativeApplicationProviderContract>,
      target,
    )
  }

  private nativeRoute(
    activation: ActivationSnapshot,
    reason: Extract<ProviderRoute, { kind: 'native-application' }>['reason'],
  ): Extract<ProviderRoute, { kind: 'native-application' }> {
    const lease = this.acquire({
      kind: 'native-application',
      windowHandle: activation.foregroundWindow.hwnd,
      processId: activation.foregroundWindow.processId,
      executableName: activation.foregroundWindow.executableName,
    })
    lease.useAll(activation.operation.requiredCapabilities)
    return { kind: 'native-application', reason, lease }
  }

  private async verifyForegroundWindow(activation: ActivationSnapshot): Promise<void> {
    const lease = this.acquire()
    try {
      const result = await lease
        .use(providerCapabilities.inspectContext)
        .inspectContext(activation.activationId)
      if (
        !result.ok ||
        result.inspection.window.hwnd !== activation.foregroundWindow.hwnd ||
        result.inspection.window.processId !== activation.foregroundWindow.processId
      ) {
        throw new Error('The foreground window changed while selecting a provider.')
      }
    } finally {
      lease.release()
    }
  }

  private contextProvider(
    contextToken: string,
    requiredCapability: ProviderCapability,
  ): NativeApplicationProviderContract {
    const lease = this.contextLeases.get(contextToken)
    if (!lease) {
      throw new Error(`Context token "${contextToken}" does not have an active provider lease.`)
    }
    return lease.use(requiredCapability)
  }

  private wrapCompletionSession(
    lease: NativeProviderLease,
    session: CompletionTargetSession,
  ): CompletionTargetSession {
    let released = false
    const use = (capability: ProviderCapability): void => {
      if (released) {
        throw new Error('The completion target session has been released.')
      }
      lease.use(capability)
    }
    return {
      context: session.context,
      activateInputInterception: (input) => {
        use(providerCapabilities.interceptInput)
        return session.activateInputInterception(input)
      },
      deactivateInputInterception: (sessionId) => {
        use(providerCapabilities.interceptInput)
        return session.deactivateInputInterception(sessionId)
      },
      insertText: (text) => {
        use(providerCapabilities.editContext)
        return session.insertText(text)
      },
      release: async () => {
        if (released) {
          return false
        }
        lease.use(providerCapabilities.captureCompletion)
        released = true
        try {
          return await session.release()
        } finally {
          lease.release()
        }
      },
    }
  }

  private subscribe(
    capability: ProviderCapability,
    subscribe: (provider: NativeApplicationProviderContract) => () => void,
  ): () => void {
    const lease = this.acquire()
    let disposeProviderSubscription: () => void
    try {
      disposeProviderSubscription = subscribe(lease.use(capability))
    } catch (error) {
      lease.release()
      throw error
    }
    let disposed = false
    const dispose = (): void => {
      if (disposed) {
        return
      }
      disposed = true
      this.subscriptions.delete(dispose)
      disposeProviderSubscription()
      lease.release()
    }
    this.subscriptions.add(dispose)
    return dispose
  }
}
