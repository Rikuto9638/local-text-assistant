import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

type FoundryCliConfig = {
  serviceSettings?: {
    cacheDirectoryPath?: unknown
  }
}

export function resolveFoundryModelCacheDirectory(
  homeDirectory: string,
  config: FoundryCliConfig | null,
): string {
  const defaultDirectory = path.join(homeDirectory, '.foundry', 'cache', 'models')
  const configuredDirectory = config?.serviceSettings?.cacheDirectoryPath

  return typeof configuredDirectory === 'string' && path.isAbsolute(configuredDirectory)
    ? path.normalize(configuredDirectory)
    : defaultDirectory
}

export function getFoundryModelCacheDirectory(): string {
  const homeDirectory = os.homedir()
  const configPath = path.join(homeDirectory, '.foundry', 'foundry.config.json')
  const config = existsSync(configPath)
    ? (JSON.parse(readFileSync(configPath, 'utf8')) as FoundryCliConfig)
    : null

  return resolveFoundryModelCacheDirectory(homeDirectory, config)
}
