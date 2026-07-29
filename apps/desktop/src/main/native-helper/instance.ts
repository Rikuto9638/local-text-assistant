import { NativeHelperService } from './service'

let service: NativeHelperService | undefined

export function initializeNativeHelperService(): NativeHelperService {
  service ??= new NativeHelperService()
  return service
}

export function getNativeHelperService(): NativeHelperService {
  if (!service) {
    throw new Error('NativeHelperService has not been initialized.')
  }
  return service
}
