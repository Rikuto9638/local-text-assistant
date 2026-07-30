import type { ActionContextPort, ContextInspectionPort } from '../actions/ports'
import type { CompletionTargetProvider } from '../completion/ports'

export const providerCapabilities = {
  inspectContext: 'context.inspect',
  captureContext: 'context.capture',
  editContext: 'context.edit',
  captureCompletion: 'completion.capture',
  observeInput: 'input.observe',
  interceptInput: 'input.intercept',
} as const

export type ProviderCapability = (typeof providerCapabilities)[keyof typeof providerCapabilities]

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

export type ProviderRegistration<TProvider extends AssistantProvider = AssistantProvider> = {
  provider: TProvider
  generation: number
}
