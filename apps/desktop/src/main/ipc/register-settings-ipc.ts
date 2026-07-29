import { BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { stageModelCacheMove, type StagedModelCacheMove } from '@main/foundry/cache-migration'
import { getFoundryService } from '@main/foundry/instance'
import {
  getRuntimePaths,
  migrateRuntimeAppDataDirectory,
  validateRuntimeAppDataMigration,
} from '@main/runtime-paths'
import { getSettingsService } from '@main/settings/instance'
import { getAssistantActivationService } from '@main/assistant-activation/instance'
import { shutdownAndExit } from '@main/lifecycle'
import type { PersistedSettings, SettingsPatch } from '@shared/contracts/settings'
import {
  inferenceParametersPatchSchema,
  keyboardShortcutSchema,
  shortcutIdSchema,
} from '@main/settings/schema'
import { ipcChannels } from '@shared/ipc/channels'
import { z } from 'zod'
import { broadcastToRendererWindows } from './broadcast'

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
      void shutdownAndExit(true)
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
      void shutdownAndExit(true)
    })
  })

  ipcMain.handle(ipcChannels.app.validateAppDataDirectory, (_event, input: unknown) =>
    validateRuntimeAppDataMigration(appDataDirectorySchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.app.validateModelCacheDirectory, (_event, input: unknown) =>
    settingsService.validateModelCacheDirectory(modelCacheDirectorySchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.settings.getSnapshot, () => settingsService.getSnapshot())

  ipcMain.handle(ipcChannels.settings.getShortcut, (_event, input: unknown) =>
    settingsService.getShortcut(shortcutIdSchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.settings.setShortcut, async (_event, input: unknown) => {
    const { shortcutId, shortcut } = shortcutSettingSchema.parse(input)
    const settings = await settingsService.setShortcut(shortcutId, shortcut)
    broadcastSettingsChanged(settings)
    getAssistantActivationService().syncSettings(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.update, async (_event, input: unknown) => {
    const settings = await settingsService.updateSettings(input as SettingsPatch)
    broadcastSettingsChanged(settings)
    getAssistantActivationService().syncSettings(settings)
    return settings
  })

  ipcMain.handle(ipcChannels.settings.setModelSelection, async (_event, input: unknown) => {
    const selection = modelSelectionSchema.parse(input)
    const settings = await settingsService.setModelSelection(selection)
    broadcastSettingsChanged(settings)
    return settings
  })

  ipcMain.handle(
    ipcChannels.settings.setVariantInferenceParameters,
    async (_event, input: unknown) => {
      const { modelId, variantId, parameters } =
        variantInferenceParametersSettingSchema.parse(input)
      const settings = await settingsService.setVariantInferenceParameters(
        modelId,
        variantId,
        parameters,
      )
      broadcastSettingsChanged(settings)
      return settings
    },
  )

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
