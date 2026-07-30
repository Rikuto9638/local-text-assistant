import type {
  ContextInspection,
  ContextInspectionResult,
  InputCaptureResult,
  InsertionCaptureResult,
  PhysicalRect,
  SelectionCaptureResult,
} from '@shared/contracts/context'
import type { ActionGroup } from '@shared/contracts/surface'
import type { SurfaceNavigationRequested } from '../dependencies'
import type { SurfaceCoordinatorPort } from '../overlay/ports'

export interface ContextInspectionPort {
  inspectContext(activationId: string): Promise<ContextInspectionResult>
}

export interface ActionContextPort {
  captureSelection(activationId: string): Promise<SelectionCaptureResult>
  captureInput(activationId: string): Promise<InputCaptureResult>
  captureInsertion(activationId: string): Promise<InsertionCaptureResult>
}

export interface ActionSurfacePort extends SurfaceCoordinatorPort {
  onNavigationRequested(listener: (requested: SurfaceNavigationRequested) => void): () => void
}

export interface ActivationSurfacePort {
  showMenu(inspection: ContextInspection, groups: ActionGroup[]): void
  showError(errorCode: string, anchor: PhysicalRect): void
  dismissCurrent(): Promise<void>
}
