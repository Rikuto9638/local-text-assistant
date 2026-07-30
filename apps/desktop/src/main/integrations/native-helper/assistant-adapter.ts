import type { AssistantNativeIntegration } from '@main/assistant/dependencies'
import type { NativeHelperClient } from './client'

export class NativeHelperAssistantAdapter implements AssistantNativeIntegration {
  constructor(private readonly client: NativeHelperClient) {}

  getState = (): ReturnType<AssistantNativeIntegration['getState']> => this.client.getState()
  onStateChanged: AssistantNativeIntegration['onStateChanged'] = (listener) =>
    this.client.onStateChanged(listener)
  onSurfaceDismissed: AssistantNativeIntegration['onSurfaceDismissed'] = (listener) =>
    this.client.onSurfaceDismissed(listener)
  onSurfaceNavigationRequested: AssistantNativeIntegration['onSurfaceNavigationRequested'] = (
    listener,
  ) => this.client.onSurfaceNavigationRequested(listener)
  onInputActivity: AssistantNativeIntegration['onInputActivity'] = (listener) =>
    this.client.onInputActivity(listener)
  onInputCommandRequested: AssistantNativeIntegration['onInputCommandRequested'] = (listener) =>
    this.client.onInputCommandRequested(listener)
  onInputInterceptionDismissed: AssistantNativeIntegration['onInputInterceptionDismissed'] = (
    listener,
  ) => this.client.onInputInterceptionDismissed(listener)

  inspectContext: AssistantNativeIntegration['inspectContext'] = (activationId) =>
    this.client.inspectContext(activationId)
  captureSelection: AssistantNativeIntegration['captureSelection'] = (activationId) =>
    this.client.captureSelection(activationId)
  captureInput: AssistantNativeIntegration['captureInput'] = (activationId) =>
    this.client.captureInput(activationId)
  captureInsertion: AssistantNativeIntegration['captureInsertion'] = (activationId) =>
    this.client.captureInsertion(activationId)
  captureEditable: AssistantNativeIntegration['captureEditable'] = (activationId) =>
    this.client.captureEditable(activationId)

  startInputObservation: AssistantNativeIntegration['startInputObservation'] = (observerId) =>
    this.client.startInputObservation(observerId)
  stopInputObservation: AssistantNativeIntegration['stopInputObservation'] = (observerId) =>
    this.client.stopInputObservation(observerId)
  activateInputInterception: AssistantNativeIntegration['activateInputInterception'] = (input) =>
    this.client.activateInputInterception(input)
  deactivateInputInterception: AssistantNativeIntegration['deactivateInputInterception'] = (
    sessionId,
  ) => this.client.deactivateInputInterception(sessionId)
  insertText: AssistantNativeIntegration['insertText'] = (contextToken, text) =>
    this.client.insertText(contextToken, text)

  showSurface: AssistantNativeIntegration['showSurface'] = (
    surfaceId,
    bounds,
    keyboardNavigation,
    actionShortcuts,
  ) => this.client.showSurface(surfaceId, bounds, keyboardNavigation, actionShortcuts)
  hideSurface: AssistantNativeIntegration['hideSurface'] = (surfaceId) =>
    this.client.hideSurface(surfaceId)
  reportIntegrationError: AssistantNativeIntegration['reportIntegrationError'] = (errorCode) =>
    this.client.reportIntegrationError(errorCode)
  clearIntegrationError: AssistantNativeIntegration['clearIntegrationError'] = (errorCode) =>
    this.client.clearIntegrationError(errorCode)
}
