import type { BrowserWindow } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import type { AssistantActionExecutor } from './actions/executor'
import type { ActionContextPort, ContextInspectionPort } from './actions/ports'
import { AssistantActionService } from './actions/service'
import { AssistantActivationService } from './activation'
import type { CompletionExecutor } from './completion/executor'
import { InlineCompletionService } from './completion/service'
import type { AssistantSettings, IntegrationHealthPort } from './dependencies'
import { AssistantOverlayController } from './overlay/controller'
import type { OverlayInteractionPort } from './overlay/ports'
import { AssistantSurfaceCoordinator } from './overlay/surface-coordinator'
import { GlobalShortcutService } from './shortcuts'
import type { CompletionTargetProvider } from './completion/ports'
import type { InteractionInspectionPort } from './interaction'

type AssistantProviderPorts = ActionContextPort &
  ContextInspectionPort &
  CompletionTargetProvider &
  InteractionInspectionPort
type AssistantNativePorts = IntegrationHealthPort & OverlayInteractionPort

export type Assistant = {
  overlay: AssistantOverlayController
  actions: AssistantActionService
  applySettings(settings: PersistedSettings): void
  setShortcutCaptureActive(active: boolean): void
  dispose(): void
}

export function createAssistant(
  settings: AssistantSettings,
  provider: AssistantProviderPorts,
  nativeHelper: AssistantNativePorts,
  overlayWindow: BrowserWindow,
  executors: {
    actions: AssistantActionExecutor
    completion: CompletionExecutor
  },
): Assistant {
  const overlay = new AssistantOverlayController(overlayWindow, nativeHelper)
  const surfaces = new AssistantSurfaceCoordinator(overlay)
  const actions = new AssistantActionService(provider, settings, surfaces, executors.actions)
  const activation = new AssistantActivationService(
    nativeHelper,
    provider,
    settings,
    new GlobalShortcutService(),
    actions,
  )
  const completion = new InlineCompletionService(
    provider,
    nativeHelper,
    settings,
    surfaces,
    executors.completion,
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
