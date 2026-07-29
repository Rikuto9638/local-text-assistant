export type NativeHelperStatus = 'starting' | 'ready' | 'disabled' | 'failed'

export type NativeHelperState = {
  status: NativeHelperStatus
  errorCode: string | null
}
