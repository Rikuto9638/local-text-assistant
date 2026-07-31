import { providerCapabilities, type NativeProviderContract } from '@main/assistant/providers/types'
import type { NativeHelperAdapter } from './adapter'

export const nativeProviderId = 'native-application'

export class NativeProvider implements NativeProviderContract {
  readonly id = nativeProviderId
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

  constructor(private readonly adapter: NativeHelperAdapter) {}

  inspectContext: NativeProviderContract['inspectContext'] = (activationId) =>
    this.adapter.inspectContext(activationId)
  inspectForeground: NativeProviderContract['inspectForeground'] = (
    activationId,
    includeFocusedDocumentBounds,
  ) => this.adapter.inspectForeground(activationId, includeFocusedDocumentBounds)
  captureRich: NativeProviderContract['captureRich'] = (activationId) =>
    this.adapter.captureRich(activationId)
  restoreContext: NativeProviderContract['restoreContext'] = (contextToken) =>
    this.adapter.restoreContext(contextToken)
  releaseContext: NativeProviderContract['releaseContext'] = (contextToken) =>
    this.adapter.releaseContext(contextToken)
  applyTextEdit: NativeProviderContract['applyTextEdit'] = (contextToken, operation, text) =>
    this.adapter.applyTextEdit(contextToken, operation, text)

  captureTarget: NativeProviderContract['captureTarget'] = (activationId) =>
    this.adapter.captureTarget(activationId)
  startInputObservation: NativeProviderContract['startInputObservation'] = (observerId) =>
    this.adapter.startInputObservation(observerId)
  stopInputObservation: NativeProviderContract['stopInputObservation'] = (observerId) =>
    this.adapter.stopInputObservation(observerId)
  onInputActivity: NativeProviderContract['onInputActivity'] = (listener) =>
    this.adapter.onInputActivity(listener)
  onInputCommandRequested: NativeProviderContract['onInputCommandRequested'] = (listener) =>
    this.adapter.onInputCommandRequested(listener)
  onInputInterceptionDismissed: NativeProviderContract['onInputInterceptionDismissed'] = (
    listener,
  ) => this.adapter.onInputInterceptionDismissed(listener)
}
