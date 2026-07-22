import { getRuntimePaths } from '@main/runtime-paths'
import { FoundryService } from './service'

let foundryService: FoundryService | undefined

export function initializeFoundryService(): FoundryService {
  if (!foundryService) {
    foundryService = new FoundryService(getRuntimePaths().appData)
  }

  return foundryService
}

export function getFoundryService(): FoundryService {
  if (!foundryService) {
    throw new Error('FoundryService has not been initialized.')
  }

  return foundryService
}
