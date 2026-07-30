import type { ActionContextPort, ContextInspectionPort } from '../actions/ports'
import type { CompletionTargetProvider } from '../completion/ports'
import type {
  BrowserPageProbeParams,
  BrowserPageProbeResult,
  BrowserProviderIdentity,
} from '@local-text-assistant/protocols/providers/browser'
import type { ContextInspection } from '@shared/contracts/context'

export const providerCapabilities = {
  inspectContext: 'context.inspect',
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

export interface NativeApplicationProviderContract
  extends AssistantProvider, ContextInspectionPort, ActionContextPort, CompletionTargetProvider {
  readonly kind: 'native-application'
}

export interface BrowserPageProviderContract extends AssistantProvider {
  readonly kind: 'browser-page'
  readonly identity: BrowserProviderIdentity
  probePage(params: BrowserPageProbeParams): Promise<BrowserPageProbeResult>
}

export type ProviderOperation = {
  kind: string
  requiredCapabilities: readonly ProviderCapability[]
}

export type ActivationSnapshot = {
  activationId: string
  foregroundWindow: ContextInspection['window']
  displayScaleFactor: number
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
    }

export type ProviderRegistration<TProvider extends AssistantProvider = AssistantProvider> = {
  provider: TProvider
  generation: number
}
