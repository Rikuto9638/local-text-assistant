import { BrowserWindow, screen } from 'electron'

import type { PhysicalRect } from '@shared/contracts/context'
import type {
  SurfacePlacement,
  SurfaceRegion,
  SurfaceRenderedInput,
  SurfaceViewState,
} from '@shared/contracts/surface'
import { ipcChannels } from '@shared/ipc/channels'
import type { SurfaceInputRequested, SurfaceNavigationRequested } from '../dependencies'
import type { OverlayInteractionPort, SurfaceKeyboardMode } from './ports'

type ActiveSurface = {
  state: SurfaceViewState
  anchor: PhysicalRect
  workArea: PhysicalRect | null
  baseRegion: SurfaceRegion | null
  renderTimer: NodeJS.Timeout
  renderReady: (ready: boolean) => void
}

const renderTimeoutMs = 2000
const surfaceGap = 8

export class OverlayController {
  private current: ActiveSurface | null = null
  private readonly disposers: Array<() => void>
  private readonly navigationListeners = new Set<(requested: SurfaceNavigationRequested) => void>()
  private readonly closedListeners = new Set<(surfaceId: string) => void>()

  constructor(
    private readonly window: BrowserWindow,
    private readonly helper: OverlayInteractionPort,
  ) {
    this.disposers = [
      helper.onSurfaceDismissed(({ surfaceId }) => {
        void this.dismiss(surfaceId, false).catch((error) => {
          console.error('Could not dismiss the assistant surface.', error)
        })
      }),
      helper.onSurfaceNavigationRequested((requested) => {
        this.handleSurfaceInput(requested)
      }),
      helper.onStateChanged((state) => {
        if (state.status === 'failed' && this.current) {
          void this.dismiss(this.current.state.surfaceId, false).catch((error) => {
            console.error('Could not dismiss the assistant surface after helper failure.', error)
          })
        }
      }),
    ]
  }

  onNavigationRequested(listener: (requested: SurfaceNavigationRequested) => void): () => void {
    this.navigationListeners.add(listener)
    return () => this.navigationListeners.delete(listener)
  }

  onSurfaceClosed(listener: (surfaceId: string) => void): () => void {
    this.closedListeners.add(listener)
    return () => this.closedListeners.delete(listener)
  }

  async present(
    state: SurfaceViewState,
    anchor: PhysicalRect,
    workArea: PhysicalRect | null = null,
  ): Promise<boolean> {
    if (this.current) {
      await this.dismiss(this.current.state.surfaceId, true)
    }

    this.deactivateWindow()
    return new Promise((resolve) => {
      const renderTimer = setTimeout(() => {
        if (this.current?.state.surfaceId === state.surfaceId) {
          console.error(`Surface renderer did not acknowledge ${state.surfaceId} within 2000ms.`)
          void this.dismiss(state.surfaceId, true).catch((error) => {
            console.error('Could not dismiss the unresponsive assistant surface.', error)
          })
        }
      }, renderTimeoutMs)

      this.current = {
        state,
        anchor,
        workArea,
        baseRegion: null,
        renderTimer,
        renderReady: resolve,
      }
      this.window.webContents.send(ipcChannels.surface.stateChanged, state)
    })
  }

  update(state: SurfaceViewState): boolean {
    if (!this.current || this.current.state.surfaceId !== state.surfaceId) {
      return false
    }
    this.current.state = state
    this.window.webContents.send(ipcChannels.surface.stateChanged, state)
    return true
  }

  reveal(surfaceId: string): boolean {
    if (this.current?.state.surfaceId !== surfaceId || this.current.state.kind !== 'completion') {
      return false
    }
    this.activateWindow(true)
    return true
  }

