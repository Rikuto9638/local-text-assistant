import type { BrowserWindow } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import type { ActionExecutor } from './actions/executor'
import type { ActionContextPort, ContextInspectionPort } from './actions/ports'
import { ActionService } from './actions/service'
import { ActivationService } from './activation'
import type { CompletionExecutor } from './completion/executor'
import { InlineCompletionService } from './completion/service'
import type { AssistantSettings, IntegrationHealthPort } from './dependencies'
import { OverlayController } from './overlay/controller'
import type { OverlayInteractionPort } from './overlay/ports'
import { SurfaceCoordinator } from './overlay/surface-coordinator'
import { GlobalShortcutService } from './shortcuts'
import type { CompletionTargetProvider } from './completion/ports'
import type { InteractionInspectionPort } from './interaction'

type ProviderPorts = ActionContextPort &
  ContextInspectionPort &
  CompletionTargetProvider &
  InteractionInspectionPort
type NativePorts = IntegrationHealthPort & OverlayInteractionPort

export type Assistant = {
  overlay: OverlayController
  actions: ActionService
  completion: InlineCompletionService
  applySettings(settings: PersistedSettings): void
  setShortcutCaptureActive(active: boolean): void
  dispose(): void
}

export function createAssistant(
  settings: AssistantSettings,
  provider: ProviderPorts,
  native: NativePorts,
  overlayWindow: BrowserWindow,
  executors: {
    actions: ActionExecutor
    completion: CompletionExecutor
  },
): Assistant {
  const overlay = new OverlayController(overlayWindow, native)
  const surfaces = new SurfaceCoordinator(overlay)
  const actions = new ActionService(provider, settings, surfaces, executors.actions)
  const activation = new ActivationService(
    native,
    provider,
    settings,
    new GlobalShortcutService(),
    actions,
  )
  const completion = new InlineCompletionService(
    provider,
    native,
    settings,
    surfaces,
    executors.completion,
  )

  return {
    overlay,
    actions,
    completion,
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
