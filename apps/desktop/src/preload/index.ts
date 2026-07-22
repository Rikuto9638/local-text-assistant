import { contextBridge, ipcRenderer } from 'electron'
import type { LegacyAssistantApi, LocalTextAssistantApi } from '@shared/contracts/api'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
} from '@shared/contracts/models'
import type { PersistedSettings } from '@shared/contracts/settings'
import { ipcChannels } from '@shared/ipc/channels'
import { subscribe } from './subscribe'

const localTextAssistantApi: LocalTextAssistantApi = {
  app: {
    bootstrap: () => ipcRenderer.invoke(ipcChannels.app.bootstrap),
  },
  settings: {
    getSnapshot: () => ipcRenderer.invoke(ipcChannels.settings.getSnapshot),
    setLanguage: (language) => ipcRenderer.invoke(ipcChannels.settings.setLanguage, language),
    setAssistantEnabled: (enabled) =>
      ipcRenderer.invoke(ipcChannels.settings.setAssistantEnabled, enabled),
    setFeatureEnabled: (feature, enabled) =>
      ipcRenderer.invoke(ipcChannels.settings.setFeatureEnabled, { feature, enabled }),
    setModelSelection: (selection) =>
      ipcRenderer.invoke(ipcChannels.settings.setModelSelection, selection),
    setModelStorageDirectory: (directory) =>
      ipcRenderer.invoke(ipcChannels.settings.setModelStorageDirectory, directory),
    selectModelDirectory: () => ipcRenderer.invoke(ipcChannels.settings.selectModelDirectory),
    onChanged: (listener) =>
      subscribe<PersistedSettings>(ipcChannels.settings.changed, listener),
  },
  models: {
    refreshCatalog: () => ipcRenderer.invoke(ipcChannels.models.catalog.refresh),
    getCatalogSnapshot: () => ipcRenderer.invoke(ipcChannels.models.catalog.getSnapshot),
    getRuntimeSnapshot: () => ipcRenderer.invoke(ipcChannels.models.runtime.getSnapshot),
    getDownloadSnapshot: () => ipcRenderer.invoke(ipcChannels.models.downloadState.getSnapshot),
    downloadModel: (target) => ipcRenderer.invoke(ipcChannels.models.download, target),
    cancelDownload: () => ipcRenderer.invoke(ipcChannels.models.cancelDownload),
    loadModel: (target) => ipcRenderer.invoke(ipcChannels.models.load, target),
    unloadModel: () => ipcRenderer.invoke(ipcChannels.models.unload),
    removeCachedModel: (target) => ipcRenderer.invoke(ipcChannels.models.removeCached, target),
    openStorageDirectory: () => ipcRenderer.invoke(ipcChannels.models.openStorageDirectory),
    onCatalogChanged: (listener) =>
      subscribe<ModelCatalogSnapshot>(ipcChannels.models.catalog.changed, listener),
    onRuntimeChanged: (listener) =>
      subscribe<FoundryRuntimeSnapshot>(ipcChannels.models.runtime.changed, listener),
    onDownloadChanged: (listener) =>
      subscribe<ModelDownloadSnapshot>(ipcChannels.models.downloadState.changed, listener),
  },
}

const legacyAssistantApi: LegacyAssistantApi = {
  infer: (prompt) => ipcRenderer.invoke(ipcChannels.assistant.infer, prompt),
  selectModelDirectory: localTextAssistantApi.settings.selectModelDirectory,
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('localTextAssistant', localTextAssistantApi)
  contextBridge.exposeInMainWorld('assistant', legacyAssistantApi)
} else {
  throw new Error('contextIsolation must be enabled')
}
