import { optimizer } from '@electron-toolkit/utils'
import { app } from 'electron'
import { initializeAssistantActivationService } from './assistant-activation/instance'
import { initializeFoundryService } from './foundry/instance'
import { registerIpcHandlers } from './ipc/register-ipc-handlers'
import { shutdownAndExit } from './lifecycle'
import { initializeNativeHelperService } from './native-helper/instance'
import { initializeRuntimePaths } from './runtime-paths'
import { initializeSettingsService } from './settings/instance'
import { initializeSurfaceController } from './surface/instance'
import { configureElectronWindows, createMainWindow, createOverlayWindow } from './windows'

initializeRuntimePaths()

app.whenReady().then(async () => {
  const settingsService = await initializeSettingsService()
  initializeFoundryService()
  const helper = initializeNativeHelperService()
  const overlay = createOverlayWindow()
  initializeSurfaceController(overlay.window)
  const activation = initializeAssistantActivationService()
  registerIpcHandlers()

  configureElectronWindows()

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createMainWindow()
  await overlay.ready
  await helper.initialize()
  activation.syncSettings(settingsService.getSnapshot())

  app.on('activate', function () {
    createMainWindow()
  })
})

app.on('before-quit', (event) => {
  event.preventDefault()
  void shutdownAndExit()
})
