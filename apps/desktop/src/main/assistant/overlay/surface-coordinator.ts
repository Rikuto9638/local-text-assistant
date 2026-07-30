import type { ContextInspection, PhysicalRect } from '@shared/contracts/context'
import type { SurfaceViewState } from '@shared/contracts/surface'
import type { SurfaceNavigationRequested } from '../dependencies'
import type { SurfaceCoordinatorPort, SurfaceKind, SurfaceLease } from './ports'
import type { AssistantOverlayController } from './controller'

type ActiveLease = {
  kind: SurfaceKind
  surfaceId: string
  onRevoked: () => void
}

export class AssistantSurfaceCoordinator implements SurfaceCoordinatorPort {
  private active: ActiveLease | null = null
  private readonly disposeClosed: () => void
  private readonly availabilityListeners = new Set<() => void>()

  constructor(private readonly overlay: AssistantOverlayController) {
    this.disposeClosed = overlay.onSurfaceClosed((surfaceId) => {
      if (this.active?.surfaceId !== surfaceId) {
        return
      }
      const revoked = this.active
      this.active = null
      revoked.onRevoked()
      this.notifyAvailabilityChanged()
    })
  }

  onNavigationRequested(listener: (requested: SurfaceNavigationRequested) => void): () => void {
    return this.overlay.onNavigationRequested(listener)
  }

  acquire(kind: SurfaceKind, surfaceId: string, onRevoked: () => void): SurfaceLease | null {
    if (kind === 'completion' && this.active?.kind === 'action') {
      return null
    }
    if (this.active) {
      const revoked = this.active
      this.active = null
      revoked.onRevoked()
      void this.overlay.dismiss(revoked.surfaceId, revoked.kind === 'action').catch((error) => {
        console.error('Could not dismiss the preempted assistant surface.', error)
      })
    }

    const lease = { kind, surfaceId, onRevoked }
    this.active = lease
    this.notifyAvailabilityChanged()
    return {
      surfaceId,
      present: (state, anchor, inspection) => this.present(lease, state, anchor, inspection),
      update: (state) => this.isActive(lease) && this.overlay.update(state),
      reveal: () => this.isActive(lease) && this.overlay.reveal(surfaceId),
      dismiss: () => this.dismiss(lease),
    }
  }

  isAvailable(kind: SurfaceKind): boolean {
    return kind === 'action' || this.active?.kind !== 'action'
  }

  onAvailabilityChanged(listener: () => void): () => void {
    this.availabilityListeners.add(listener)
    return () => this.availabilityListeners.delete(listener)
  }

  async dismissCurrent(): Promise<void> {
    const active = this.active
    if (!active) {
      return
    }
    this.active = null
    active.onRevoked()
    this.notifyAvailabilityChanged()
    await this.overlay.dismiss(active.surfaceId, active.kind === 'action')
  }

  dispose(): void {
    this.disposeClosed()
    if (this.active) {
      const active = this.active
      this.active = null
      active.onRevoked()
    }
    this.availabilityListeners.clear()
  }

  private async present(
    lease: ActiveLease,
    state: SurfaceViewState,
    anchor: PhysicalRect,
    inspection?: ContextInspection,
  ): Promise<boolean> {
    if (!this.isActive(lease) || state.surfaceId !== lease.surfaceId) {
      return false
    }
    try {
      const prepared = await this.overlay.present(state, anchor, inspection)
      return prepared && this.isActive(lease)
    } catch (error) {
      await this.dismiss(lease)
      throw error
    }
  }

  private async dismiss(lease: ActiveLease): Promise<void> {
    if (!this.isActive(lease)) {
      return
    }
    this.active = null
    this.notifyAvailabilityChanged()
    await this.overlay.dismiss(lease.surfaceId, lease.kind === 'action')
  }

  private isActive(lease: ActiveLease): boolean {
    return this.active === lease
  }

  private notifyAvailabilityChanged(): void {
    for (const listener of this.availabilityListeners) {
      listener()
    }
  }
}
