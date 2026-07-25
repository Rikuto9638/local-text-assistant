import { registerInferenceIpc } from './register-inference-ipc'
import { registerModelsIpc } from './register-models-ipc'
import { registerSettingsIpc } from './register-settings-ipc'

let registered = false

export function registerIpcHandlers(): void {
  if (registered) {
    return
  }

  registerSettingsIpc()
  registerModelsIpc()
  registerInferenceIpc()

  registered = true
}
