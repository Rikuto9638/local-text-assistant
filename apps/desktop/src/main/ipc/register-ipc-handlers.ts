import { registerModelsIpc } from './register-models-ipc'
import { registerNativeHelperIpc } from './register-native-helper-ipc'
import { registerSettingsIpc } from './register-settings-ipc'
import { registerSurfaceIpc } from './register-surface-ipc'

let registered = false

export function registerIpcHandlers(): void {
  if (registered) {
    return
  }

  registerSettingsIpc()
  registerModelsIpc()
  registerNativeHelperIpc()
  registerSurfaceIpc()

  registered = true
}
