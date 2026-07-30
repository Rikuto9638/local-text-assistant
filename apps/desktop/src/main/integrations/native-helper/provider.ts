import { providerCapabilities, type AssistantProvider } from '@main/assistant/providers/types'
import type { NativeHelperAssistantAdapter } from './assistant-adapter'

export const nativeApplicationProviderId = 'native-application'

export class NativeApplicationProvider implements AssistantProvider {
  readonly id = nativeApplicationProviderId
  readonly kind = 'native-application' as const
  readonly capabilities = new Set([
    providerCapabilities.inspectContext,
    providerCapabilities.captureContext,
    providerCapabilities.editContext,
    providerCapabilities.captureCompletion,
    providerCapabilities.observeInput,
    providerCapabilities.interceptInput,
  ])

  constructor(private readonly adapter: NativeHelperAssistantAdapter) {}

  inspectContext: AssistantProvider['inspectContext'] = (activationId) =>
    this.adapter.inspectContext(activationId)
  captureRich: AssistantProvider['captureRich'] = (activationId) =>
    this.adapter.captureRich(activationId)
  restoreContext: AssistantProvider['restoreContext'] = (contextToken) =>
    this.adapter.restoreContext(contextToken)
  releaseContext: AssistantProvider['releaseContext'] = (contextToken) =>
    this.adapter.releaseContext(contextToken)
  applyTextEdit: AssistantProvider['applyTextEdit'] = (contextToken, operation, text) =>
    this.adapter.applyTextEdit(contextToken, operation, text)

  captureTarget: AssistantProvider['captureTarget'] = (activationId) =>
    this.adapter.captureTarget(activationId)
  startInputObservation: AssistantProvider['startInputObservation'] = (observerId) =>
    this.adapter.startInputObservation(observerId)
  stopInputObservation: AssistantProvider['stopInputObservation'] = (observerId) =>
    this.adapter.stopInputObservation(observerId)
  onInputActivity: AssistantProvider['onInputActivity'] = (listener) =>
    this.adapter.onInputActivity(listener)
  onInputCommandRequested: AssistantProvider['onInputCommandRequested'] = (listener) =>
    this.adapter.onInputCommandRequested(listener)
  onInputInterceptionDismissed: AssistantProvider['onInputInterceptionDismissed'] = (listener) =>
    this.adapter.onInputInterceptionDismissed(listener)
}
