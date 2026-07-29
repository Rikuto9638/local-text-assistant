import { ipcMain } from 'electron'
import { z } from 'zod'

import { assistantActionIds } from '@shared/contracts/surface'
import { ipcChannels } from '@shared/ipc/channels'
import type { AssistantOverlayController } from './overlay/controller'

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

export function registerAssistantIpc(overlay: AssistantOverlayController): void {
  ipcMain.handle(ipcChannels.surface.rendered, (_event, input: unknown) =>
    overlay.rendered(renderedSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.runAction, (_event, input: unknown) =>
    overlay.runAction(actionSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.dismiss, (_event, input: unknown) =>
    overlay.dismiss(dismissSchema.parse(input).surfaceId, true),
  )
}
