import { contextBridge, ipcRenderer } from 'electron'
import type { RendererApi } from '@shared/contracts/api'
import type {
  InferenceCancelledEvent,
  InferenceCompletedEvent,
  InferenceDeltaEvent,
  InferenceFailedEvent,
} from '@shared/contracts/inference'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
} from '@shared/contracts/models'
import type { PersistedSettings } from '@shared/contracts/settings'
import { ipcChannels } from '@shared/ipc/channels'
import { subscribe } from './subscribe'

const rendererApi: RendererApi = {
  app: {
    bootstrap: () => ipcRenderer.invoke(ipcChannels.app.bootstrap),
    restart: () => ipcRenderer.invoke(ipcChannels.app.restart),
    selectAppDataDirectory: () => ipcRenderer.invoke(ipcChannels.app.selectAppDataDirectory),
    selectModelCacheDirectory: () => ipcRenderer.invoke(ipcChannels.app.selectModelCacheDirectory),
    validateAppDataDirectory: (directory) =>
      ipcRenderer.invoke(ipcChannels.app.validateAppDataDirectory, directory),
    validateModelCacheDirectory: (directory) =>
      ipcRenderer.invoke(ipcChannels.app.validateModelCacheDirectory, directory),
    setAppDataDirectory: (directory) =>
      ipcRenderer.invoke(ipcChannels.app.setAppDataDirectory, directory),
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
    setModelCacheDirectory: (directory, moveExistingCache) =>
      ipcRenderer.invoke(ipcChannels.settings.setModelCacheDirectory, {
        directory,
        moveExistingCache,
      }),
    onChanged: (listener) => subscribe<PersistedSettings>(ipcChannels.settings.changed, listener),
  },
  models: {
    prepareExecutionProviders: () =>
      ipcRenderer.invoke(ipcChannels.models.executionProviders.prepare),
    refreshCatalog: () => ipcRenderer.invoke(ipcChannels.models.catalog.refresh),
    getCatalogSnapshot: () => ipcRenderer.invoke(ipcChannels.models.catalog.getSnapshot),
    getRuntimeSnapshot: () => ipcRenderer.invoke(ipcChannels.models.runtime.getSnapshot),
    getDownloadSnapshot: () => ipcRenderer.invoke(ipcChannels.models.downloadState.getSnapshot),
    downloadModel: (target) => ipcRenderer.invoke(ipcChannels.models.download, target),
    cancelDownload: () => ipcRenderer.invoke(ipcChannels.models.cancelDownload),
    loadModel: (target) => ipcRenderer.invoke(ipcChannels.models.load, target),
    unloadModel: () => ipcRenderer.invoke(ipcChannels.models.unload),
    removeCachedModel: (target) => ipcRenderer.invoke(ipcChannels.models.removeCached, target),
    openModelCacheDirectory: () => ipcRenderer.invoke(ipcChannels.models.openModelCacheDirectory),
    onCatalogChanged: (listener) =>
      subscribe<ModelCatalogSnapshot>(ipcChannels.models.catalog.changed, listener),
    onRuntimeChanged: (listener) =>
      subscribe<FoundryRuntimeSnapshot>(ipcChannels.models.runtime.changed, listener),
    onDownloadChanged: (listener) =>
      subscribe<ModelDownloadSnapshot>(ipcChannels.models.downloadState.changed, listener),
  },
  inference: {
    startAutocomplete: (request) =>
      ipcRenderer.invoke(ipcChannels.inference.startAutocomplete, request),
    startSelectedTextAction: (request) =>
      ipcRenderer.invoke(ipcChannels.inference.startSelectedTextAction, request),
    cancel: (requestId) => ipcRenderer.invoke(ipcChannels.inference.cancel, { requestId }),
    onDelta: (listener) => subscribe<InferenceDeltaEvent>(ipcChannels.inference.delta, listener),
    onCompleted: (listener) =>
      subscribe<InferenceCompletedEvent>(ipcChannels.inference.completed, listener),
    onFailed: (listener) => subscribe<InferenceFailedEvent>(ipcChannels.inference.failed, listener),
    onCancelled: (listener) =>
      subscribe<InferenceCancelledEvent>(ipcChannels.inference.cancelled, listener),
  },
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('renderer', rendererApi)
} else {
  throw new Error('contextIsolation must be enabled')
}
