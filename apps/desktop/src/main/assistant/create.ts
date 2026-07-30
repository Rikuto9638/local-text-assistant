import type { BrowserWindow } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import { DummyAssistantActionExecutor } from './actions/dummy-executor'
import type { ActionContextPort, ContextInspectionPort } from './actions/ports'
import { AssistantActionService } from './actions/service'
import { AssistantActivationService } from './activation'
import { DummyCompletionExecutor } from './completion/dummy-executor'
import { InlineCompletionService } from './completion/service'
import type { AssistantSettings, IntegrationHealthPort } from './dependencies'
import { AssistantOverlayController } from './overlay/controller'
import type { OverlayInteractionPort } from './overlay/ports'
import { AssistantSurfaceCoordinator } from './overlay/surface-coordinator'
import { GlobalShortcutService } from './shortcuts'
import type { CompletionTargetProvider } from './completion/ports'

type AssistantNativePorts = ActionContextPort &
  ContextInspectionPort &
  CompletionTargetProvider &
  IntegrationHealthPort &
  OverlayInteractionPort

export type Assistant = {
  overlay: AssistantOverlayController
  actions: AssistantActionService
  applySettings(settings: PersistedSettings): void
  setShortcutCaptureActive(active: boolean): void
  dispose(): void
}

export function createAssistant(
  settings: AssistantSettings,
  nativeHelper: AssistantNativePorts,
  overlayWindow: BrowserWindow,
): Assistant {
  const overlay = new AssistantOverlayController(overlayWindow, nativeHelper)
  const surfaces = new AssistantSurfaceCoordinator(overlay)
  const actions = new AssistantActionService(
    nativeHelper,
    settings,
    surfaces,
    new DummyAssistantActionExecutor(),
  )
  const activation = new AssistantActivationService(
    nativeHelper,
    settings,
    new GlobalShortcutService(),
    actions,
  )
  const completion = new InlineCompletionService(
    nativeHelper,
    settings,
    surfaces,
    new DummyCompletionExecutor(),
  )

  return {
    overlay,
    actions,
    applySettings: (snapshot) => {
      activation.applySettings(snapshot)
      completion.applySettings(snapshot)
    },
    setShortcutCaptureActive: (active) => {
      activation.setShortcutCaptureActive(active)
      completion.setSuspended(active)
    },
    dispose() {
      completion.dispose()
      activation.dispose()
      actions.dispose()
      surfaces.dispose()
      overlay.dispose()
    },
  }
}
