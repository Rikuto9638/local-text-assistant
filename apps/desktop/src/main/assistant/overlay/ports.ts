import type { PhysicalRect } from '@shared/contracts/context'
import type { SurfaceActionShortcut, SurfaceViewState } from '@shared/contracts/surface'
import type {
  NativeOperationResult,
  NativeStatePort,
  SurfaceInputRequested,
  SurfaceNavigationRequested,
} from '../dependencies'

export interface OverlayInteractionPort extends NativeStatePort {
  onSurfaceDismissed(
    listener: (dismissed: { surfaceId: string; reason: string }) => void,
  ): () => void
  onSurfaceNavigationRequested(listener: (requested: SurfaceInputRequested) => void): () => void
  showSurface(
    surfaceId: string,
    bounds: PhysicalRect,
    keyboardNavigation: boolean,
    keyboardMode: SurfaceKeyboardMode,
    actionShortcuts: SurfaceActionShortcut[],
    allowInputInterception: boolean,
    passThroughEnter: boolean,
  ): Promise<NativeOperationResult>
  hideSurface(surfaceId: string): Promise<boolean>
}

export type SurfaceKeyboardMode = 'passive' | 'menu' | 'result' | 'readOnlyResult' | 'completion'

export type SurfaceKind = 'action' | 'completion'

export interface SurfaceLease {
  readonly surfaceId: string
  present(state: SurfaceViewState, anchor: PhysicalRect, workArea?: PhysicalRect): Promise<boolean>
  update(state: SurfaceViewState): boolean
  reveal(): boolean
  dismiss(): Promise<void>
}

export interface SurfaceCoordinatorPort {
  onNavigationRequested(listener: (requested: SurfaceNavigationRequested) => void): () => void
  acquire(kind: SurfaceKind, surfaceId: string, onRevoked: () => void): SurfaceLease | null
  isAvailable(kind: SurfaceKind): boolean
  onAvailabilityChanged(listener: () => void): () => void
  dismissCurrent(): Promise<void>
}
