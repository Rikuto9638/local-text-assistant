import { BrowserWindow, screen } from 'electron'
import { randomUUID } from 'node:crypto'

import {
  captureActionContent,
  hasRequiredActionContent,
  isSameContextTarget,
} from '@main/assistant-action/context'
import { createDummyActionResult } from '@main/assistant-action/dummy-result'
import type { NativeHelperService, SurfaceNavigationRequested } from '@main/native-helper/service'
import type { SettingsService } from '@main/settings/service'
import type {
  ActionContentCapture,
  ContextInspection,
  PhysicalRect,
} from '@shared/contracts/context'
import type {
  ActionGroup,
  AssistantAction,
  SurfaceActionInput,
  SurfaceRenderedInput,
  SurfaceViewState,
} from '@shared/contracts/surface'
import { ipcChannels } from '@shared/ipc/channels'
import { chooseContextAnchor } from './positioning'

type ActiveSurface = {
  state: SurfaceViewState
  anchor: PhysicalRect
  inspection: ContextInspection | null
  actionContent: ActionContentCapture | null
  renderTimer: NodeJS.Timeout
}

type ActiveOperation = {
  operationId: string
  timer: NodeJS.Timeout | null
}

const renderTimeoutMs = 2000
const surfaceGap = 8
const dummyActionDelayMs = 1000

export class SurfaceController {
  private current: ActiveSurface | null = null
  private operation: ActiveOperation | null = null
  private readonly disposers: Array<() => void>

