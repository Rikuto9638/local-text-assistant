import { ipcMain, shell } from 'electron'
import { getFoundryService } from '@main/foundry/instance'
import { ipcChannels } from '@shared/ipc/channels'
import { z } from 'zod'
import { broadcastToRendererWindows } from './broadcast'

const modelTargetSchema = z.strictObject({
  modelId: z.string().trim().min(1),
  variantId: z.string().trim().min(1).nullable(),
})

export function registerModelsIpc(): void {
  const foundryService = getFoundryService()

  foundryService.subscribeCatalog((snapshot) => {
    broadcastToRendererWindows(ipcChannels.models.catalog.changed, snapshot)
  })
  foundryService.subscribeRuntime((snapshot) => {
    broadcastToRendererWindows(ipcChannels.models.runtime.changed, snapshot)
  })
  foundryService.subscribeDownload((snapshot) => {
    broadcastToRendererWindows(ipcChannels.models.downloadState.changed, snapshot)
  })

  ipcMain.handle(ipcChannels.models.executionProviders.prepare, () =>
    foundryService.prepareExecutionProviders(),
  )
  ipcMain.handle(ipcChannels.models.catalog.refresh, () => foundryService.refreshCatalog())
  ipcMain.handle(ipcChannels.models.catalog.getSnapshot, () => foundryService.getCatalogSnapshot())
  ipcMain.handle(ipcChannels.models.runtime.getSnapshot, () => foundryService.getRuntimeSnapshot())
  ipcMain.handle(ipcChannels.models.downloadState.getSnapshot, () =>
    foundryService.getDownloadSnapshot(),
  )
  ipcMain.handle(ipcChannels.models.download, (_event, input: unknown) =>
    foundryService.downloadModel(modelTargetSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.models.cancelDownload, () => foundryService.cancelDownload())
  ipcMain.handle(ipcChannels.models.load, (_event, input: unknown) =>
    foundryService.loadModel(modelTargetSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.models.unload, () => foundryService.unloadModel())
  ipcMain.handle(ipcChannels.models.removeCached, (_event, input: unknown) =>
    foundryService.removeCachedModel(modelTargetSchema.parse(input)),
  )
  ipcMain.handle(ipcChannels.models.openModelCacheDirectory, async () => {
    const directory = foundryService.getRuntimeSnapshot().modelCacheDirectory
    const error = await shell.openPath(directory)
    if (error) {
      throw new Error(error)
    }
  })
}
