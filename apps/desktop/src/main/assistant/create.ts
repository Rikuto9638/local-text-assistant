import type { BrowserWindow } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import { DummyAssistantActionExecutor } from './actions/dummy-executor'
import { AssistantActivationService } from './activation'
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

  return {
    overlay,
    applySettings: (snapshot) => activation.applySettings(snapshot),
    setShortcutCaptureActive: (active) => activation.setShortcutCaptureActive(active),
    dispose() {
      activation.dispose()
      overlay.dispose()
    },
  }
}
