export type NativeHelperStatus = 'starting' | 'restarting' | 'ready' | 'disabled' | 'failed'

export type NativeHelperState = {
  status: NativeHelperStatus
  errorCode: string | null
}
