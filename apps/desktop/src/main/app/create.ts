import { optimizer } from '@electron-toolkit/utils'
import { app } from 'electron'

import { createAssistant } from '@main/assistant/create'
import { DummyActionExecutor } from '@main/assistant/actions/dummy-executor'
import { DummyCompletionExecutor } from '@main/assistant/completion/dummy-executor'
import { ProviderRegistry } from '@main/assistant/providers/registry'
import { ProviderRouter } from '@main/assistant/providers/router'
import { createFoundry } from '@main/foundry/create'
import { NativeHelperClient } from '@main/integrations/native-helper/client'
import { NativeHelperAdapter } from '@main/integrations/native-helper/adapter'
import { NativeProvider, nativeProviderId } from '@main/integrations/native-helper/provider'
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
  const nativeAdapter = new NativeHelperAdapter(nativeHelper)
  const providerRegistry = new ProviderRegistry()
  providerRegistry.register(new NativeProvider(nativeAdapter))
  const providerRouter = new ProviderRouter(providerRegistry, nativeProviderId)
  const browserExtensionServer = new BrowserExtensionServer(
    settings,
    !app.isPackaged,
    providerRegistry,
  )
  const overlayWindow = createOverlayWindow()
  const assistant = createAssistant(settings, providerRouter, nativeAdapter, overlayWindow.window, {
    actions: new DummyActionExecutor(),
    completion: new DummyCompletionExecutor(),
  })
  const disposeSettings = settings.onCommitted((snapshot) => {
    assistant.applySettings(snapshot)
    void nativeHelper
      .configureContextCapture(snapshot.assistant.contextCapture)
      .catch((error) => console.error('Could not update native context capture limits.', error))
  })
  const lifecycle = createAppLifecycle(
    assistant,
    nativeHelper,
    browserExtensionServer,
    disposeSettings,
    () => {
      providerRouter.dispose()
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
      const snapshot = settings.getSnapshot()
      if (
        snapshot.models.hasAppliedSelection &&
        snapshot.models.selectedModelId &&
        snapshot.models.selectedVariantId
      ) {
        void foundry
          .loadModel({
            modelId: snapshot.models.selectedModelId,
            variantId: snapshot.models.selectedVariantId,
          })
          .catch((error) => console.error('Could not restore the applied model.', error))
      }
      await overlayWindow.ready
      await browserExtensionServer.start()
      await nativeHelper.initialize(snapshot.assistant.contextCapture)
      assistant.applySettings(snapshot)

      app.on('activate', () => {
        createMainWindow()
      })
    },
    shutdownAndExit: lifecycle.shutdownAndExit,
  }
}
