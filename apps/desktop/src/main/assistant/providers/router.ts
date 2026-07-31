import { randomUUID } from 'node:crypto'
import {
  browserProviderCapabilities,
  type BrowserPageProbeResult,
  type BrowserScreenRect,
  type BrowserFamily,
} from '@local-text-assistant/protocols/providers/browser'
import type { PhysicalRect } from '@shared/contracts/context'
import type { ActionContextPort, ContextInspectionPort } from '../actions/ports'
import {
  type BrowserInteractionSession,
  mapBrowserInteraction,
  nativeInteraction,
  type InteractionInspectionPort,
  type InteractionInspectionResult,
  type InteractionSession,
  type NativeInteractionSession,
} from '../interaction'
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
  type BrowserProviderContract,
  type NativeProviderContract,
  type ProviderCapability,
  type ProviderRegistration,
  type ProviderTarget,
} from './types'

type NativeProviderLease = ProviderLease<NativeProviderContract>
type BrowserProviderLease = ProviderLease<BrowserProviderContract>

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

function rectsMatch(
  left: PhysicalRect | null,
  right: BrowserScreenRect,
  displayScaleFactor: number,
): boolean {
  return (
    left !== null &&
    Math.abs(left.x - right.x * displayScaleFactor) <= windowBoundsTolerance &&
    Math.abs(left.y - right.y * displayScaleFactor) <= windowBoundsTolerance &&
    Math.abs(left.width - right.width * displayScaleFactor) <= windowBoundsTolerance &&
    Math.abs(left.height - right.height * displayScaleFactor) <= windowBoundsTolerance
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
  provider: BrowserProviderContract,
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
    rectsMatch(
      activation.foreground.window.bounds,
      proof.browser.bounds,
      activation.foreground.display.scaleFactor,
    ) &&
    titlesMatch(activation.foreground.window.title, proof.tab.title)
  )
}

