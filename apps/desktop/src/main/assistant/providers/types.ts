import type { ActionContextPort, ContextInspectionPort } from '../actions/ports'
import type {
  CompletionActivity,
  CompletionCommand,
  CompletionInterceptionDismissed,
  CompletionTargetProvider,
} from '../completion/ports'
import type {
  BrowserContextInspectParams,
  BrowserContextInspectResult,
  BrowserPageProbeParams,
  BrowserPageProbeResult,
  BrowserProviderIdentity,
  BrowserPageCaptureParams,
  BrowserPageContext,
  BrowserEditApplyParams,
  BrowserEditApplyResult,
  BrowserEditPrepareParams,
  BrowserEditPrepareResult,
  BrowserEditReleaseParams,
  BrowserEditReleaseResult,
  BrowserInputInterceptActivateParams,
  BrowserInputInterceptDeactivateParams,
} from '@local-text-assistant/protocols/providers/browser'
import type { ForegroundEvidence, ForegroundEvidenceResult } from '@shared/contracts/context'

export const providerCapabilities = {
  inspectForeground: 'foreground.inspect',
  inspectContext: 'context.inspect',
  provideGeometry: 'context.geometry',
  captureContext: 'context.capture',
  editContext: 'context.edit',
  captureCompletion: 'completion.capture',
  observeInput: 'input.observe',
  interceptInput: 'input.intercept',
} as const

export type ProviderCapability = string

export type ProviderKind = 'native-application' | 'browser-page'

export interface AssistantProvider {
  readonly id: string
  readonly kind: ProviderKind
  readonly capabilities: ReadonlySet<ProviderCapability>
}

export interface NativeProviderContract
  extends AssistantProvider, ContextInspectionPort, ActionContextPort, CompletionTargetProvider {
  readonly kind: 'native-application'
  inspectForeground(
    activationId: string,
    includeFocusedDocumentBounds?: boolean,
  ): Promise<ForegroundEvidenceResult>
}

export interface BrowserProviderContract extends AssistantProvider {
  readonly kind: 'browser-page'
  readonly identity: BrowserProviderIdentity
  probePage(params: BrowserPageProbeParams): Promise<BrowserPageProbeResult>
  inspectContext(params: BrowserContextInspectParams): Promise<BrowserContextInspectResult>
  captureContext(params: BrowserCaptureTarget): Promise<BrowserCapture>
  prepareEdit(params: BrowserEditPrepareParams): Promise<BrowserEditPrepareResult>
  applyEdit(params: BrowserEditApplyParams): Promise<BrowserEditApplyResult>
  releaseEdit(params: BrowserEditReleaseParams): Promise<BrowserEditReleaseResult>
  startInputObservation(observerId: string): Promise<boolean>
  stopInputObservation(observerId: string): Promise<boolean>
  activateInputInterception(params: BrowserInputInterceptActivateParams): Promise<boolean>
  deactivateInputInterception(params: BrowserInputInterceptDeactivateParams): Promise<boolean>
  onInputActivity(listener: (activity: CompletionActivity) => void): () => void
  onInputCommandRequested(listener: (command: CompletionCommand) => void): () => void
  onInputInterceptionDismissed(
    listener: (dismissed: CompletionInterceptionDismissed) => void,
  ): () => void
}

export type BrowserCaptureTarget = Omit<BrowserPageCaptureParams, 'limits'> & {
  snapshotId: string
}

export type BrowserCapture = {
  context: BrowserPageContext
  source: 'captured' | 'cache'
}

export type ProviderOperation = {
  kind: string
  requiredCapabilities: readonly ProviderCapability[]
}

export type ActivationSnapshot = {
  activationId: string
  foreground: ForegroundEvidence
  operation: ProviderOperation
}

export type ProviderTarget =
  | {
      kind: 'native-application'
      windowHandle: string
      processId: number
      executableName: string | null
    }
  | {
      kind: 'browser-page'
      endpointId: string
      instanceId: string
      sessionId: string
      tabId: number
      documentId: string
      documentRevision: string
      frameId: number
      snapshotId: string
    }

export type ProviderRegistration<TProvider extends AssistantProvider = AssistantProvider> = {
  provider: TProvider
  generation: number
}
