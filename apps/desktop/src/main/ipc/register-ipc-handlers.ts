import { ipcMain } from 'electron'
import { infer } from '@main/foundry'
import { ipcChannels } from '@shared/ipc/channels'
import { registerSettingsIpc } from './register-settings-ipc'

let registered = false

export function registerIpcHandlers(): void {
  if (registered) {
    return
  }

  registerSettingsIpc()

  ipcMain.handle(ipcChannels.assistant.infer, (_event, prompt: unknown) => {
    if (typeof prompt !== 'string') {
      throw new TypeError('プロンプトは文字列で指定してください。')
    }

    return infer(prompt)
  })

  registered = true
}
