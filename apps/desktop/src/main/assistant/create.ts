import type { BrowserWindow } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import { DummyAssistantActionExecutor } from './actions/dummy-executor'
import { AssistantActivationService } from './activation'
import { DummyCompletionExecutor } from './completion/dummy-executor'
import { InlineCompletionService } from './completion/service'
import type { AssistantNativeIntegration, AssistantSettings } from './dependencies'
import { AssistantOverlayController } from './overlay/controller'
import { GlobalShortcutService } from './shortcuts'

export type Assistant = {
  overlay: AssistantOverlayController
  applySettings(settings: PersistedSettings): void
  setShortcutCaptureActive(active: boolean): void
  dispose(): void
}

export function createAssistant(
  settings: AssistantSettings,
  nativeHelper: AssistantNativeIntegration,
  overlayWindow: BrowserWindow,
): Assistant {
  const overlay = new AssistantOverlayController(
    overlayWindow,
    nativeHelper,
    settings,
    new DummyAssistantActionExecutor(),
  )
  const activation = new AssistantActivationService(
    nativeHelper,
    settings,
    new GlobalShortcutService(),
    overlay,
  )
  const completion = new InlineCompletionService(
    nativeHelper,
    settings,
    overlay,
    new DummyCompletionExecutor(),
  )

  return {
    overlay,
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
      overlay.dispose()
    },
  }
}
