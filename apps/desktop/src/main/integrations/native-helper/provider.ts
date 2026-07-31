import {
  providerCapabilities,
  type NativeApplicationProviderContract,
} from '@main/assistant/providers/types'
import type { NativeHelperAssistantAdapter } from './assistant-adapter'

export const nativeApplicationProviderId = 'native-application'

export class NativeApplicationProvider implements NativeApplicationProviderContract {
  readonly id = nativeApplicationProviderId
  readonly kind = 'native-application' as const
  readonly capabilities = new Set([
    providerCapabilities.inspectForeground,
    providerCapabilities.inspectContext,
    providerCapabilities.provideGeometry,
    providerCapabilities.captureContext,
    providerCapabilities.editContext,
    providerCapabilities.captureCompletion,
    providerCapabilities.observeInput,
    providerCapabilities.interceptInput,
  ])

  constructor(private readonly adapter: NativeHelperAssistantAdapter) {}

  inspectContext: NativeApplicationProviderContract['inspectContext'] = (activationId) =>
    this.adapter.inspectContext(activationId)
  inspectForeground: NativeApplicationProviderContract['inspectForeground'] = (
    activationId,
    includeFocusedDocumentBounds,
  ) => this.adapter.inspectForeground(activationId, includeFocusedDocumentBounds)
  captureRich: NativeApplicationProviderContract['captureRich'] = (activationId) =>
    this.adapter.captureRich(activationId)
  restoreContext: NativeApplicationProviderContract['restoreContext'] = (contextToken) =>
    this.adapter.restoreContext(contextToken)
  releaseContext: NativeApplicationProviderContract['releaseContext'] = (contextToken) =>
    this.adapter.releaseContext(contextToken)
  applyTextEdit: NativeApplicationProviderContract['applyTextEdit'] = (
    contextToken,
    operation,
    text,
  ) => this.adapter.applyTextEdit(contextToken, operation, text)

  captureTarget: NativeApplicationProviderContract['captureTarget'] = (activationId) =>
    this.adapter.captureTarget(activationId)
  startInputObservation: NativeApplicationProviderContract['startInputObservation'] = (
    observerId,
  ) => this.adapter.startInputObservation(observerId)
  stopInputObservation: NativeApplicationProviderContract['stopInputObservation'] = (observerId) =>
    this.adapter.stopInputObservation(observerId)
  onInputActivity: NativeApplicationProviderContract['onInputActivity'] = (listener) =>
    this.adapter.onInputActivity(listener)
  onInputCommandRequested: NativeApplicationProviderContract['onInputCommandRequested'] = (
    listener,
  ) => this.adapter.onInputCommandRequested(listener)
  onInputInterceptionDismissed: NativeApplicationProviderContract['onInputInterceptionDismissed'] =
    (listener) => this.adapter.onInputInterceptionDismissed(listener)
}
