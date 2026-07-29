import { FoundryService } from './service'

export function createFoundry(
  appDataDirectory: string,
  modelCacheDirectory: string | null,
): FoundryService {
  return new FoundryService(appDataDirectory, modelCacheDirectory)
}
