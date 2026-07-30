import type { ContextInspection, PhysicalRect } from '@shared/contracts/context'
import type { SurfaceActionShortcut, SurfaceViewState } from '@shared/contracts/surface'
import type {
  NativeOperationResult,
  NativeStatePort,
  SurfaceNavigationRequested,
} from '../dependencies'

export interface OverlayInteractionPort extends NativeStatePort {
  onSurfaceDismissed(
    listener: (dismissed: { surfaceId: string; reason: string }) => void,
  ): () => void
  onSurfaceNavigationRequested(
    listener: (requested: SurfaceNavigationRequested) => void,
  ): () => void
  showSurface(
    surfaceId: string,
    bounds: PhysicalRect,
    keyboardNavigation: boolean,
    actionShortcuts: SurfaceActionShortcut[],
  ): Promise<NativeOperationResult>
  hideSurface(surfaceId: string): Promise<boolean>
}

export type SurfaceKind = 'action' | 'completion'

export interface SurfaceLease {
  readonly surfaceId: string
  present(
    state: SurfaceViewState,
    anchor: PhysicalRect,
    inspection?: ContextInspection,
  ): Promise<boolean>
  update(state: SurfaceViewState): boolean
  reveal(): boolean
  dismiss(): Promise<void>
}

export interface SurfaceCoordinatorPort {
  acquire(kind: SurfaceKind, surfaceId: string, onRevoked: () => void): SurfaceLease | null
  isAvailable(kind: SurfaceKind): boolean
  onAvailabilityChanged(listener: () => void): () => void
  dismissCurrent(): Promise<void>
}