export class ProviderRouter
  implements
    ContextInspectionPort,
    ActionContextPort,
    CompletionTargetProvider,
    InteractionInspectionPort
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
    const family = browserFamily(activation.foreground.window.executableName)
    if (!family) {
      return this.nativeRoute(activation, 'not-browser')
    }

    const nonce = randomUUID()
    const candidates = this.registry
      .list('browser-page')
      .map((provider) => provider as BrowserProviderContract)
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
              title: activation.foreground.window.title,
              bounds: activation.foreground.window.bounds,
              clientBounds: activation.foreground.window.clientBounds,
              displayScaleFactor: activation.foreground.display.scaleFactor,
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
      snapshotId: proof.snapshotId,
    }
    const lease = new ProviderLease(
      this.registry,
      registration as ProviderRegistration<BrowserProviderContract>,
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

  async inspectInteraction(activationId: string): Promise<InteractionInspectionResult> {
    const foregroundResult = await this.inspectForeground(activationId)
    if (!foregroundResult.ok) {
      return foregroundResult
    }
    const activation: ActivationSnapshot = {
      activationId,
      foreground: foregroundResult.evidence,
      operation: {
        kind: 'interaction.inspect',
        requiredCapabilities: [
          providerCapabilities.inspectContext,
          providerCapabilities.provideGeometry,
          providerCapabilities.captureContext,
        ],
      },
    }
    const route = await this.routeActivation(activation)
    let nativeLease: NativeProviderLease
    if (route.kind === 'browser-page') {
      try {
        const provider = route.lease.useAll(activation.operation.requiredCapabilities)
        const target = route.lease.target
        if (!target || target.kind !== 'browser-page') {
          throw new Error('The browser interaction target is unavailable.')
        }
        const inspection = await provider.inspectContext({
          activationId,
          target: {
            tabId: target.tabId,
            documentId: target.documentId,
            revision: target.documentRevision,
            frameId: target.frameId,
          },
        })
        if (
          inspection.sessionId !== target.sessionId ||
          inspection.target.tabId !== target.tabId ||
          inspection.target.documentId !== target.documentId ||
          inspection.target.revision !== target.documentRevision ||
          inspection.target.frameId !== target.frameId
        ) {
          throw new Error('The browser interaction target changed during inspection.')
        }
        const verified = await this.inspectForeground(activationId, true)
        if (
          !verified.ok ||
          verified.evidence.window.hwnd !== activation.foreground.window.hwnd ||
          verified.evidence.window.processId !== activation.foreground.window.processId ||
          verified.evidence.focusWindow?.hwnd !== activation.foreground.focusWindow?.hwnd
        ) {
          throw new Error('The foreground browser target changed during inspection.')
        }
        const context = {
          kind: 'browser-page' as const,
          activationId,
          target,
          ...mapBrowserInteraction(inspection, verified.evidence),
        }
        if (!provider.capabilities.has(providerCapabilities.editContext)) {
          context.editor.isEditable = false
        }
        let targetToken: string | null = null
        return {
          ok: true,
          session: this.interactionSession(route.lease, {
            kind: 'browser-page',
            context,
            captureContext: async () => {
              const source = await route.lease
                .use(providerCapabilities.captureContext)
                .captureContext({
                  activationId,
                  snapshotId: target.snapshotId,
                  target: {
                    tabId: target.tabId,
                    documentId: target.documentId,
                    revision: target.documentRevision,
                    frameId: target.frameId,
                  },
                })
              const document = source.context.documents.find(
                (candidate) => candidate.documentId === target.documentId,
              )
              if (
                source.context.interaction.focusedDocumentId !== target.documentId ||
                !document ||
                document.revision !== target.documentRevision ||
                document.access.status !== 'captured'
              ) {
                throw new Error('The browser interaction target changed during capture.')
              }
              return source
            },
            prepareEdit: async (operation) => {
              const editProvider = route.lease.use(providerCapabilities.editContext)
              const result = await editProvider.prepareEdit({
                activationId,
                target: {
                  tabId: target.tabId,
                  documentId: target.documentId,
                  revision: target.documentRevision,
                  frameId: target.frameId,
                },
                operation,
              })
              if (!route.lease.isValid() && result.ok) {
                void editProvider
                  .releaseEdit({ targetToken: result.targetToken })
                  .catch((error) =>
                    console.error('Could not release stale browser edit target.', error),
                  )
                return {
                  ok: false,
                  error: {
                    code: 'target-invalid' as const,
                    message: 'The browser interaction session ended.',
                  },
                }
              }
              targetToken = result.ok ? result.targetToken : null
              return result
            },
            applyTextEdit: async (text) => {
              if (!targetToken) {
                return {
                  ok: false,
                  error: {
                    code: 'target-invalid',
                    message: 'The browser edit target is unavailable.',
                  },
                }
              }
              const result = await route.lease
                .use(providerCapabilities.editContext)
                .applyEdit({ targetToken, text })
              if (
                result.ok ||
                ['target-invalid', 'unsupported', 'failed'].includes(result.error.code)
              ) {
                targetToken = null
              }
              return result
            },
            releaseEdit: () => {
              if (!targetToken || !route.lease.isValid()) {
                targetToken = null
                return
              }
              const token = targetToken
              targetToken = null
              void route.lease
                .use(providerCapabilities.editContext)
                .releaseEdit({ targetToken: token })
                .catch((error) => console.error('Could not release browser edit target.', error))
            },
          }),
        }
      } catch (error) {
        console.warn('Could not inspect the browser interaction target.', error)
        route.lease.release()
        await this.verifyForegroundWindow(activation)
        nativeLease = this.nativeRoute(activation, 'no-browser-proof').lease
      }
    } else {
      nativeLease = route.lease
    }

    try {
      const result = await nativeLease
        .use(providerCapabilities.inspectContext)
        .inspectContext(activationId)
      if (!result.ok) {
        nativeLease.release()
        return result
      }
      if (
        result.inspection.window.hwnd !== activation.foreground.window.hwnd ||
        result.inspection.window.processId !== activation.foreground.window.processId
      ) {
        throw new Error('The foreground window changed during interaction inspection.')
      }
      return {
        ok: true,
        session: this.interactionSession(nativeLease, {
          kind: 'native-application',
          context: nativeInteraction(result.inspection),
        }),
      }
    } catch (error) {
      nativeLease.release()
      throw error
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
      registration as ProviderRegistration<NativeProviderContract>,
      target,
    )
  }

  private nativeRoute(
    activation: ActivationSnapshot,
    reason: Extract<ProviderRoute, { kind: 'native-application' }>['reason'],
  ): Extract<ProviderRoute, { kind: 'native-application' }> {
    const lease = this.acquire({
      kind: 'native-application',
      windowHandle: activation.foreground.window.hwnd,
      processId: activation.foreground.window.processId,
      executableName: activation.foreground.window.executableName,
    })
    lease.useAll(activation.operation.requiredCapabilities)
    return { kind: 'native-application', reason, lease }
  }

  private async verifyForegroundWindow(activation: ActivationSnapshot): Promise<void> {
    const result = await this.inspectForeground(activation.activationId)
    if (
      !result.ok ||
      result.evidence.window.hwnd !== activation.foreground.window.hwnd ||
      result.evidence.window.processId !== activation.foreground.window.processId
    ) {
      throw new Error('The foreground window changed while selecting a provider.')
    }
  }

  private async inspectForeground(activationId: string, includeFocusedDocumentBounds = false) {
    const lease = this.acquire()
    try {
      return await lease
        .use(providerCapabilities.inspectForeground)
        .inspectForeground(activationId, includeFocusedDocumentBounds)
    } finally {
      lease.release()
    }
  }

  private interactionSession(
    lease: ProviderLease,
    input:
      | {
          kind: 'native-application'
          context: NativeInteractionSession['context']
        }
      | {
          kind: 'browser-page'
          context: BrowserInteractionSession['context']
          captureContext: BrowserInteractionSession['captureContext']
          prepareEdit: BrowserInteractionSession['prepareEdit']
          applyTextEdit: BrowserInteractionSession['applyTextEdit']
          releaseEdit(): void
        },
  ): InteractionSession {
    let released = false
    const listeners = new Set<() => void>()
    const disposeRegistry = this.registry.onChanged(() => {
      if (!lease.isValid()) {
        for (const listener of listeners) {
          listener()
        }
      }
    })
    const lifecycle = {
      onInvalidated: (listener: () => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      release: () => {
        if (released) {
          return
        }
        released = true
        if (input.kind === 'browser-page') {
          input.releaseEdit()
        }
        listeners.clear()
        disposeRegistry()
        lease.release()
      },
    }
    if (input.kind === 'browser-page') {
      return {
        kind: 'browser-page',
        context: input.context,
        captureContext: input.captureContext,
        prepareEdit: input.prepareEdit,
        applyTextEdit: input.applyTextEdit,
        ...lifecycle,
      }
    }
    return {
      kind: 'native-application',
      context: input.context,
      ...lifecycle,
    }
  }

  private contextProvider(
    contextToken: string,
    requiredCapability: ProviderCapability,
  ): NativeProviderContract {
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
    subscribe: (provider: NativeProviderContract) => () => void,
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
