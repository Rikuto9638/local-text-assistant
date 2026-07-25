import { getRuntimePaths } from '@main/runtime-paths'
import { getSettingsService } from '@main/settings/instance'
import { FoundryService } from './service'

let foundryService: FoundryService | undefined

export function initializeFoundryService(): FoundryService {
  if (!foundryService) {
    const settings = getSettingsService().getSnapshot()
    foundryService = new FoundryService(getRuntimePaths().appData, settings.models.cacheDirectory)
  }

  return foundryService
}

export function getFoundryService(): FoundryService {
  if (!foundryService) {
    throw new Error('FoundryService has not been initialized.')
  }

  return foundryService
}