  async rendered(input: SurfaceRenderedInput): Promise<SurfacePlacement> {
    const current = this.current
    if (!current || current.state.surfaceId !== input.surfaceId) {
      throw new Error(`Surface "${input.surfaceId}" is no longer active.`)
    }

    clearTimeout(current.renderTimer)
    const width = Math.round(input.width)
    const height = Math.round(input.height)
    if (width < 1 || height < 1 || width > 640 || height > 720) {
      await this.dismiss(input.surfaceId, true)
      throw new RangeError(
        `Rendered surface dimensions ${width}x${height} are outside the supported range.`,
      )
    }

    const anchor = screen.screenToDipRect(null, current.anchor)
    const display = screen.getDisplayNearestPoint({
      x: anchor.x + Math.round(anchor.width / 2),
      y: anchor.y + Math.round(anchor.height / 2),
    })
    const workArea = current.workArea
      ? screen.screenToDipRect(null, current.workArea)
      : display.workArea
    const maximumX = workArea.x + workArea.width - width
    const maximumY = workArea.y + workArea.height - height
    const contentX = Math.max(workArea.x, Math.min(anchor.x, maximumX))
    const below = anchor.y + anchor.height + surfaceGap
    const above = anchor.y - height - surfaceGap
    const contentY = below <= maximumY ? below : Math.max(workArea.y, above)
    const placement = { x: contentX - workArea.x, y: contentY - workArea.y }

    this.window.setBounds(workArea, false)
    current.baseRegion = { ...placement, width, height }
    this.window.setShape([current.baseRegion])
    const physicalBounds = screen.dipToScreenRect(this.window, {
      x: contentX,
      y: contentY,
      width,
      height,
    })
    if (current.state.kind === 'parameters') {
      current.renderReady(true)
      current.renderReady = () => undefined
      this.activateWindow(true, true)
      return placement
    }
    const menuState = current.state.kind === 'menu' ? current.state : null
    const actionShortcuts = menuState
      ? menuState.groups
          .flatMap((group) => group.actions)
          .flatMap((action) => {
            const shortcut = menuState.actionShortcuts[action]
            return shortcut ? [{ action, shortcut }] : []
          })
      : []
    const keyboardMode: SurfaceKeyboardMode = (() => {
      switch (current.state.kind) {
        case 'menu':
          return 'menu'
        case 'result':
          return current.state.behavior === 'preview' || !current.state.canApply
            ? 'readOnlyResult'
            : 'result'
        case 'completion':
          return 'completion'
        default:
          return 'passive'
      }
    })()
    const shown = await this.helper.showSurface(
      input.surfaceId,
      physicalBounds,
      current.state.kind === 'menu' ||
        current.state.kind === 'result' ||
        current.state.kind === 'completion',
      keyboardMode,
      actionShortcuts,
      current.state.kind === 'completion',
      current.state.kind === 'completion',
    )
    if (!shown.ok) {
      console.error(
        `Native helper could not activate surface ${input.surfaceId}: ${shown.error.debugMessage}`,
      )
      await this.dismiss(input.surfaceId, false)
      throw new Error(shown.error.debugMessage)
    }
    if (this.current?.state.surfaceId !== input.surfaceId) {
      return placement
    }
    current.renderReady(true)
    current.renderReady = () => undefined
    this.activateWindow(true, false)
    return placement
  }

  setRegions(surfaceId: string, regions: SurfaceRegion[]): void {
    const current = this.current
    if (!current || current.state.surfaceId !== surfaceId || !current.baseRegion) {
      return
    }
    this.window.setShape([current.baseRegion, ...regions])
  }

  async dismiss(surfaceId: string, notifyHelper: boolean): Promise<void> {
    const current = this.current
    if (!current || current.state.surfaceId !== surfaceId) {
      return
    }

    this.current = null
    clearTimeout(current.renderTimer)
    current.renderReady(false)
    this.deactivateWindow()
    this.clearRenderer()
    if (notifyHelper) {
      await this.helper.hideSurface(surfaceId)
    }
    for (const listener of this.closedListeners) {
      listener(surfaceId)
    }
  }

  async dismissCurrent(): Promise<void> {
    if (this.current) {
      await this.dismiss(this.current.state.surfaceId, true)
    }
  }

  dispose(): void {
    for (const dispose of this.disposers) {
      dispose()
    }
    if (this.current) {
      clearTimeout(this.current.renderTimer)
      this.current.renderReady(false)
      this.current = null
    }
    this.navigationListeners.clear()
    this.closedListeners.clear()
    this.deactivateWindow()
    this.window.hide()
  }

  private activateWindow(interactive: boolean, textInput = false): void {
    if (this.window.isDestroyed()) {
      return
    }
    this.window.setFocusable(textInput)
    this.window.setOpacity(1)
    this.window.setIgnoreMouseEvents(!interactive)
    if (textInput) {
      this.window.focus()
    }
  }

  private deactivateWindow(): void {
    if (this.window.isDestroyed()) {
      return
    }
    this.window.blur()
    this.window.setFocusable(false)
    this.window.setIgnoreMouseEvents(true)
    this.window.setOpacity(0)
  }

  private clearRenderer(): void {
    if (!this.window.isDestroyed() && !this.window.webContents.isDestroyed()) {
      this.window.webContents.send(ipcChannels.surface.stateChanged, null)
    }
  }

  private handleSurfaceInput(requested: SurfaceInputRequested): void {
    const current = this.current
    if (!current || current.state.surfaceId !== requested.surfaceId) {
      return
    }
    let navigation: SurfaceNavigationRequested
    if (requested.command === 'action') {
      navigation = requested
    } else {
      navigation = {
        surfaceId: requested.surfaceId,
        command:
          requested.command === 'reverseTab'
            ? current.state.kind === 'result' || current.state.kind === 'completion'
              ? 'copyAndClose'
              : 'previous'
            : requested.command,
      }
    }
    for (const listener of this.navigationListeners) {
      listener(navigation)
    }
  }
}
