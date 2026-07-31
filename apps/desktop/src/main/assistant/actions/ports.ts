import type {
  ContextInspectionResult,
  PhysicalRect,
  RichContextCaptureResult,
} from '@shared/contracts/context'
import type { ActionGroup } from '@shared/contracts/surface'
import type { InteractionSession } from '../interaction'
import type { SurfaceNavigationRequested } from '../dependencies'
import type { SurfaceCoordinatorPort } from '../overlay/ports'

export interface ContextInspectionPort {
  inspectContext(activationId: string): Promise<ContextInspectionResult>
}

export interface ActionContextPort {
  captureRich(activationId: string): Promise<RichContextCaptureResult>
  restoreContext(contextToken: string): Promise<import('../dependencies').NativeOperationResult>
  releaseContext(contextToken: string): Promise<boolean>
  applyTextEdit(
    contextToken: string,
    operation: 'replaceSelection' | 'replaceInput' | 'insertAtCaret',
    text: string,
  ): Promise<import('../dependencies').NativeOperationResult>
}

export interface ActionSurfacePort extends SurfaceCoordinatorPort {
  onNavigationRequested(listener: (requested: SurfaceNavigationRequested) => void): () => void
}

export interface ActivationSurfacePort {
  showMenu(session: InteractionSession, groups: ActionGroup[]): void
  showError(errorCode: string, anchor: PhysicalRect): void
  dismissCurrent(): Promise<void>
}
