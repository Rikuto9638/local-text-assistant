import { ipcMain } from 'electron'
import { z } from 'zod'

import { assistantActionIds } from '@shared/contracts/surface'
import { ipcChannels } from '@shared/ipc/channels'
import type { Assistant } from './create'

const renderedSchema = z.strictObject({
  surfaceId: z.string().uuid(),
  width: z.number().positive(),
  height: z.number().positive(),
})

const actionSchema = z.strictObject({
  surfaceId: z.string().uuid(),
  action: z.enum(assistantActionIds),
})

const dismissSchema = z.strictObject({
  surfaceId: z.string().uuid(),
})

export function registerAssistantIpc(assistant: Assistant): void {
  const { actions, overlay } = assistant
  const shortcutCaptureOwners = new Set<number>()
  const observedWebContents = new Set<number>()
  const updateShortcutCaptureState = (): void => {
    assistant.setShortcutCaptureActive(shortcutCaptureOwners.size > 0)
  }
  const releaseShortcutCapture = (webContentsId: number): void => {
    shortcutCaptureOwners.delete(webContentsId)
    observedWebContents.delete(webContentsId)
    updateShortcutCaptureState()
  }

  ipcMain.handle(ipcChannels.assistant.setShortcutCaptureActive, (event, input: unknown) => {
    const active = z.boolean().parse(input)
    const webContentsId = event.sender.id
    if (active) {
      shortcutCaptureOwners.add(webContentsId)
      if (!observedWebContents.has(webContentsId)) {
        observedWebContents.add(webContentsId)
        event.sender.once('destroyed', () => releaseShortcutCapture(webContentsId))
        event.sender.once('render-process-gone', () => releaseShortcutCapture(webContentsId))
      }
    } else {
      shortcutCaptureOwners.delete(webContentsId)
    }
    updateShortcutCaptureState()
  })
  ipcMain.handle(ipcChannels.surface.rendered, (_event, input: unknown) =>
    overlay.rendered(renderedSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.runAction, (_event, input: unknown) =>
    actions.runAction(actionSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.dismiss, (_event, input: unknown) =>
    overlay.dismiss(dismissSchema.parse(input).surfaceId, true),
  )
}
