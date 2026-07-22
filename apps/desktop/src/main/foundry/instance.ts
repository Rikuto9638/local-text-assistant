import { getSettingsService } from '@main/settings/instance'
import { FoundryService } from './service'

let foundryService: FoundryService | undefined

export function initializeFoundryService(): FoundryService {
  if (!foundryService) {
    const settings = getSettingsService().getSnapshot()
    foundryService = new FoundryService(settings.models.storageDirectory)
  }

  return foundryService
}

export function getFoundryService(): FoundryService {
  if (!foundryService) {
    throw new Error('FoundryService has not been initialized.')
  }

  return foundryService
}
