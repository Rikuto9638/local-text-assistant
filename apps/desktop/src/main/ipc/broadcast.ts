import { BrowserWindow } from 'electron'

export function broadcastToRendererWindows(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed() || window.webContents.isDestroyed()) {
      continue
    }

    window.webContents.send(channel, payload)
  }
}
