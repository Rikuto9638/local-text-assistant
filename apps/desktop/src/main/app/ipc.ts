import { registerAssistantIpc } from '@main/assistant/ipc'
import { registerFoundryIpc } from '@main/foundry/ipc'
import type { FoundryService } from '@main/foundry/service'
import type { NativeHelperClient } from '@main/integrations/native-helper/client'
import { registerNativeHelperIpc } from '@main/integrations/native-helper/ipc'
import { registerBrowserExtensionIpc } from '@main/integrations/browser-extension/ipc'
import type { BrowserExtensionServer } from '@main/integrations/browser-extension/server'
import { registerSettingsIpc } from '@main/settings/ipc'
import type { SettingsService } from '@main/settings/service'
import type { Assistant } from '@main/assistant/create'
import { broadcastToRendererWindows } from './renderer-broadcast'
import type { AppLifecycle } from './lifecycle'
import {
  migrateRuntimeAppDataDirectory,
  validateRuntimeAppDataMigration,
  type RuntimePaths,
} from './runtime-paths'

export type ApplicationIpcDependencies = {
  assistant: Assistant
  foundry: FoundryService
  nativeHelper: NativeHelperClient
  browserExtensionServer: BrowserExtensionServer
  settings: SettingsService
  runtimePaths: RuntimePaths
  lifecycle: AppLifecycle
}

let registered = false

export function registerApplicationIpc({
  assistant,
  foundry,
  nativeHelper,
  browserExtensionServer,
  settings,
  runtimePaths,
  lifecycle,
}: ApplicationIpcDependencies): void {
  if (registered) {
    return
  }

  registerSettingsIpc({
    settings,
    appDataDirectory: runtimePaths.appData,
    validateAppDataDirectory: (directory) =>
      validateRuntimeAppDataMigration(runtimePaths, directory),
    migrateAppDataDirectory: (directory) => migrateRuntimeAppDataDirectory(runtimePaths, directory),
    restart: () => lifecycle.shutdownAndExit(true),
    broadcast: broadcastToRendererWindows,
  })
  registerFoundryIpc(foundry, settings, broadcastToRendererWindows)
  registerNativeHelperIpc(nativeHelper, broadcastToRendererWindows)
  registerAssistantIpc(assistant)
  registerBrowserExtensionIpc(browserExtensionServer, broadcastToRendererWindows)

  registered = true
}
