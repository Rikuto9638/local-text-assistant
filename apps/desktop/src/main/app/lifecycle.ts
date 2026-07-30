import { app } from 'electron'

import type { Assistant } from '@main/assistant/create'
import type { InlineCompletionServer } from '@main/integrations/inline-completion/create'
import type { NativeHelperClient } from '@main/integrations/native-helper/client'

export type AppLifecycle = {
  shutdownAndExit(relaunch?: boolean): Promise<void>
}

export function createAppLifecycle(
  assistant: Assistant,
  nativeHelper: NativeHelperClient,
  inlineCompletion: InlineCompletionServer,
  disposeSettingsSubscription: () => void,
): AppLifecycle {
  let exitOperation: Promise<void> | null = null

  return {
    shutdownAndExit(relaunch = false): Promise<void> {
      exitOperation ??= (async () => {
        disposeSettingsSubscription()
        assistant.dispose()
        await inlineCompletion.stop()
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
