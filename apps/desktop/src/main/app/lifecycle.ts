import { app } from 'electron'

import type { Assistant } from '@main/assistant/create'
import type { NativeHelperClient } from '@main/integrations/native-helper/client'
import type { BrowserExtensionServer } from '@main/integrations/browser-extension/server'

export type AppLifecycle = {
  shutdownAndExit(relaunch?: boolean): Promise<void>
}

export function createAppLifecycle(
  assistant: Assistant,
  nativeHelper: NativeHelperClient,
  browserExtensionServer: BrowserExtensionServer,
  disposeSettingsSubscription: () => void,
  disposeProviders: () => void,
): AppLifecycle {
  let exitOperation: Promise<void> | null = null

  return {
    shutdownAndExit(relaunch = false): Promise<void> {
      exitOperation ??= (async () => {
        disposeSettingsSubscription()
        assistant.dispose()
        disposeProviders()
        await browserExtensionServer.stop()
        await nativeHelper.shutdown()
        if (relaunch) {
          app.relaunch()
        }
        app.exit(0)
      })()
      return exitOperation
    },
  }
}
