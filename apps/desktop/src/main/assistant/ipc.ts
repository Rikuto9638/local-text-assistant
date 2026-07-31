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

const regionSchema = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

const regionsSchema = z.strictObject({
  surfaceId: z.string().uuid(),
  regions: z.array(regionSchema).max(4),
})

const actionSchema = z.strictObject({
  surfaceId: z.string().uuid(),
  action: z.enum(assistantActionIds),
})

const parametersSchema = z.strictObject({
  surfaceId: z.string().uuid(),
  parameters: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('none') }),
    z.strictObject({ kind: z.literal('translate'), targetLanguage: z.string().trim().min(1) }),
    z.strictObject({ kind: z.literal('ask'), question: z.string().trim().min(1) }),
    z.strictObject({ kind: z.literal('draft'), instruction: z.string().trim().min(1) }),
  ]),
})

const resultCommandSchema = z.strictObject({
  surfaceId: z.string().uuid(),
  command: z.enum(['accept', 'reject', 'copy', 'copyAndClose', 'retry']),
})

const dismissSchema = z.strictObject({
  surfaceId: z.string().uuid(),
})

export function registerAssistantIpc(assistant: Assistant): void {
  const { actions, completion, overlay } = assistant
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
  ipcMain.handle(ipcChannels.surface.setRegions, (_event, input: unknown) => {
    const parsed = regionsSchema.parse(input)
    overlay.setRegions(parsed.surfaceId, parsed.regions)
  })
  ipcMain.handle(ipcChannels.surface.runAction, (_event, input: unknown) =>
    actions.runAction(actionSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.submitActionParameters, (_event, input: unknown) =>
    actions.submitParameters(parametersSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.handleResult, async (_event, input: unknown) => {
    const parsed = resultCommandSchema.parse(input)
    await actions.handleResult(parsed)
    await completion.handleResult(parsed)
  })
  ipcMain.handle(ipcChannels.surface.back, (_event, input: unknown) =>
    actions.back(dismissSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.surface.dismiss, (_event, input: unknown) =>
    overlay.dismiss(dismissSchema.parse(input).surfaceId, true),
  )
}
