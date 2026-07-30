import { ipcMain } from 'electron'
import { browserProviderPortSchema } from '@local-text-assistant/protocols/browser-provider'
import { ipcChannels } from '@shared/ipc/channels'
import type { BrowserExtensionServer } from './server'

export function registerBrowserExtensionIpc(
  server: BrowserExtensionServer,
  broadcast: (channel: string, payload: unknown) => void,
): void {
  ipcMain.handle(ipcChannels.browserExtension.getDefaultPort, () => server.getDefaultPort())
  ipcMain.handle(ipcChannels.browserExtension.setPort, async (_event, input: unknown) => {
    const settingsSnapshot = await server.setPort(
      input === null ? null : browserProviderPortSchema.parse(input),
    )
    broadcast(ipcChannels.settings.changed, settingsSnapshot)
    return settingsSnapshot
  })
}
