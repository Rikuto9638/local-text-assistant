import type { BrowserWindow } from 'electron'

import { getNativeHelperService } from '@main/native-helper/instance'
import { getSettingsService } from '@main/settings/instance'
import { SurfaceController } from './controller'

let controller: SurfaceController | undefined

export function initializeSurfaceController(window: BrowserWindow): SurfaceController {
  controller ??= new SurfaceController(window, getNativeHelperService(), getSettingsService())
  return controller
}

export function getSurfaceController(): SurfaceController {
  if (!controller) {
    throw new Error('SurfaceController has not been initialized.')
  }
  return controller
}
