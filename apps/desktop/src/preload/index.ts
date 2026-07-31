import { contextBridge, ipcRenderer } from 'electron'
import type { RendererApi } from '@shared/contracts/api'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
} from '@shared/contracts/models'
import type { PersistedSettings } from '@shared/contracts/settings'
import type { NativeHelperState } from '@shared/contracts/native-helper'
import type { SurfaceViewState } from '@shared/contracts/surface'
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
    updateSettings: (patch) => ipcRenderer.invoke(ipcChannels.settings.update, patch),
    getShortcut: (shortcutId) => ipcRenderer.invoke(ipcChannels.settings.getShortcut, shortcutId),
    setShortcut: (shortcutId, shortcut) =>
      ipcRenderer.invoke(ipcChannels.settings.setShortcut, { shortcutId, shortcut }),
    setShortcuts: (shortcuts) => ipcRenderer.invoke(ipcChannels.settings.setShortcuts, shortcuts),
    setModelSelection: (selection) =>
      ipcRenderer.invoke(ipcChannels.settings.setModelSelection, selection),
    setVariantInferenceParameters: (modelId, variantId, parameters) =>
      ipcRenderer.invoke(ipcChannels.settings.setVariantInferenceParameters, {
        modelId,
        variantId,
        parameters,
      }),
    setModelCacheDirectory: (directory, moveExistingCache) =>
      ipcRenderer.invoke(ipcChannels.settings.setModelCacheDirectory, {
        directory,
        moveExistingCache,
      }),
    onChanged: (listener) => subscribe<PersistedSettings>(ipcChannels.settings.changed, listener),
  },
  browserExtension: {
    getDefaultPort: () => ipcRenderer.invoke(ipcChannels.browserExtension.getDefaultPort),
    setPort: (port) => ipcRenderer.invoke(ipcChannels.browserExtension.setPort, port),
  },
  assistant: {
    setShortcutCaptureActive: (active) =>
      ipcRenderer.invoke(ipcChannels.assistant.setShortcutCaptureActive, active),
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
  nativeHelper: {
    getState: () => ipcRenderer.invoke(ipcChannels.nativeHelper.getState),
    onStateChanged: (listener) =>
      subscribe<NativeHelperState>(ipcChannels.nativeHelper.stateChanged, listener),
  },
  surface: {
    onStateChanged: (listener) =>
      subscribe<SurfaceViewState | null>(ipcChannels.surface.stateChanged, listener),
    rendered: (input) => ipcRenderer.invoke(ipcChannels.surface.rendered, input),
    setRegions: (input) => ipcRenderer.invoke(ipcChannels.surface.setRegions, input),
    runAction: (input) => ipcRenderer.invoke(ipcChannels.surface.runAction, input),
    submitActionParameters: (input) =>
      ipcRenderer.invoke(ipcChannels.surface.submitActionParameters, input),
    handleResult: (input) => ipcRenderer.invoke(ipcChannels.surface.handleResult, input),
    back: (input) => ipcRenderer.invoke(ipcChannels.surface.back, input),
    dismiss: (input) => ipcRenderer.invoke(ipcChannels.surface.dismiss, input),
  },
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('renderer', rendererApi)
} else {
  throw new Error('contextIsolation must be enabled')
}
