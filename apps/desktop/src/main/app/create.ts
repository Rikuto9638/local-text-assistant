import { optimizer } from '@electron-toolkit/utils'
import { app } from 'electron'

import { createAssistant } from '@main/assistant/create'
import { DummyAssistantActionExecutor } from '@main/assistant/actions/dummy-executor'
import { DummyCompletionExecutor } from '@main/assistant/completion/dummy-executor'
import { ProviderRegistry } from '@main/assistant/providers/registry'
import { ProviderRouter } from '@main/assistant/providers/router'
import { createFoundry } from '@main/foundry/create'
import { NativeHelperClient } from '@main/integrations/native-helper/client'
import { NativeHelperAssistantAdapter } from '@main/integrations/native-helper/assistant-adapter'
import {
  NativeApplicationProvider,
  nativeApplicationProviderId,
} from '@main/integrations/native-helper/provider'
import { BrowserExtensionServer } from '@main/integrations/browser-extension/server'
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
  const browserExtensionServer = new BrowserExtensionServer(settings, !app.isPackaged)
  const assistantNativeIntegration = new NativeHelperAssistantAdapter(nativeHelper)
  const providerRegistry = new ProviderRegistry()
  const disposeNativeProvider = providerRegistry.register(
    new NativeApplicationProvider(assistantNativeIntegration),
  )
  const providerRouter = new ProviderRouter(providerRegistry, nativeApplicationProviderId)
  const overlayWindow = createOverlayWindow()
  const assistant = createAssistant(
    settings,
    providerRouter,
    assistantNativeIntegration,
    overlayWindow.window,
    {
      actions: new DummyAssistantActionExecutor(),
      completion: new DummyCompletionExecutor(),
    },
  )
  const disposeSettingsSubscription = settings.onCommitted((snapshot) => {
    assistant.applySettings(snapshot)
    void nativeHelper
      .configureContextCapture(snapshot.assistant.contextCapture)
      .catch((error) => console.error('Could not update native context capture limits.', error))
  })
  const lifecycle = createAppLifecycle(
    assistant,
    nativeHelper,
    browserExtensionServer,
    disposeSettingsSubscription,
    () => {
      providerRouter.dispose()
      disposeNativeProvider()
      providerRegistry.dispose()
    },
  )

  registerApplicationIpc({
    assistant,
    browserExtensionServer,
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
      await browserExtensionServer.start()
      const snapshot = settings.getSnapshot()
      await nativeHelper.initialize(snapshot.assistant.contextCapture)
      assistant.applySettings(snapshot)

      app.on('activate', () => {
        createMainWindow()
      })
    },
    shutdownAndExit: lifecycle.shutdownAndExit,
  }
}
