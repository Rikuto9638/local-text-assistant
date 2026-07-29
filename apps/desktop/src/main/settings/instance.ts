import { FileSettingsRepository } from './repository'
import { SettingsService } from './service'

let settingsService: SettingsService | undefined
let initialization: Promise<SettingsService> | undefined

export function initializeSettingsService(): Promise<SettingsService> {
  initialization ??= (async () => {
    const service = new SettingsService(new FileSettingsRepository())
    await service.initialize()
    settingsService = service
    return service
  })()

  return initialization
}

export function getSettingsService(): SettingsService {
  if (!settingsService) {
    throw new Error('SettingsService has not been initialized.')
  }

  return settingsService
}
