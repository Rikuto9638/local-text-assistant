import type { BrowserWindow } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import { ModelAssistantActionExecutor } from './actions/model-executor'
import type { ActionContextPort, ContextInspectionPort } from './actions/ports'
import { AssistantActionService } from './actions/service'
import { AssistantActivationService } from './activation'
import { ModelCompletionExecutor } from './completion/model-executor'
import { InlineCompletionService } from './completion/service'
import type { AssistantSettings, IntegrationHealthPort } from './dependencies'
import type { TextGenerationPort } from './inference/ports'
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
  generation: TextGenerationPort,
  overlayWindow: BrowserWindow,
): Assistant {
  const overlay = new AssistantOverlayController(overlayWindow, nativeHelper)
  const surfaces = new AssistantSurfaceCoordinator(overlay)
  const actions = new AssistantActionService(
    nativeHelper,
    settings,
    surfaces,
    new ModelAssistantActionExecutor(generation, settings),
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
    new ModelCompletionExecutor(generation, settings),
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
