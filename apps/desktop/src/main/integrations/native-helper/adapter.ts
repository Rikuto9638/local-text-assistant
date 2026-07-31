import type { ActionContextPort, ContextInspectionPort } from '@main/assistant/actions/ports'
import type { CompletionTargetProvider } from '@main/assistant/completion/ports'
import { projectNativeContext } from '@main/assistant/context/projection'
import type { IntegrationHealthPort, NativeOperationResult } from '@main/assistant/dependencies'
import type { OverlayInteractionPort } from '@main/assistant/overlay/ports'
import type { NativeHelperClient } from './client'

function operationResult(
  successful: boolean,
  error: { code: string; debugMessage: string } | null,
): NativeOperationResult {
  if (successful) {
    return { ok: true }
  }
  if (!error) {
    throw new Error('The native helper operation failed without an error.')
  }
  return {
    ok: false,
    error,
  }
}

export class NativeHelperAdapter
  implements
    ActionContextPort,
    ContextInspectionPort,
    CompletionTargetProvider,
    IntegrationHealthPort,
    OverlayInteractionPort
{
  constructor(private readonly client: NativeHelperClient) {}

  getState: IntegrationHealthPort['getState'] = () => this.client.getState()
  onStateChanged: IntegrationHealthPort['onStateChanged'] = (listener) =>
    this.client.onStateChanged(listener)
  reportIntegrationError: IntegrationHealthPort['reportIntegrationError'] = (errorCode) =>
    this.client.reportIntegrationError(errorCode)
  clearIntegrationError: IntegrationHealthPort['clearIntegrationError'] = (errorCode) =>
    this.client.clearIntegrationError(errorCode)

  inspectContext: ContextInspectionPort['inspectContext'] = (activationId) =>
    this.client.inspectContext(activationId)
  inspectForeground = (activationId: string, includeFocusedDocumentBounds = false) =>
    this.client.inspectForeground(activationId, includeFocusedDocumentBounds)
  captureRich: ActionContextPort['captureRich'] = (activationId) =>
    this.client.captureRich(activationId)
  restoreContext: ActionContextPort['restoreContext'] = async (contextToken) => {
    const result = await this.client.restoreContext(contextToken)
    return operationResult(result.restored, result.error)
  }
  releaseContext: ActionContextPort['releaseContext'] = (contextToken) =>
    this.client.releaseContext(contextToken)
  applyTextEdit: ActionContextPort['applyTextEdit'] = async (contextToken, operation, text) => {
    const result = await this.client.applyTextEdit(contextToken, operation, text)
    return operationResult(result.applied, result.error)
  }

  captureTarget: CompletionTargetProvider['captureTarget'] = async (activationId) => {
    const result = await this.client.captureRich(activationId)
    if (!result.ok) {
      return result
    }
    const context = result.capture
    if (
      !context.contextToken ||
      !context.control.isEditable ||
      context.control.isReadOnly === true ||
      context.control.isPassword ||
      context.selection.status !== 'empty' ||
      context.caret.caretPosition !== 'end' ||
      context.caret.caretRect === null ||
      context.caret.before.trim().length === 0
    ) {
      return {
        ok: false,
        error: {
          code: 'inputUnavailable',
          debugMessage: 'The captured context cannot be edited.',
          capturedAt: context.capturedAt,
          triggerPoint: context.triggerPoint,
        },
      }
    }
    const contextToken = context.contextToken
    return {
      ok: true,
      session: {
        context: projectNativeContext(context),
        anchor: context.caret.caretRect,
        canApply: context.safeTextEditOperations.includes('insertAtCaret'),
        insertion: {
          targetId: JSON.stringify([
            context.target.window.hwnd,
            context.target.window.processId,
            context.target.focusedControl.automationId,
            context.target.focusedControl.controlType,
            context.target.focusedControl.className,
            context.target.focusedControl.runtimeId,
          ]),
          before: context.caret.before,
          after: context.caret.after,
          beforeTruncated: context.caret.beforeTruncated,
          afterTruncated: context.caret.afterTruncated,
        },
        activateInputInterception: async (input) => {
          const activation = await this.client.activateInputInterception({
            ...input,
            contextToken,
          })
          return operationResult(activation.active, activation.error)
        },
        deactivateInputInterception: (sessionId) =>
          this.client.deactivateInputInterception(sessionId),
        applyTextEdit: (text) => this.applyTextEdit(contextToken, 'insertAtCaret', text),
        onInvalidated: () => () => undefined,
        release: () => this.client.releaseContext(contextToken),
      },
    }
  }
  startInputObservation: CompletionTargetProvider['startInputObservation'] = (observerId) =>
    this.client.startInputObservation(observerId)
  stopInputObservation: CompletionTargetProvider['stopInputObservation'] = (observerId) =>
    this.client.stopInputObservation(observerId)
  onInputActivity: CompletionTargetProvider['onInputActivity'] = (listener) =>
    this.client.onInputActivity(listener)
  onInputCommandRequested: CompletionTargetProvider['onInputCommandRequested'] = (listener) =>
    this.client.onInputCommandRequested(listener)
  onInputInterceptionDismissed: CompletionTargetProvider['onInputInterceptionDismissed'] = (
    listener,
  ) => this.client.onInputInterceptionDismissed(listener)
  onSurfaceDismissed: OverlayInteractionPort['onSurfaceDismissed'] = (listener) =>
    this.client.onSurfaceDismissed(listener)
  onSurfaceNavigationRequested: OverlayInteractionPort['onSurfaceNavigationRequested'] = (
    listener,
  ) => this.client.onSurfaceNavigationRequested(listener)
  showSurface: OverlayInteractionPort['showSurface'] = async (
    surfaceId,
    bounds,
    keyboardNavigation,
    keyboardMode,
    actionShortcuts,
    allowInputInterception,
    passThroughEnter,
  ) => {
    const result = await this.client.showSurface(
      surfaceId,
      bounds,
      keyboardNavigation,
      keyboardMode,
      actionShortcuts,
      allowInputInterception,
      passThroughEnter,
    )
    return operationResult(result.shown, result.error)
  }
  hideSurface: OverlayInteractionPort['hideSurface'] = (surfaceId) =>
    this.client.hideSurface(surfaceId)
}
