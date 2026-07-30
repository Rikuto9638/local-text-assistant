import { BrowserWindow, screen } from 'electron'
import { randomUUID } from 'node:crypto'

import {
  captureActionContent,
  hasRequiredActionContent,
  isSameContextTarget,
} from '../actions/context-capture'
import type { AssistantActionExecutor } from '../actions/executor'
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
import { actionShortcutIdByAction } from '@shared/contracts/settings'
import { ipcChannels } from '@shared/ipc/channels'
import type {
  AssistantNativeIntegration,
  AssistantSettings,
  SurfaceNavigationRequested,
} from '../dependencies'
import { chooseContextAnchor } from './positioning'

type ActiveSurface = {
  state: SurfaceViewState
  anchor: PhysicalRect
  inspection: ContextInspection | null
  renderTimer: NodeJS.Timeout
  renderReady: ((ready: boolean) => void) | null
}

type ActiveOperation = {
  operationId: string
  abortController: AbortController
}

const renderTimeoutMs = 2000
const surfaceGap = 8

export class AssistantOverlayController {
  private current: ActiveSurface | null = null
  private operation: ActiveOperation | null = null
  private readonly disposers: Array<() => void>
  private readonly actionSurfaceListeners = new Set<() => void>()

  constructor(
    private readonly window: BrowserWindow,
    private readonly helper: AssistantNativeIntegration,
    private readonly settings: AssistantSettings,
    private readonly actionExecutor: AssistantActionExecutor,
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

  onActionSurfaceStarted(listener: () => void): () => void {
    this.actionSurfaceListeners.add(listener)
    return () => this.actionSurfaceListeners.delete(listener)
  }

  isActionSurfaceActive(): boolean {
    return this.current !== null && this.current.state.kind !== 'completion'
  }

  prepareCompletion(
    surfaceId: string,
    text: string,
    language: SurfaceViewState['language'],
    caretRect: PhysicalRect,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      this.beginSurface(
        {
          surfaceId,
          kind: 'completion',
          language,
          text,
        },
        caretRect,
        null,
        resolve,
      )
    })
  }

  revealCompletion(surfaceId: string): boolean {
    if (this.current?.state.surfaceId !== surfaceId || this.current.state.kind !== 'completion') {
      return false
    }
    this.activateWindow(false)
    return true
  }

  async dismissCompletion(surfaceId: string): Promise<void> {
    if (this.current?.state.surfaceId === surfaceId && this.current.state.kind === 'completion') {
      await this.dismiss(surfaceId, false)
    }
  }

  showMenu(inspection: ContextInspection, groups: ActionGroup[]): void {
    const settings = this.settings.getSnapshot()
    const language = settings.language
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
        actionShortcuts: Object.fromEntries(
          groups
            .flatMap((group) => group.actions)
            .map((action) => [action, settings.shortcuts[actionShortcutIdByAction[action]]]),
        ),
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
    const completion = current.state.kind === 'completion'
    const x = Math.max(workArea.x, Math.min(anchor.x, maximumX))
    const below = anchor.y + anchor.height + surfaceGap
    const above = anchor.y - height - surfaceGap
    const y = below <= maximumY ? below : Math.max(workArea.y, above)
    const bounds = { x, y, width, height }

    this.window.setBounds(bounds, false)
    if (completion) {
      const renderReady = current.renderReady
      current.renderReady = null
      renderReady?.(true)
      return
    }
    const physicalBounds = screen.dipToScreenRect(this.window, bounds)
    const menuState = current.state.kind === 'menu' ? current.state : null
    const actionShortcuts = menuState
      ? menuState.groups
          .flatMap((group) => group.actions)
          .flatMap((action) => {
            const shortcut = menuState.actionShortcuts[action]
            return shortcut ? [{ action, shortcut }] : []
          })
      : []
    const shown = await this.helper.showSurface(
      input.surfaceId,
      physicalBounds,
      current.state.kind === 'menu',
      actionShortcuts,
    )
    if (!shown) {
      await this.dismiss(input.surfaceId, false)
      return
    }
    if (this.current?.state.surfaceId !== input.surfaceId) {
      return
    }
    this.activateWindow(true)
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
      abortController: new AbortController(),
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
    if (requested.command === 'action') {
      if (!actions.includes(requested.action)) {
        return
      }
      void this.runAction({
        surfaceId: requested.surfaceId,
        action: requested.action,
      }).catch((error) => {
        console.error('Could not run the requested assistant action.', error)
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
    current.renderReady?.(false)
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
      this.current.renderReady?.(false)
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
    renderReady: ((ready: boolean) => void) | null = null,
  ): void {
    if (state.kind !== 'completion') {
      for (const listener of this.actionSurfaceListeners) {
        listener()
      }
    }
    const previous = this.current
    if (previous) {
      if (previous.state.kind === 'loading') {
        this.cancelOperation(previous.state.operationId)
      }
      clearTimeout(previous.renderTimer)
      previous.renderReady?.(false)
      if (previous.state.kind !== 'completion') {
        void this.helper.hideSurface(previous.state.surfaceId).catch((error) => {
          console.error('Could not deactivate the previous native surface.', error)
        })
      }
    }
    this.deactivateWindow()

    const renderTimer = setTimeout(() => {
      if (this.current?.state.surfaceId === state.surfaceId) {
        console.error(`Surface renderer did not acknowledge ${state.surfaceId} within 2000ms.`)
        void this.dismiss(state.surfaceId, state.kind !== 'completion').catch((error) => {
          console.error('Could not dismiss the unresponsive assistant surface.', error)
        })
      }
    }, renderTimeoutMs)

    this.current = { state, anchor, inspection, renderTimer, renderReady }
    this.window.webContents.send(ipcChannels.surface.stateChanged, state)
  }

  private activateWindow(interactive: boolean): void {
    if (this.window.isDestroyed()) {
      return
    }

    this.window.setOpacity(1)
    this.window.setIgnoreMouseEvents(!interactive)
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

    operation.abortController.abort(new Error('The assistant action was cancelled.'))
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

    let result: string
    try {
      result = await this.actionExecutor.execute(
        {
          action,
          content: actionContent,
          language: current.state.language,
        },
        operation.abortController.signal,
      )
    } catch (error) {
      if (operation.abortController.signal.aborted) {
        return
      }
      console.error('Could not execute the assistant action.', error)
      const { anchor, state } = current
      this.operation = null
      await this.dismiss(state.surfaceId, true)
      this.showError('actionFailed', anchor)
      return
    }

    const completedOperation = this.operation
    const completedSurface = this.current
    if (
      !completedOperation ||
      completedOperation.operationId !== operationId ||
      !completedSurface ||
      completedSurface.state.kind !== 'loading' ||
      completedSurface.state.operationId !== operationId ||
      !completedSurface.inspection
    ) {
      return
    }

    const { language, surfaceId } = completedSurface.state
    const { anchor, inspection: capturedInspection } = completedSurface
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
        result,
      },
      anchor,
      capturedInspection,
    )
  }
}
