import { getNativeHelperService } from '@main/native-helper/instance'
import { getSettingsService } from '@main/settings/instance'
import { GlobalShortcutService } from '@main/shortcuts/service'
import { getSurfaceController } from '@main/surface/instance'
import { AssistantActivationService } from './service'

let service: AssistantActivationService | undefined

export function initializeAssistantActivationService(): AssistantActivationService {
  service ??= new AssistantActivationService(
    getNativeHelperService(),
    getSettingsService(),
    new GlobalShortcutService(),
    getSurfaceController(),
  )
  return service
}

export function getAssistantActivationService(): AssistantActivationService {
  if (!service) {
    throw new Error('AssistantActivationService has not been initialized.')
  }
  return service
}
