import { toast } from 'sonner'

import type { NativeHelperState } from '@shared/contracts/native-helper'
import { i18n } from '@renderer/windows/main/i18n'

let unsubscribe: (() => void) | null = null
let previousFailure: string | null = null
let recovering = false
const statusToastId = 'native-helper-status'

function handleState(state: NativeHelperState): void {
  if (state.status === 'restarting' && recovering) {
    toast.loading(i18n.t('nativeHelper.restarting'), { id: statusToastId })
    previousFailure = null
    return
  }
  if (state.status === 'ready' && recovering) {
    recovering = false
    previousFailure = null
    toast.success(i18n.t('nativeHelper.restored'), { id: statusToastId })
    return
  }
  if (state.status !== 'failed' || !state.errorCode) {
    previousFailure = null
    return
  }
  if (previousFailure === state.errorCode) {
    return
  }

  recovering = true
  previousFailure = state.errorCode
  if (state.errorCode === 'hotkeyUnavailable') {
    toast.warning(i18n.t('nativeHelper.warnings.hotkeyUnavailable.title'), {
      id: statusToastId,
      description: i18n.t('nativeHelper.warnings.hotkeyUnavailable.description'),
    })
    return
  }

  toast.error(
    i18n.t(`nativeHelper.errors.${state.errorCode}`, {
      defaultValue: i18n.t('nativeHelper.errors.unknown'),
    }),
    { id: statusToastId },
  )
}

export async function initializeNativeHelperStatus(): Promise<void> {
  if (unsubscribe) {
    return
  }
  unsubscribe = renderer.nativeHelper.onStateChanged(handleState)
  handleState(await renderer.nativeHelper.getState())
}

export function disposeNativeHelperStatus(): void {
  unsubscribe?.()
  unsubscribe = null
  previousFailure = null
  recovering = false
}
