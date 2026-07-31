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
  CompletionActivity,
  CompletionCommand,
  CompletionInterceptionDismissed,
  CompletionTargetCaptureResult,
  CompletionTargetProvider,
  CompletionTargetSession,
} from '../completion/ports'
import { projectBrowserContext } from '../context/projection'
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
type BrowserObserver = {
  observerId: string
  providerId: string
  lease: BrowserProviderLease
  disposers: Array<() => void>
}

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
const writableBrowserEditorKinds = new Set(['input', 'textarea', 'contenteditable'])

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
  private readonly observerIds = new Set<string>()
  private readonly browserObservers = new Map<string, BrowserObserver>()
  private readonly activityListeners = new Set<(activity: CompletionActivity) => void>()
  private readonly commandListeners = new Set<(command: CompletionCommand) => void>()
  private readonly interceptionDismissedListeners = new Set<
    (dismissed: CompletionInterceptionDismissed) => void
  >()
  private readonly subscriptions = new Set<() => void>()
  private disposed = false

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly nativeProviderId: string,
  ) {
    this.subscriptions.add(
      registry.onChanged(() => {
        for (const observerId of this.observerIds) {
          void this.reconcileBrowserObservers(observerId).catch((error) =>
            console.error('Could not update browser input observation.', error),
          )
        }
      }),
    )
  }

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
        if (
          !provider.capabilities.has(providerCapabilities.editContext) ||
          !writableBrowserEditorKinds.has(inspection.interaction.focusedElement.editorKind)
        ) {
          context.editor.isEditable = false
        }
        let currentTarget = target
        let targetToken: string | null = null
        return {
          ok: true,
          session: this.interactionSession(route.lease, {
            kind: 'browser-page',
            context,
            captureContext: async () => {
              const foreground = await this.inspectForeground(activationId, true)
              if (
                !foreground.ok ||
                foreground.evidence.window.hwnd !== activation.foreground.window.hwnd ||
                foreground.evidence.window.processId !== activation.foreground.window.processId
              ) {
                throw new Error('The foreground browser target changed before capture.')
              }
              const family = browserFamily(foreground.evidence.window.executableName)
              if (!family || family !== provider.identity.browser.family) {
                throw new Error('The foreground browser family changed before capture.')
              }
              const refreshedActivation = {
                ...activation,
                foreground: foreground.evidence,
              }
              const nonce = randomUUID()
              const proof = await route.lease
                .useAll(activation.operation.requiredCapabilities)
                .probePage({
                  activationId,
                  nonce,
                  browserFamily: family,
                  foregroundWindow: {
                    title: foreground.evidence.window.title,
                    bounds: foreground.evidence.window.bounds,
                    clientBounds: foreground.evidence.window.clientBounds,
                    displayScaleFactor: foreground.evidence.display.scaleFactor,
                  },
                  requiredCapabilities: [...activation.operation.requiredCapabilities],
                })
              if (
                !proofMatches(proof, refreshedActivation, provider, family, nonce) ||
                proof.tab.id !== target.tabId ||
                proof.targetDocument.documentId !== target.documentId ||
                proof.targetDocument.frameId !== target.frameId
              ) {
                throw new Error('The browser interaction target changed before capture.')
              }
              currentTarget = {
                ...target,
                documentRevision: proof.targetDocument.revision,
                snapshotId: proof.snapshotId,
              }
              const source = await route.lease
                .use(providerCapabilities.captureContext)
                .captureContext({
                  activationId,
                  snapshotId: currentTarget.snapshotId,
                  target: {
                    tabId: currentTarget.tabId,
                    documentId: currentTarget.documentId,
                    revision: currentTarget.documentRevision,
                    frameId: currentTarget.frameId,
                  },
                })
              const document = source.context.documents.find(
                (candidate) => candidate.documentId === currentTarget.documentId,
              )
              if (
                source.context.interaction.focusedDocumentId !== currentTarget.documentId ||
                !document ||
                document.revision !== currentTarget.documentRevision ||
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
                  tabId: currentTarget.tabId,
                  documentId: currentTarget.documentId,
                  revision: currentTarget.documentRevision,
                  frameId: currentTarget.frameId,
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
        return {
          ok: false,
          error: {
            code: 'browserExtensionCaptureFailed',
            debugMessage: error instanceof Error ? error.message : String(error),
            capturedAt: activation.foreground.capturedAt,
            triggerPoint: activation.foreground.triggerPoint,
          },
        }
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
    const foregroundResult = await this.inspectForeground(activationId)
    if (!foregroundResult.ok) {
      return foregroundResult
    }
    const activation: ActivationSnapshot = {
      activationId,
      foreground: foregroundResult.evidence,
      operation: {
        kind: 'completion.capture',
        requiredCapabilities: [
          providerCapabilities.inspectContext,
          providerCapabilities.provideGeometry,
          providerCapabilities.captureContext,
          providerCapabilities.editContext,
          providerCapabilities.captureCompletion,
          providerCapabilities.observeInput,
          providerCapabilities.interceptInput,
        ],
      },
    }
    const route = await this.routeActivation(activation)
    let lease: NativeProviderLease
    if (route.kind === 'browser-page') {
      try {
        const session = await this.captureBrowserCompletion(activation, route.lease)
        if (!session) {
          route.lease.release()
          return {
            ok: false,
            error: {
              code: 'completionUnsupported',
              debugMessage: 'The focused browser editor supports read-only actions only.',
              capturedAt: activation.foreground.capturedAt,
              triggerPoint: activation.foreground.triggerPoint,
            },
          }
        }
        return {
          ok: true,
          session: this.wrapCompletionSession(route.lease, session),
        }
      } catch (error) {
        console.warn('Could not capture the browser completion target.', error)
        route.lease.release()
        return {
          ok: false,
          error: {
            code: 'browserExtensionCaptureFailed',
            debugMessage: error instanceof Error ? error.message : String(error),
            capturedAt: activation.foreground.capturedAt,
            triggerPoint: activation.foreground.triggerPoint,
          },
        }
      }
    } else {
      lease = route.lease
    }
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

  private async captureBrowserCompletion(
    activation: ActivationSnapshot,
    lease: BrowserProviderLease,
  ): Promise<CompletionTargetSession | null> {
    const provider = lease.useAll(activation.operation.requiredCapabilities)
    const target = lease.target
    if (!target || target.kind !== 'browser-page') {
      throw new Error('The browser completion target is unavailable.')
    }
    const identity = {
      tabId: target.tabId,
      documentId: target.documentId,
      revision: target.documentRevision,
      frameId: target.frameId,
    }
    const inspection = await provider.inspectContext({
      activationId: activation.activationId,
      target: identity,
    })
    if (
      inspection.sessionId !== target.sessionId ||
      inspection.target.tabId !== target.tabId ||
      inspection.target.documentId !== target.documentId ||
      inspection.target.revision !== target.documentRevision ||
      inspection.target.frameId !== target.frameId
    ) {
      throw new Error('The browser completion target changed during inspection.')
    }
    if (!writableBrowserEditorKinds.has(inspection.interaction.focusedElement.editorKind)) {
      return null
    }
    const verified = await this.inspectForeground(activation.activationId, true)
    if (
      !verified.ok ||
      verified.evidence.window.hwnd !== activation.foreground.window.hwnd ||
      verified.evidence.window.processId !== activation.foreground.window.processId ||
      verified.evidence.focusWindow?.hwnd !== activation.foreground.focusWindow?.hwnd
    ) {
      throw new Error('The foreground browser target changed during completion inspection.')
    }
    const interaction = mapBrowserInteraction(inspection, verified.evidence)
    if (
      !interaction.editor.isEditable ||
      interaction.selection.status !== 'empty' ||
      interaction.editor.caretPosition !== 'end' ||
      inspection.interaction.focusedElement.caretRect === null ||
      interaction.editor.contentStatus !== 'nonEmpty'
    ) {
      throw new Error('The focused browser editor is not eligible for completion.')
    }

    const capture = await provider.captureContext({
      activationId: activation.activationId,
      snapshotId: target.snapshotId,
      target: identity,
    })
    const document = capture.context.documents.find(
      (candidate) => candidate.documentId === target.documentId,
    )
    const editor = capture.context.interaction.editor
    if (
      capture.context.interaction.focusedDocumentId !== target.documentId ||
      capture.context.interaction.selection.status !== 'empty' ||
      !document ||
      document.revision !== target.documentRevision ||
      document.access.status !== 'captured' ||
      !editor ||
      editor.value.trim().length === 0
    ) {
      throw new Error('The browser completion context changed during capture.')
    }
    const editorAtEnd =
      editor.selectionStart !== null &&
      editor.selectionStart === editor.selectionEnd &&
      editor.selectionEnd === editor.value.length
    if (!editorAtEnd) {
      throw new Error('The browser completion caret is no longer at the end.')
    }
    const prepared = await provider.prepareEdit({
      activationId: activation.activationId,
      target: identity,
      operation: 'insertAtCaret',
    })
    if (!prepared.ok) {
      throw new Error(prepared.error.message)
    }
    let targetToken: string | null = prepared.targetToken
    return {
      context: projectBrowserContext(capture.context),
      anchor: interaction.anchor,
      canApply: true,
      insertion: {
        targetId: JSON.stringify([
          target.endpointId,
          target.sessionId,
          target.tabId,
          target.frameId,
          target.documentId,
          editor.nodeId,
        ]),
        before: editor.value,
        after: '',
        beforeTruncated: false,
        afterTruncated: false,
      },
      activateInputInterception: async (input) => {
        if (!targetToken) {
          return {
            ok: false,
            error: {
              code: 'contextInvalid',
              debugMessage: 'The browser completion target is unavailable.',
            },
          }
        }
        const active = await provider.activateInputInterception({
          sessionId: input.sessionId,
          targetToken,
        })
        return active
          ? { ok: true }
          : {
              ok: false,
              error: {
                code: 'inputUnavailable',
                debugMessage: 'The browser could not intercept completion input.',
              },
            }
      },
      deactivateInputInterception: (sessionId) =>
        provider.deactivateInputInterception({ sessionId }),
      applyTextEdit: async (text) => {
        if (!targetToken) {
          return {
            ok: false,
            error: {
              code: 'contextInvalid',
              debugMessage: 'The browser completion target is unavailable.',
            },
          }
        }
        const result = await provider.applyEdit({ targetToken, text })
        if (result.ok) {
          targetToken = null
          return { ok: true }
        }
        if (result.error.code !== 'rejected') {
          targetToken = null
        }
        return {
          ok: false,
          error: {
            code:
              result.error.code === 'target-invalid'
                ? 'contextInvalid'
                : result.error.code === 'unsupported'
                  ? 'editUnsupported'
                  : 'textEditFailed',
            debugMessage: result.error.message,
          },
        }
      },
      onInvalidated: () => () => undefined,
      release: async () => {
        if (!targetToken || !lease.isValid()) {
          targetToken = null
          return true
        }
        const token = targetToken
        targetToken = null
        return (await provider.releaseEdit({ targetToken: token })).released
      },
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
        this.observerIds.add(observerId)
        await this.reconcileBrowserObservers(observerId)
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
    this.observerIds.delete(observerId)
    await this.stopBrowserObservers(observerId)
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
    this.listenWithNative(
      this.activityListeners,
      listener,
      providerCapabilities.observeInput,
      (provider) => provider.onInputActivity(listener),
    )

  onInputCommandRequested: CompletionTargetProvider['onInputCommandRequested'] = (listener) =>
    this.listenWithNative(
      this.commandListeners,
      listener,
      providerCapabilities.interceptInput,
      (provider) => provider.onInputCommandRequested(listener),
    )

  onInputInterceptionDismissed: CompletionTargetProvider['onInputInterceptionDismissed'] = (
    listener,
  ) =>
    this.listenWithNative(
      this.interceptionDismissedListeners,
      listener,
      providerCapabilities.interceptInput,
      (provider) => provider.onInputInterceptionDismissed(listener),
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
      this.observerIds.delete(observerId)
      this.observerLeases.delete(observerId)
      void lease
        .use(providerCapabilities.observeInput)
        .stopInputObservation(observerId)
        .catch((error) => console.error('Could not stop provider input observation.', error))
        .finally(() => lease.release())
    }
    for (const observer of this.browserObservers.values()) {
      this.stopBrowserObserver(observer)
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
    lease: ProviderLease,
    session: CompletionTargetSession,
  ): CompletionTargetSession {
    let released = false
    const listeners = new Set<() => void>()
    const disposeSessionInvalidation = session.onInvalidated(() => {
      for (const listener of listeners) {
        listener()
      }
    })
    const disposeRegistry = this.registry.onChanged(() => {
      if (!lease.isValid()) {
        for (const listener of listeners) {
          listener()
        }
      }
    })
    const use = (capability: ProviderCapability): void => {
      if (released) {
        throw new Error('The completion target session has been released.')
      }
      lease.use(capability)
    }
    return {
      context: session.context,
      anchor: session.anchor,
      insertion: session.insertion,
      canApply: session.canApply,
      activateInputInterception: (input) => {
        use(providerCapabilities.interceptInput)
        return session.activateInputInterception(input)
      },
      deactivateInputInterception: (sessionId) => {
        use(providerCapabilities.interceptInput)
        return session.deactivateInputInterception(sessionId)
      },
      applyTextEdit: (text) => {
        use(providerCapabilities.editContext)
        return session.applyTextEdit(text)
      },
      onInvalidated: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      release: async () => {
        if (released) {
          return false
        }
        released = true
        try {
          return lease.isValid() ? await session.release() : false
        } finally {
          listeners.clear()
          disposeSessionInvalidation()
          disposeRegistry()
          lease.release()
        }
      },
    }
  }

  private listenWithNative<T>(
    listeners: Set<(value: T) => void>,
    listener: (value: T) => void,
    capability: ProviderCapability,
    subscribe: (provider: NativeProviderContract) => () => void,
  ): () => void {
    listeners.add(listener)
    const disposeNative = this.subscribe(capability, subscribe)
    return () => {
      listeners.delete(listener)
      disposeNative()
    }
  }

  private browserObserverKey(observerId: string, providerId: string): string {
    return `${observerId}:${providerId}`
  }

  private async reconcileBrowserObservers(observerId: string): Promise<void> {
    if (!this.observerIds.has(observerId) || this.disposed) {
      return
    }
    const providers = this.registry
      .list('browser-page')
      .map((provider) => provider as BrowserProviderContract)
      .filter((provider) => provider.capabilities.has(providerCapabilities.observeInput))
    const providerIds = new Set(providers.map((provider) => provider.id))
    for (const observer of this.browserObservers.values()) {
      if (
        observer.observerId === observerId &&
        (!providerIds.has(observer.providerId) || !observer.lease.isValid())
      ) {
        this.stopBrowserObserver(observer)
      }
    }
    for (const provider of providers) {
      const key = this.browserObserverKey(observerId, provider.id)
      if (this.browserObservers.has(key)) {
        continue
      }
      const registration = this.registry.get(provider.id)
      if (!registration || registration.provider !== provider) {
        continue
      }
      const lease = new ProviderLease(
        this.registry,
        registration as ProviderRegistration<BrowserProviderContract>,
      )
      try {
        if (
          !(await lease.use(providerCapabilities.observeInput).startInputObservation(observerId))
        ) {
          lease.release()
          continue
        }
        const observer: BrowserObserver = {
          observerId,
          providerId: provider.id,
          lease,
          disposers: [
            provider.onInputActivity((activity) => {
              for (const listener of this.activityListeners) {
                listener(activity)
              }
            }),
            provider.onInputCommandRequested((command) => {
              for (const listener of this.commandListeners) {
                listener(command)
              }
            }),
            provider.onInputInterceptionDismissed((dismissed) => {
              for (const listener of this.interceptionDismissedListeners) {
                listener(dismissed)
              }
            }),
          ],
        }
        this.browserObservers.set(key, observer)
      } catch (error) {
        lease.release()
        console.error('Could not start browser input observation.', error)
      }
    }
  }

  private async stopBrowserObservers(observerId: string): Promise<void> {
    const observers = [...this.browserObservers.values()].filter(
      (observer) => observer.observerId === observerId,
    )
    await Promise.all(
      observers.map(async (observer) => {
        this.browserObservers.delete(
          this.browserObserverKey(observer.observerId, observer.providerId),
        )
        for (const dispose of observer.disposers) {
          dispose()
        }
        try {
          if (observer.lease.isValid()) {
            await observer.lease
              .use(providerCapabilities.observeInput)
              .stopInputObservation(observer.observerId)
          }
        } finally {
          observer.lease.release()
        }
      }),
    )
  }

  private stopBrowserObserver(observer: BrowserObserver): void {
    this.browserObservers.delete(this.browserObserverKey(observer.observerId, observer.providerId))
    for (const dispose of observer.disposers) {
      dispose()
    }
    if (observer.lease.isValid()) {
      void observer.lease
        .use(providerCapabilities.observeInput)
        .stopInputObservation(observer.observerId)
        .catch((error) => console.error('Could not stop browser input observation.', error))
        .finally(() => observer.lease.release())
    } else {
      observer.lease.release()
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
