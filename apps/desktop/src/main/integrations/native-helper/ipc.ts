import { ipcMain } from 'electron'

import { ipcChannels } from '@shared/ipc/channels'
import type { NativeHelperClient } from './client'

export function registerNativeHelperIpc(
  nativeHelper: NativeHelperClient,
  broadcast: (channel: string, payload: unknown) => void,
): void {
  nativeHelper.onStateChanged((state) => {
    broadcast(ipcChannels.nativeHelper.stateChanged, state)
  })

  ipcMain.handle(ipcChannels.nativeHelper.getState, () => nativeHelper.getState())
}
