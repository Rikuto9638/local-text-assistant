import path from 'node:path'

import { FileSettingsRepository } from './repository'
import { SettingsService } from './service'

export async function createSettings(userDataDirectory: string): Promise<SettingsService> {
  const settings = new SettingsService(
    new FileSettingsRepository(path.join(userDataDirectory, 'settings.json')),
  )
  await settings.initialize()
  return settings
}
