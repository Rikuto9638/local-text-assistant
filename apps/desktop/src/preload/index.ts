import { contextBridge, ipcRenderer } from 'electron'
import type { LegacyAssistantApi, LocalTextAssistantApi } from '@shared/contracts/api'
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
    selectModelDirectory: () => ipcRenderer.invoke(ipcChannels.settings.selectModelDirectory),
    onChanged: (listener) =>
      subscribe<PersistedSettings>(ipcChannels.settings.changed, listener),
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
