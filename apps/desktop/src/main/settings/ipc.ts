import { BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import type { PersistedSettings, SettingsPatch } from '@shared/contracts/settings'
import { inferenceParametersPatchSchema, keyboardShortcutSchema, shortcutIdSchema } from './schema'
import { ipcChannels } from '@shared/ipc/channels'
import { z } from 'zod'
import type { SettingsService } from './service'

const modelSelectionSchema = z.strictObject({
  modelId: z.string().min(1).nullable(),
  variantId: z.string().min(1).nullable(),
})
const variantInferenceParametersSettingSchema = z.strictObject({
  modelId: z.string().trim().min(1),
  variantId: z.string().trim().min(1),
  parameters: inferenceParametersPatchSchema,
})
const shortcutSettingSchema = z.strictObject({
  shortcutId: shortcutIdSchema,
  shortcut: keyboardShortcutSchema,
})
const shortcutSettingsPatchSchema = z
  .partialRecord(shortcutIdSchema, keyboardShortcutSchema)
  .refine((shortcuts) => Object.keys(shortcuts).length > 0, {
    message: 'At least one shortcut must be provided.',
  })
const appDataDirectorySchema = z.string().trim().min(1)
export type SettingsIpcDependencies = {
  settings: SettingsService
  appDataDirectory: string
  validateAppDataDirectory(directory: string): Promise<void>
  migrateAppDataDirectory(directory: string): Promise<boolean>
  restart(): Promise<void>
  broadcast(channel: string, payload: unknown): void
}

export function registerSettingsIpc({
  settings,
  appDataDirectory,
  validateAppDataDirectory,
  migrateAppDataDirectory,
  restart,
  broadcast,
}: SettingsIpcDependencies): void {
  const broadcastSettingsChanged = (snapshot: PersistedSettings): void => {
    broadcast(ipcChannels.settings.changed, snapshot)
  }

  ipcMain.handle(ipcChannels.app.bootstrap, () => ({
    settings: settings.getSnapshot(),
  }))

  ipcMain.handle(ipcChannels.app.restart, () => {
    setImmediate(() => {
      void restart().catch((error) => {
        console.error('Could not restart the application.', error)
      })
    })
  })

  ipcMain.handle(ipcChannels.app.selectAppDataDirectory, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      defaultPath: appDataDirectory,
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, options)
      : await dialog.showOpenDialog(options)

    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(ipcChannels.app.setAppDataDirectory, async (_event, input: unknown) => {
    const changed = await migrateAppDataDirectory(appDataDirectorySchema.parse(input))
    if (!changed) {
      return
    }
    setImmediate(() => {
      void restart().catch((error) => {
        console.error('Could not restart the application after moving application data.', error)
      })
    })
  })

  ipcMain.handle(ipcChannels.app.validateAppDataDirectory, (_event, input: unknown) =>
    validateAppDataDirectory(appDataDirectorySchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.settings.getSnapshot, () => settings.getSnapshot())

  ipcMain.handle(ipcChannels.settings.getShortcut, (_event, input: unknown) =>
    settings.getShortcut(shortcutIdSchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.settings.setShortcut, async (_event, input: unknown) => {
    const { shortcutId, shortcut } = shortcutSettingSchema.parse(input)
    const snapshot = await settings.setShortcut(shortcutId, shortcut)
    broadcastSettingsChanged(snapshot)
    return snapshot
  })

  ipcMain.handle(ipcChannels.settings.setShortcuts, async (_event, input: unknown) => {
    const snapshot = await settings.setShortcuts(shortcutSettingsPatchSchema.parse(input))
    broadcastSettingsChanged(snapshot)
    return snapshot
  })

  ipcMain.handle(ipcChannels.settings.update, async (_event, input: unknown) => {
    const snapshot = await settings.updateSettings(input as SettingsPatch)
    broadcastSettingsChanged(snapshot)
    return snapshot
  })

  ipcMain.handle(ipcChannels.settings.setModelSelection, async (_event, input: unknown) => {
    const selection = modelSelectionSchema.parse(input)
    const snapshot = await settings.setModelSelection(selection)
    broadcastSettingsChanged(snapshot)
    return snapshot
  })

  ipcMain.handle(
    ipcChannels.settings.setVariantInferenceParameters,
    async (_event, input: unknown) => {
      const { modelId, variantId, parameters } =
        variantInferenceParametersSettingSchema.parse(input)
      const snapshot = await settings.setVariantInferenceParameters(modelId, variantId, parameters)
      broadcastSettingsChanged(snapshot)
      return snapshot
    },
  )
}
