import { ipcRenderer, type IpcRendererEvent } from 'electron'

export function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const wrappedListener = (_event: IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, wrappedListener)
  return () => ipcRenderer.removeListener(channel, wrappedListener)
}
