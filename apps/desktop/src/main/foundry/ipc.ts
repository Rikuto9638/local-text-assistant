import { BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import type { PersistedSettings } from '@shared/contracts/settings'
import { ipcChannels } from '@shared/ipc/channels'
import { z } from 'zod'
import { stageModelCacheMove, type StagedModelCacheMove } from './cache-migration'
import type { FoundryService } from './service'

const modelTargetSchema = z.strictObject({
  modelId: z.string().trim().min(1),
  variantId: z.string().trim().min(1).nullable(),
})
const modelCacheDirectorySchema = z.string().trim().min(1)
const modelCacheDirectorySettingSchema = z.strictObject({
  directory: modelCacheDirectorySchema.nullable(),
  moveExistingCache: z.boolean(),
})

type ModelCacheSettings = {
  validateModelCacheDirectory(directory: string): Promise<void>
  setModelCacheDirectory(directory: string | null): Promise<PersistedSettings>
}

export function registerFoundryIpc(
  foundry: FoundryService,
  settings: ModelCacheSettings,
  broadcast: (channel: string, payload: unknown) => void,
): void {
  const broadcastSettingsChanged = (snapshot: PersistedSettings): void => {
    broadcast(ipcChannels.settings.changed, snapshot)
  }

  foundry.subscribeCatalog((snapshot) => {
    broadcast(ipcChannels.models.catalog.changed, snapshot)
  })
  foundry.subscribeRuntime((snapshot) => {
    broadcast(ipcChannels.models.runtime.changed, snapshot)
  })
  foundry.subscribeDownload((snapshot) => {
    broadcast(ipcChannels.models.downloadState.changed, snapshot)
  })

  ipcMain.handle(ipcChannels.models.executionProviders.prepare, () =>
    foundry.prepareExecutionProviders(),
  )
  ipcMain.handle(ipcChannels.models.catalog.refresh, () => foundry.refreshCatalog())
  ipcMain.handle(ipcChannels.models.catalog.getSnapshot, () => foundry.getCatalogSnapshot())
  ipcMain.handle(ipcChannels.models.runtime.getSnapshot, () => foundry.getRuntimeSnapshot())
  ipcMain.handle(ipcChannels.models.downloadState.getSnapshot, () => foundry.getDownloadSnapshot())
  ipcMain.handle(ipcChannels.models.download, (_event, input: unknown) =>
    foundry.downloadModel(modelTargetSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.models.cancelDownload, () => foundry.cancelDownload())
  ipcMain.handle(ipcChannels.models.load, (_event, input: unknown) =>
    foundry.loadModel(modelTargetSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.models.unload, () => foundry.unloadModel())
  ipcMain.handle(ipcChannels.models.removeCached, (_event, input: unknown) =>
    foundry.removeCachedModel(modelTargetSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.models.openModelCacheDirectory, async () => {
    const directory = foundry.getRuntimeSnapshot().modelCacheDirectory
    const error = await shell.openPath(directory)
    if (error) {
      throw new Error(error)
    }
  })

  ipcMain.handle(ipcChannels.app.selectModelCacheDirectory, async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      defaultPath: foundry.getRuntimeSnapshot().modelCacheDirectory,
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, options)
      : await dialog.showOpenDialog(options)

    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(ipcChannels.app.validateModelCacheDirectory, (_event, input: unknown) =>
    settings.validateModelCacheDirectory(modelCacheDirectorySchema.parse(input)),
  )

  ipcMain.handle(ipcChannels.settings.setModelCacheDirectory, async (_event, input: unknown) => {
    const { directory, moveExistingCache } = modelCacheDirectorySettingSchema.parse(input)
    const runtimeSnapshot = foundry.getRuntimeSnapshot()
    const targetDirectory = directory ?? runtimeSnapshot.defaultModelCacheDirectory
    let stagedMove: StagedModelCacheMove | undefined

    if (moveExistingCache) {
      const downloadStatus = foundry.getDownloadSnapshot().status
      if (downloadStatus === 'preparing' || downloadStatus === 'downloading') {
        throw new Error('The model cache cannot be moved while a model is downloading.')
      }
      if (runtimeSnapshot.operation !== 'none') {
        throw new Error('The model cache cannot be moved during another model operation.')
      }
      if (runtimeSnapshot.loadedModelId) {
        await foundry.unloadModel()
      }
      stagedMove = await stageModelCacheMove(runtimeSnapshot.modelCacheDirectory, targetDirectory)
    }

    let snapshot: PersistedSettings
    try {
      snapshot = await settings.setModelCacheDirectory(directory)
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

    broadcastSettingsChanged(snapshot)
    return snapshot
  })
}
