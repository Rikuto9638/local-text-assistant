import { ipcMain } from 'electron'

import { getNativeHelperService } from '@main/native-helper/instance'
import { ipcChannels } from '@shared/ipc/channels'
import { broadcastToRendererWindows } from './broadcast'

export function registerNativeHelperIpc(): void {
  const helper = getNativeHelperService()

  helper.onStateChanged((state) => {
    broadcastToRendererWindows(ipcChannels.nativeHelper.stateChanged, state)
  })

  ipcMain.handle(ipcChannels.nativeHelper.getState, () => helper.getState())
}
