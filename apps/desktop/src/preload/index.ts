import { contextBridge, ipcRenderer } from 'electron'

const api = {
  infer: (prompt: string): Promise<string> => ipcRenderer.invoke('assistant:infer', prompt),
  selectModelDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke('settings:select-model-directory'),
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('assistant', api)
  } catch (error) {
    console.error(error)
  }
} else {
  throw new Error('contextIsolation must be enabled')
}