  constructor(
    private readonly window: BrowserWindow,
    private readonly helper: NativeHelperService,
    private readonly settings: SettingsService,
  ) {
    this.disposers = [
      helper.onSurfaceDismissed(({ surfaceId }) => {
        void this.dismiss(surfaceId, false).catch((error) => {
          console.error('Could not dismiss the assistant surface.', error)
        })
      }),
      helper.onSurfaceNavigationRequested((requested) => {
        this.handleNavigation(requested)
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

  getCurrentState(): SurfaceViewState | null {
    return this.current?.state ?? null
  }

  showMenu(inspection: ContextInspection, groups: ActionGroup[]): void {
    const language = this.settings.getSnapshot().language
    const selectedAction = groups[0]?.actions[0]
    if (!selectedAction) {
      throw new Error('Cannot show an action menu without actions.')
    }
    this.beginSurface(
      {
        surfaceId: randomUUID(),
        kind: 'menu',
        language,
        appName: inspection.window.appName || inspection.window.title,
        groups,
        selectedAction,
      },
      chooseContextAnchor(inspection),
      inspection,
    )
  }

  showError(errorCode: string, anchor: PhysicalRect): void {
    const language = this.settings.getSnapshot().language
    this.beginSurface(
      {
        surfaceId: randomUUID(),
        kind: 'error',
        language,
        errorCode,
      },
      anchor,
      null,
    )
  }

  async rendered(input: SurfaceRenderedInput): Promise<void> {
    const current = this.current
    if (!current || current.state.surfaceId !== input.surfaceId) {
      return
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
    const workArea = current.inspection
      ? screen.screenToDipRect(null, current.inspection.display.workArea)
      : display.workArea
    const maximumX = workArea.x + workArea.width - width
    const maximumY = workArea.y + workArea.height - height
    const x = Math.max(workArea.x, Math.min(anchor.x, maximumX))
    const below = anchor.y + anchor.height + surfaceGap
    const above = anchor.y - height - surfaceGap
    const y = below <= maximumY ? below : Math.max(workArea.y, above)
    const bounds = { x, y, width, height }

    this.window.setBounds(bounds, false)
    const physicalBounds = screen.dipToScreenRect(this.window, bounds)
    const shown = await this.helper.showSurface(
      input.surfaceId,
      physicalBounds,
      current.state.kind === 'menu',
    )
    if (!shown) {
      await this.dismiss(input.surfaceId, false)
      return
    }
    if (this.current?.state.surfaceId !== input.surfaceId) {
      return
    }
    this.activateWindow()
  }

  async runAction(input: SurfaceActionInput): Promise<void> {
    const current = this.current
    if (
      !current ||
      current.state.surfaceId !== input.surfaceId ||
      current.state.kind !== 'menu' ||
      !current.inspection
    ) {
      return
    }
    if (!current.state.groups.some((group) => group.actions.includes(input.action))) {
      return
    }

    const inspection = current.inspection
    const anchor = current.anchor
    await this.dismiss(input.surfaceId, true)
    if (this.current) {
      return
    }

    const language = this.settings.getSnapshot().language
    const operationId = randomUUID()
    this.beginSurface(
      {
        surfaceId: randomUUID(),
        kind: 'loading',
        language,
        operationId,
        action: input.action,
      },
      anchor,
      inspection,
    )
    this.operation = {
      operationId,
      timer: null,
    }
    await this.captureActionContext(operationId, input.action, inspection)
  }

  private handleNavigation(requested: SurfaceNavigationRequested): void {
    const current = this.current
    if (
      !current ||
      current.state.surfaceId !== requested.surfaceId ||
      current.state.kind !== 'menu'
    ) {
      return
    }

    const actions = current.state.groups.flatMap((group) => group.actions)
    if (actions.length === 0) {
      return
    }
    if (requested.command === 'activate') {
      void this.runAction({
        surfaceId: requested.surfaceId,
        action: current.state.selectedAction,
      }).catch((error) => {
        console.error('Could not run the selected assistant action.', error)
      })
      return
    }

    const currentIndex = Math.max(0, actions.indexOf(current.state.selectedAction))
    const nextIndex = (() => {
      switch (requested.command) {
        case 'previous':
          return (currentIndex - 1 + actions.length) % actions.length
        case 'next':
          return (currentIndex + 1) % actions.length
        case 'first':
          return 0
        case 'last':
          return actions.length - 1
      }
    })()
    const selectedAction = actions[nextIndex]
    if (!selectedAction || selectedAction === current.state.selectedAction) {
      return
    }

    current.state = {
      ...current.state,
      selectedAction,
    }
    this.window.webContents.send(ipcChannels.surface.stateChanged, current.state)
  }

  async dismiss(surfaceId: string, notifyHelper: boolean): Promise<void> {
    const current = this.current
    if (!current || current.state.surfaceId !== surfaceId) {
      return
    }

    if (current.state.kind === 'loading') {
      this.cancelOperation(current.state.operationId)
    }
    this.current = null
    clearTimeout(current.renderTimer)
    this.deactivateWindow()
    this.clearRenderer()
    if (notifyHelper) {
      await this.helper.hideSurface(surfaceId)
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
      this.current = null
    }
    this.cancelOperation()
    this.deactivateWindow()
    this.window.hide()
  }

  private beginSurface(
    state: SurfaceViewState,
    anchor: PhysicalRect,
    inspection: ContextInspection | null,
    actionContent: ActionContentCapture | null = null,
  ): void {
    const previous = this.current
    if (previous) {
      if (previous.state.kind === 'loading') {
        this.cancelOperation(previous.state.operationId)
      }
      clearTimeout(previous.renderTimer)
      void this.helper.hideSurface(previous.state.surfaceId).catch((error) => {
        console.error('Could not deactivate the previous native surface.', error)
      })
    }
    this.deactivateWindow()

    const renderTimer = setTimeout(() => {
      if (this.current?.state.surfaceId === state.surfaceId) {
        console.error(`Surface renderer did not acknowledge ${state.surfaceId} within 2000ms.`)
        void this.dismiss(state.surfaceId, true).catch((error) => {
          console.error('Could not dismiss the unresponsive assistant surface.', error)
        })
      }
    }, renderTimeoutMs)

    this.current = { state, anchor, inspection, actionContent, renderTimer }
    this.window.webContents.send(ipcChannels.surface.stateChanged, state)
  }

  private activateWindow(): void {
    if (this.window.isDestroyed()) {
      return
    }

    this.window.setOpacity(1)
    this.window.setIgnoreMouseEvents(false)
  }

  private deactivateWindow(): void {
    if (this.window.isDestroyed()) {
      return
    }

    this.window.setIgnoreMouseEvents(true)
    this.window.setOpacity(0)
  }

  private clearRenderer(): void {
    if (!this.window.isDestroyed() && !this.window.webContents.isDestroyed()) {
      this.window.webContents.send(ipcChannels.surface.stateChanged, null)
    }
  }

  private cancelOperation(operationId?: string): void {
    const operation = this.operation
    if (!operation || (operationId && operation.operationId !== operationId)) {
      return
    }

    if (operation.timer) {
      clearTimeout(operation.timer)
    }
    this.operation = null
  }

  private async captureActionContext(
    operationId: string,
    action: AssistantAction,
    inspection: ContextInspection,
  ): Promise<void> {
    let errorCode: string | null = null
    let actionContent: ActionContentCapture | null = null
    try {
      const result = await captureActionContent(this.helper, action, inspection)
      if (result.ok) {
        actionContent = result.capture
      } else {
        console.error(`[action context capture] ${result.error.code}: ${result.error.debugMessage}`)
        errorCode = result.error.code
      }
    } catch (error) {
      console.error('Could not capture the current context for the assistant action.', error)
      errorCode = 'automationFailed'
    }

    const operation = this.operation
    const current = this.current
    if (
      !operation ||
      operation.operationId !== operationId ||
      !current ||
      current.state.kind !== 'loading' ||
      current.state.operationId !== operationId
    ) {
      return
    }

    if (
      !actionContent ||
      !isSameContextTarget(inspection, actionContent.target) ||
      !hasRequiredActionContent(action, inspection, actionContent)
    ) {
      const { anchor, state } = current
      await this.dismiss(state.surfaceId, true)
      this.showError(errorCode ?? 'contextChanged', anchor)
      return
    }

    current.actionContent = actionContent
    operation.timer = setTimeout(() => {
      void this.completeDummyOperation(operationId).catch((error) => {
        console.error('Could not complete the dummy assistant operation.', error)
      })
    }, dummyActionDelayMs)
  }

  private async completeDummyOperation(operationId: string): Promise<void> {
    const operation = this.operation
    const current = this.current
    if (
      !operation ||
      operation.operationId !== operationId ||
      !current ||
      current.state.kind !== 'loading' ||
      current.state.operationId !== operationId ||
      !current.inspection ||
      !current.actionContent
    ) {
      return
    }

    const { action, language, surfaceId } = current.state
    const { anchor, inspection, actionContent } = current
    this.operation = null
    await this.dismiss(surfaceId, true)
    if (this.current) {
      return
    }

    this.beginSurface(
      {
        surfaceId: randomUUID(),
        kind: 'result',
        language,
        action,
        result: createDummyActionResult(action, actionContent, language),
      },
      anchor,
      inspection,
      actionContent,
    )
  }
}
