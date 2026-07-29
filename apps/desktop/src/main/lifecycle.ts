import { app } from 'electron'

import { getAssistantActivationService } from '@main/assistant-activation/instance'
import { getNativeHelperService } from '@main/native-helper/instance'
import { getSurfaceController } from '@main/surface/instance'

let exitOperation: Promise<void> | null = null

export function shutdownAndExit(relaunch = false): Promise<void> {
  exitOperation ??= (async () => {
    getAssistantActivationService().dispose()
    getSurfaceController().dispose()
    await getNativeHelperService().shutdown()
    if (relaunch) {
      app.relaunch()
    }
    app.exit(0)
  })()
  return exitOperation
}
