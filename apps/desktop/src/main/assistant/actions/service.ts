import { randomUUID } from 'node:crypto'

import type {
  ActionContentCapture,
  ContextInspection,
  PhysicalRect,
} from '@shared/contracts/context'
import { actionShortcutIdByAction, type AppLanguage } from '@shared/contracts/settings'
import type {
  ActionGroup,
  AssistantAction,
  SurfaceActionInput,
  SurfaceViewState,
} from '@shared/contracts/surface'
import type { AssistantSettings, SurfaceNavigationRequested } from '../dependencies'
import { ModelNotLoadedError } from '../inference/ports'
import { chooseContextAnchor } from '../overlay/positioning'
import type { SurfaceLease } from '../overlay/ports'
import {
  captureActionContent,
  hasRequiredActionContent,
  isSameContextTarget,
} from './context-capture'
import type { AssistantActionExecutor } from './executor'
import type { ActionContextPort, ActionSurfacePort } from './ports'

type ActiveActionSurface = {
  lease: SurfaceLease
  state: Exclude<SurfaceViewState, { kind: 'completion' }>
  anchor: PhysicalRect
  inspection: ContextInspection | null
}

type ActiveOperation = {
  operationId: string
  abortController: AbortController
}

export class AssistantActionService {
  private active: ActiveActionSurface | null = null
  private operation: ActiveOperation | null = null
  private readonly disposeNavigation: () => void

  constructor(
    private readonly context: ActionContextPort,
    private readonly settings: AssistantSettings,
    private readonly surfaces: ActionSurfacePort,
    private readonly executor: AssistantActionExecutor,
  ) {
    this.disposeNavigation = surfaces.onNavigationRequested((requested) => {
      this.handleNavigation(requested)
    })
  }

  showMenu(inspection: ContextInspection, groups: ActionGroup[]): void {
    const settings = this.settings.getSnapshot()
    const selectedAction = groups[0]?.actions[0]
    if (!selectedAction) {
      throw new Error('Cannot show an action menu without actions.')
    }
    this.present(
      {
        surfaceId: randomUUID(),
        kind: 'menu',
        language: settings.language,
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
    this.present(
      {
        surfaceId: randomUUID(),
        kind: 'error',
        language: this.settings.getSnapshot().language,
        errorCode,
      },
      anchor,
      null,
    )
  }

  dismissCurrent(): Promise<void> {
    return this.surfaces.dismissCurrent()
  }

  async runAction(input: SurfaceActionInput): Promise<void> {
    const current = this.active
    if (
      !current ||
      current.state.surfaceId !== input.surfaceId ||
      current.state.kind !== 'menu' ||
      !current.inspection ||
      !current.state.groups.some((group) => group.actions.includes(input.action))
    ) {
      return
    }

    const inspection = current.inspection
    const anchor = current.anchor
    this.active = null
    await current.lease.dismiss()

    const operationId = randomUUID()
    const loading = this.present(
      {
        surfaceId: randomUUID(),
        kind: 'loading',
        language: this.settings.getSnapshot().language,
        operationId,
        action: input.action,
      },
      anchor,
      inspection,
    )
    if (!loading) {
      return
    }
    const operation = {
      operationId,
      abortController: new AbortController(),
    }
    this.operation = operation
    await this.captureActionContext(operation, loading, input.action, inspection)
  }

  dispose(): void {
    this.disposeNavigation()
    this.cancelOperation()
    this.active = null
  }

  private present(
    state: ActiveActionSurface['state'],
    anchor: PhysicalRect,
    inspection: ContextInspection | null,
  ): ActiveActionSurface | null {
    const lease = this.surfaces.acquire('action', state.surfaceId, () => {
      if (this.active?.state.surfaceId === state.surfaceId) {
        this.active = null
        this.cancelOperation()
      }
    })
    if (!lease) {
      return null
    }
    const active = { lease, state, anchor, inspection }
    this.active = active
    void lease
      .present(state, anchor, inspection ?? undefined)
      .then((presented) => {
        if (!presented && this.active === active) {
          this.active = null
          this.cancelOperation()
        }
      })
      .catch((error) => {
        console.error('Could not present the assistant action surface.', error)
        if (this.active === active) {
          this.active = null
          this.cancelOperation()
        }
      })
    return active
  }

  private handleNavigation(requested: SurfaceNavigationRequested): void {
    const current = this.active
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

    const state = { ...current.state, selectedAction }
    current.state = state
    current.lease.update(state)
  }

  private async captureActionContext(
    operation: ActiveOperation,
    loading: ActiveActionSurface,
    action: AssistantAction,
    inspection: ContextInspection,
  ): Promise<void> {
    let errorCode: string | null = null
    let actionContent: ActionContentCapture | null = null
    try {
      const result = await captureActionContent(this.context, action, inspection)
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

    if (!this.isCurrent(operation, loading)) {
      return
    }
    if (
      !actionContent ||
      !isSameContextTarget(inspection, actionContent.target) ||
      !hasRequiredActionContent(action, inspection, actionContent)
    ) {
      await this.finishWithError(loading, errorCode ?? 'contextChanged')
      return
    }

    const language = loading.state.language
    let result = ''
    try {
      for await (const delta of this.executor.execute(
        {
          action,
          content: actionContent,
          appContext: {
            appName: inspection.window.appName || inspection.window.title,
            fieldName: inspection.focusedControl.name,
          },
          language,
        },
        operation.abortController.signal,
      )) {
        if (!this.isCurrent(operation, loading)) {
          return
        }
        result += delta
        this.showResult(loading, action, language, result.trimStart())
      }
    } catch (error) {
      if (operation.abortController.signal.aborted) {
        return
      }
      console.error('Could not execute the assistant action.', error)
      await this.finishWithError(
        loading,
        error instanceof ModelNotLoadedError ? 'modelNotLoaded' : 'actionFailed',
      )
      return
    }

    if (!this.isCurrent(operation, loading)) {
      return
    }
    if (!result.trim()) {
      await this.finishWithError(loading, 'actionFailed')
      return
    }
    this.operation = null
    this.showResult(loading, action, language, result.trim())
  }

  /** Turns the loading surface into a result surface, keeping the same overlay window open. */
  private showResult(
    surface: ActiveActionSurface,
    action: AssistantAction,
    language: AppLanguage,
    result: string,
  ): void {
    surface.state = {
      surfaceId: surface.state.surfaceId,
      kind: 'result',
      language,
      action,
      result,
    }
    surface.lease.update(surface.state)
  }

  private async finishWithError(loading: ActiveActionSurface, errorCode: string): Promise<void> {
    this.operation = null
    if (this.active === loading) {
      this.active = null
    }
    await loading.lease.dismiss()
    if (!this.active) {
      this.showError(errorCode, loading.anchor)
    }
  }

  private isCurrent(operation: ActiveOperation, surface: ActiveActionSurface): boolean {
    return this.operation === operation && this.active === surface
  }

  private cancelOperation(): void {
    if (!this.operation) {
      return
    }
    this.operation.abortController.abort(new Error('The assistant action was cancelled.'))
    this.operation = null
  }
}
