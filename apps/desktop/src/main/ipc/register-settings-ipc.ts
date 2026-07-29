import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { stageModelCacheMove, type StagedModelCacheMove } from '@main/foundry/cache-migration'
import { getFoundryService } from '@main/foundry/instance'
import {
  getRuntimePaths,
  migrateRuntimeAppDataDirectory,
  validateRuntimeAppDataMigration,
} from '@main/runtime-paths'
import { getSettingsService } from '@main/settings/instance'
import type { PersistedSettings } from '@shared/contracts/settings'
import { ipcChannels } from '@shared/ipc/channels'
import { z } from 'zod'
import { broadcastToRendererWindows } from './broadcast'

const languageSchema = z.enum(['en', 'ja'])
const profileSchema = z.strictObject({
  personalContext: z.string(),
  responseGuidelines: z.string(),
})
const enabledSchema = z.boolean()
const featureEnabledSchema = z.strictObject({
  feature: z.enum(['autocomplete', 'selectedText', 'clipboard', 'formFilling']),
  enabled: z.boolean(),
})
const modelSelectionSchema = z.strictObject({
  modelId: z.string().min(1).nullable(),
  variantId: z.string().min(1).nullable(),
})
const appDataDirectorySchema = z.string().trim().min(1)
const modelCacheDirectorySchema = z.string().trim().min(1)
const modelCacheDirectorySettingSchema = z.strictObject({
  directory: modelCacheDirectorySchema.nullable(),
  moveExistingCache: z.boolean(),
})

function broadcastSettingsChanged(settings: PersistedSettings): void {
  broadcastToRendererWindows(ipcChannels.settings.changed, settings)
}

export function registerSettingsIpc(): void {
  const settingsService = getSettingsService()

  ipcMain.handle(ipcChannels.app.bootstrap, () => ({
    settings: settingsService.getSnapshot(),
  }))

  ipcMain.handle(ipcChannels.app.restart, () => {
    setImmediate(() => {
      app.relaunch()
      app.exit(0)
    })
  })

  ipcMain.handle(ipcChannels.app.selectAppDataDirectory, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      defaultPath: getRuntimePaths().appData,
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, options)
      : await dialog.showOpenDialog(options)

    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(ipcChannels.app.selectModelCacheDirectory, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      defaultPath: getFoundryService().getRuntimeSnapshot().modelCacheDirectory,
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, options)
      : await dialog.showOpenDialog(options)

    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(ipcChannels.app.setAppDataDirectory, async (_event, input: unknown) => {
    const changed = await migrateRuntimeAppDataDirectory(appDataDirectorySchema.parse(input))
    if (!changed) {
      return
    }
    setImmediate(() => {
      app.relaunch()
      app.exit(0)
    })
  })

  ipcMain.handle(ipcChannels.app.validateAppDataDirectory, (_event, input: unknown) =>
    validateRuntimeAppDataMigration(appDataDirectorySchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.app.validateModelCacheDirectory, (_event, input: unknown) =>
    settingsService.validateModelCacheDirectory(modelCacheDirectorySchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.settings.getSnapshot, () => settingsService.getSnapshot())

  ipcMain.handle(ipcChannels.settings.setLanguage, async (_event, input: unknown) => {
    const settings = await settingsService.setLanguage(languageSchema.parse(input))
    broadcastSettingsChanged(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.setProfile, async (_event, input: unknown) => {
    const settings = await settingsService.setProfile(profileSchema.parse(input))
    broadcastSettingsChanged(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.setAssistantEnabled, async (_event, input: unknown) => {
    const settings = await settingsService.setAssistantEnabled(enabledSchema.parse(input))
    broadcastSettingsChanged(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.setFeatureEnabled, async (_event, input: unknown) => {
    const { feature, enabled } = featureEnabledSchema.parse(input)
    const settings = await settingsService.setFeatureEnabled(feature, enabled)
    broadcastSettingsChanged(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.setModelSelection, async (_event, input: unknown) => {
    const selection = modelSelectionSchema.parse(input)
    const settings = await settingsService.setModelSelection(selection)
    broadcastSettingsChanged(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.setModelCacheDirectory, async (_event, input: unknown) => {
    const { directory, moveExistingCache } = modelCacheDirectorySettingSchema.parse(input)
    const foundryService = getFoundryService()
    const runtimeSnapshot = foundryService.getRuntimeSnapshot()
    const targetDirectory = directory ?? runtimeSnapshot.defaultModelCacheDirectory
    let stagedMove: StagedModelCacheMove | undefined

    if (moveExistingCache) {
      const downloadStatus = foundryService.getDownloadSnapshot().status
      if (downloadStatus === 'preparing' || downloadStatus === 'downloading') {
        throw new Error('The model cache cannot be moved while a model is downloading.')
      }
      if (runtimeSnapshot.operation !== 'none') {
        throw new Error('The model cache cannot be moved during another model operation.')
      }
      if (runtimeSnapshot.loadedModelId) {
        await foundryService.unloadModel()
      }
      stagedMove = await stageModelCacheMove(runtimeSnapshot.modelCacheDirectory, targetDirectory)
    }

    let settings: PersistedSettings
    try {
      settings = await settingsService.setModelCacheDirectory(directory)
    } catch (saveError) {
      if (stagedMove) {
        try {
          await stagedMove.rollback()
        } catch (rollbackError) {
          throw new AggregateError(
            [saveError, rollbackError],
            'The model cache setting could not be saved and the file move could not be rolled back.',
          )
        }
      }
      throw saveError
    }

    broadcastSettingsChanged(settings)
    return settings
  })
}
