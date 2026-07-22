import {
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { access, cp, readdir, rm, rmdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'

export type RuntimePaths = Readonly<{
  userData: string
  appData: string
}>

let runtimePaths: RuntimePaths | undefined
const RUNTIME_PATHS_CONFIG_FILE = 'runtime-paths.json'

function isFile(filePath: string): boolean {
  return existsSync(filePath) && statSync(filePath).isFile()
}

function findWorkspaceRoot(startPath: string): string {
  let currentPath = path.resolve(startPath)

  if (!statSync(currentPath).isDirectory()) {
    currentPath = path.dirname(currentPath)
  }

  while (true) {
    if (
      isFile(path.join(currentPath, 'pnpm-workspace.yaml')) &&
      isFile(path.join(currentPath, 'package.json'))
    ) {
      return currentPath
    }

    const parentPath = path.dirname(currentPath)
    if (parentPath === currentPath) {
      throw new Error(`Could not find the pnpm workspace root from application path: ${startPath}`)
    }

    currentPath = parentPath
  }
}

function createRuntimePaths(appData: string, userData: string): RuntimePaths {
  return Object.freeze({
    userData,
    appData,
  })
}

function ensureRuntimeDirectories(paths: RuntimePaths): void {
  for (const directory of [paths.userData, paths.appData]) {
    mkdirSync(directory, { recursive: true })
  }
}

function resolveConfiguredAppData(userData: string, defaultAppData: string): string {
  const configPath = path.join(userData, RUNTIME_PATHS_CONFIG_FILE)
  if (!existsSync(configPath)) {
    return defaultAppData
  }

  const config: unknown = JSON.parse(readFileSync(configPath, 'utf8'))
  if (
    typeof config !== 'object' ||
    config === null ||
    !('appData' in config) ||
    typeof config.appData !== 'string' ||
    !path.isAbsolute(config.appData)
  ) {
    throw new Error(`Invalid application data configuration: ${configPath}`)
  }

  return path.normalize(config.appData)
}

function writeRuntimePathsConfig(userData: string, appData: string): void {
  const configPath = path.join(userData, RUNTIME_PATHS_CONFIG_FILE)
  const temporaryPath = `${configPath}.tmp`
  try {
    writeFileSync(temporaryPath, `${JSON.stringify({ appData }, null, 2)}\n`, 'utf8')
    renameSync(temporaryPath, configPath)
  } finally {
    rmSync(temporaryPath, { force: true })
  }
}

export function initializeRuntimePaths(): RuntimePaths {
  if (runtimePaths) {
    return runtimePaths
  }

  let userData: string
  let defaultAppData: string
  if (app.isPackaged) {
    userData = app.getPath('userData')
    defaultAppData = userData
  } else {
    const workspaceRoot = findWorkspaceRoot(app.getAppPath())
    const runtimeDirectory = path.join(workspaceRoot, 'runtime')
    userData = path.join(runtimeDirectory, 'user-data')
    defaultAppData = path.join(runtimeDirectory, 'app-data')
    app.setPath('userData', userData)
    app.setPath('sessionData', userData)
  }

  runtimePaths = createRuntimePaths(resolveConfiguredAppData(userData, defaultAppData), userData)

  ensureRuntimeDirectories(runtimePaths)
  app.setPath('appData', runtimePaths.appData)

  return runtimePaths
}

function isNestedPath(parentPath: string, childPath: string): boolean {
  const relativePath = path.relative(parentPath, childPath)
  return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function resolveMigrationDirectories(directory: string): {
  sourceDirectory: string
  targetDirectory: string
} {
  const normalizedDirectory = path.normalize(directory.trim())
  if (!normalizedDirectory || !path.isAbsolute(normalizedDirectory)) {
    throw new Error('The application data directory must be an absolute path.')
  }

  const paths = getRuntimePaths()
  const sourceDirectory = path.resolve(paths.appData)
  const targetDirectory = path.resolve(normalizedDirectory)

  return { sourceDirectory, targetDirectory }
}

function validateMigrationNesting(sourceDirectory: string, targetDirectory: string): void {
  if (
    isNestedPath(sourceDirectory, targetDirectory) ||
    isNestedPath(targetDirectory, sourceDirectory)
  ) {
    throw new Error(
      'The new application data directory cannot contain or be inside the current directory.',
    )
  }
}

async function validateMigrationDirectories(
  sourceDirectory: string,
  targetDirectory: string,
): Promise<string[]> {
  await access(sourceDirectory, constants.R_OK)
  try {
    const targetStats = await stat(targetDirectory)
    if (!targetStats.isDirectory()) {
      throw new Error('The new application data path must be a directory.')
    }
    await access(targetDirectory, constants.R_OK | constants.W_OK)
    if ((await readdir(targetDirectory)).length > 0) {
      throw new Error('The new application data directory must be empty.')
    }
    return []
  } catch (error) {
    if (!isFileNotFound(error)) {
      throw error
    }
  }

  const missingDirectories = [targetDirectory]
  let existingAncestor = path.dirname(targetDirectory)
  while (true) {
    try {
      const ancestorStats = await stat(existingAncestor)
      if (!ancestorStats.isDirectory()) {
        throw new Error('The parent of the new application data path must be a directory.')
      }
      await access(existingAncestor, constants.R_OK | constants.W_OK)
      return missingDirectories
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw error
      }
    }

    const parentDirectory = path.dirname(existingAncestor)
    if (parentDirectory === existingAncestor) {
      throw new Error('The new application data directory cannot be created.')
    }
    missingDirectories.push(existingAncestor)
    existingAncestor = parentDirectory
  }
}

export async function validateRuntimeAppDataMigration(directory: string): Promise<void> {
  const { sourceDirectory, targetDirectory } = resolveMigrationDirectories(directory)
  if (sourceDirectory !== targetDirectory) {
    await validateMigrationDirectories(sourceDirectory, targetDirectory)
    validateMigrationNesting(sourceDirectory, targetDirectory)
  }
}

export async function migrateRuntimeAppDataDirectory(directory: string): Promise<boolean> {
  const { sourceDirectory, targetDirectory } = resolveMigrationDirectories(directory)
  if (sourceDirectory === targetDirectory) {
    return false
  }

  const missingDirectories = await validateMigrationDirectories(sourceDirectory, targetDirectory)
  validateMigrationNesting(sourceDirectory, targetDirectory)
  const sourceEntries = await readdir(sourceDirectory)

  try {
    await cp(sourceDirectory, targetDirectory, {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
    })
    writeRuntimePathsConfig(getRuntimePaths().userData, targetDirectory)
  } catch (migrationError) {
    const cleanupResults = await Promise.allSettled(
      sourceEntries.map((entry) =>
        rm(path.join(targetDirectory, entry), { recursive: true, force: true }),
      ),
    )
    const cleanupErrors = cleanupResults.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : [],
    )
    for (const directoryToRemove of missingDirectories) {
      try {
        await rmdir(directoryToRemove)
      } catch (error) {
        if (!isFileNotFound(error)) {
          cleanupErrors.push(error)
        }
      }
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        [migrationError, ...cleanupErrors],
        'Application data migration failed and the copied data could not be fully removed.',
      )
    }
    throw migrationError
  }
  return true
}

export function getRuntimePaths(): RuntimePaths {
  if (!runtimePaths) {
    throw new Error('Runtime paths have not been initialized.')
  }

  return runtimePaths
}
