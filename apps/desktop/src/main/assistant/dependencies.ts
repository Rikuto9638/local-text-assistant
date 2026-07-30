import type {
  ContextInspectionResult,
  EditableContextCaptureResult,
  InputCaptureResult,
  InsertionCaptureResult,
  PhysicalRect,
  SelectionCaptureResult,
} from '@shared/contracts/context'
import type { NativeHelperState } from '@shared/contracts/native-helper'
import type { KeyboardShortcut, PersistedSettings } from '@shared/contracts/settings'
import type { AssistantAction, SurfaceActionShortcut } from '@shared/contracts/surface'

export type SurfaceNavigationRequested =
  | {
      surfaceId: string
      command: 'previous' | 'next' | 'first' | 'last' | 'activate'
    }
  | {
      surfaceId: string
      command: 'action'
      action: AssistantAction
    }

export type NativeInputActivity = {
  sequence: number
  kind: 'textChanged' | 'potentialTextEdit' | 'pointer' | 'focusChanged'
  occurredAt: string
}

export type NativeInputCommandRequested = {
  sessionId: string
  command: string
}

export type NativeInputInterceptionDismissed = {
  sessionId: string
  reason: string
}

export interface AssistantSettings {
  getSnapshot(): PersistedSettings
}

export interface AssistantNativeIntegration {
  getState(): NativeHelperState
  onStateChanged(listener: (state: NativeHelperState) => void): () => void
  onSurfaceDismissed(
    listener: (dismissed: { surfaceId: string; reason: string }) => void,
  ): () => void
  onSurfaceNavigationRequested(
    listener: (requested: SurfaceNavigationRequested) => void,
  ): () => void
  inspectContext(activationId: string): Promise<ContextInspectionResult>
  captureSelection(activationId: string): Promise<SelectionCaptureResult>
  captureInput(activationId: string): Promise<InputCaptureResult>
  captureInsertion(activationId: string): Promise<InsertionCaptureResult>
  captureEditable(activationId: string): Promise<EditableContextCaptureResult>
  startInputObservation(observerId: string): Promise<boolean>
  stopInputObservation(observerId: string): Promise<boolean>
  onInputActivity(listener: (activity: NativeInputActivity) => void): () => void
  onInputCommandRequested(listener: (requested: NativeInputCommandRequested) => void): () => void
  onInputInterceptionDismissed(
    listener: (dismissed: NativeInputInterceptionDismissed) => void,
  ): () => void
  activateInputInterception(input: {
    sessionId: string
    contextToken: string
    bindings: Array<{
      shortcut: KeyboardShortcut
      command: string
      suppress: boolean
    }>
    dismissOnOtherKeyboardInput: boolean
    dismissOnPointerInput: boolean
    dismissOnFocusChange: boolean
  }): Promise<boolean>
  deactivateInputInterception(sessionId: string): Promise<boolean>
  insertText(
    contextToken: string,
    text: string,
  ): Promise<{ inserted: boolean; errorCode: string | null }>
  showSurface(
    surfaceId: string,
    bounds: PhysicalRect,
    keyboardNavigation: boolean,
    actionShortcuts: SurfaceActionShortcut[],
  ): Promise<boolean>
  hideSurface(surfaceId: string): Promise<boolean>
  reportIntegrationError(errorCode: string): void
  clearIntegrationError(errorCode: string): void
}
