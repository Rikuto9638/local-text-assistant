import { ipcMain } from 'electron'
import { z } from 'zod'

import { getSurfaceController } from '@main/surface/instance'
import { assistantActionIds } from '@shared/contracts/surface'
import { ipcChannels } from '@shared/ipc/channels'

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

export function registerSurfaceIpc(): void {
  const surface = getSurfaceController()

  ipcMain.handle(ipcChannels.surface.rendered, (_event, input: unknown) =>
    surface.rendered(renderedSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.runAction, (_event, input: unknown) =>
    surface.runAction(actionSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.dismiss, (_event, input: unknown) =>
    surface.dismiss(dismissSchema.parse(input).surfaceId, true),
  )
}
