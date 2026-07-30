import { optimizer } from '@electron-toolkit/utils'
import { app } from 'electron'

import { createAssistant } from '@main/assistant/create'
import { createFoundry } from '@main/foundry/create'
import { createInlineCompletion } from '@main/integrations/inline-completion/create'
import { NativeHelperClient } from '@main/integrations/native-helper/client'
import { NativeHelperAssistantAdapter } from '@main/integrations/native-helper/assistant-adapter'
import { createSettings } from '@main/settings/create'
import { registerApplicationIpc } from './ipc'
import { createAppLifecycle } from './lifecycle'
import type { RuntimePaths } from './runtime-paths'
import { configureElectronWindows, createMainWindow, createOverlayWindow } from './windows'

export type Application = {
  start(): Promise<void>
  shutdownAndExit(relaunch?: boolean): Promise<void>
}

export async function createApplication(runtimePaths: RuntimePaths): Promise<Application> {
  configureElectronWindows()
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const settings = await createSettings(runtimePaths.userData)
  const foundry = createFoundry(runtimePaths.appData, settings.getSnapshot().models.cacheDirectory)
  const nativeHelper = new NativeHelperClient()
  const assistantNativeIntegration = new NativeHelperAssistantAdapter(nativeHelper)
  const overlayWindow = createOverlayWindow()
  const assistant = createAssistant(settings, assistantNativeIntegration, overlayWindow.window)
  const inlineCompletion = createInlineCompletion(foundry, settings)
  const disposeSettingsSubscription = settings.onCommitted(assistant.applySettings)
  const lifecycle = createAppLifecycle(
    assistant,
    nativeHelper,
    inlineCompletion,
    disposeSettingsSubscription,
  )

  registerApplicationIpc({
    assistant,
    foundry,
    nativeHelper,
    settings,
    runtimePaths,
    lifecycle,
  })

  let started = false
  return {
    async start(): Promise<void> {
      if (started) {
        return
      }
      started = true

      createMainWindow()
      await overlayWindow.ready
      await nativeHelper.initialize()
      await inlineCompletion.start()
      assistant.applySettings(settings.getSnapshot())

      app.on('activate', () => {
        createMainWindow()
      })
    },
    shutdownAndExit: lifecycle.shutdownAndExit,
  }
}
