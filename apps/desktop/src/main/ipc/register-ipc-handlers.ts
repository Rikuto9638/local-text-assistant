import { ipcMain } from 'electron'
import { getFoundryService } from '@main/foundry/instance'
import { ipcChannels } from '@shared/ipc/channels'
import { registerModelsIpc } from './register-models-ipc'
import { registerSettingsIpc } from './register-settings-ipc'

let registered = false

export function registerIpcHandlers(): void {
  if (registered) {
    return
  }

  const foundryService = getFoundryService()
  registerSettingsIpc()
  registerModelsIpc()

  ipcMain.handle(ipcChannels.assistant.infer, (_event, prompt: unknown) => {
    if (typeof prompt !== 'string') {
      throw new TypeError('プロンプトは文字列で指定してください。')
    }

    return foundryService.infer(prompt)
  })

  registered = true
}
