import type {
  ContextInspectionResult,
  InputCaptureResult,
  InsertionCaptureResult,
  PhysicalRect,
  SelectionCaptureResult,
} from '@shared/contracts/context'
import type { NativeHelperState } from '@shared/contracts/native-helper'
import type { PersistedSettings } from '@shared/contracts/settings'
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
