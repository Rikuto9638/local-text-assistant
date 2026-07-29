import { constants } from 'node:fs'
import { access, cp, mkdir, readdir, rm, rmdir, stat } from 'node:fs/promises'
import path from 'node:path'

export type StagedModelCacheMove = {
  rollback: () => Promise<void>
}

type CacheEntry = {
  relativePath: string
  directory: boolean
}

type CreatedTargetEntries = {
  files: string[]
  directories: string[]
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function isNestedPath(parentPath: string, childPath: string): boolean {
  const relativePath = path.relative(parentPath, childPath)
  return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await stat(targetPath)
    return true
  } catch (error) {
    if (isFileNotFound(error)) {
      return false
    }
    throw error
  }
}

async function validateTargetDirectory(targetDirectory: string): Promise<string[]> {
  try {
    const targetStats = await stat(targetDirectory)
    if (!targetStats.isDirectory()) {
      throw new Error('The new model cache path must be a directory.')
    }
    await access(targetDirectory, constants.R_OK | constants.W_OK)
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
        throw new Error('The parent of the new model cache path must be a directory.')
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
      throw new Error('The new model cache directory cannot be created.')
    }
    missingDirectories.push(existingAncestor)
    existingAncestor = parentDirectory
  }
}

async function collectCacheEntries(
  directory: string,
  relativeDirectory = '',
): Promise<CacheEntry[]> {
  const entries: CacheEntry[] = []
  const directoryEntries = await readdir(path.join(directory, relativeDirectory), {
    withFileTypes: true,
  })

  for (const entry of directoryEntries) {
    const relativePath = path.join(relativeDirectory, entry.name)
    const isDirectory = entry.isDirectory()
    entries.push({ relativePath, directory: isDirectory })
    if (isDirectory) {
      entries.push(...(await collectCacheEntries(directory, relativePath)))
    }
  }

  return entries
}

async function validateMerge(targetDirectory: string, entries: CacheEntry[]): Promise<void> {
  for (const entry of entries) {
    const targetPath = path.join(targetDirectory, entry.relativePath)
    if (!(await pathExists(targetPath))) {
      continue
    }
    if (!entry.directory) {
      throw new Error(`The destination already contains: ${entry.relativePath}`)
    }
    if (!(await stat(targetPath)).isDirectory()) {
      throw new Error(`The destination path is not a directory: ${entry.relativePath}`)
    }
  }
}

async function copyCacheEntries(
  sourceDirectory: string,
  targetDirectory: string,
  entries: CacheEntry[],
  overwrite: boolean,
  created?: CreatedTargetEntries,
): Promise<void> {
  for (const entry of entries) {
    const sourcePath = path.join(sourceDirectory, entry.relativePath)
    const targetPath = path.join(targetDirectory, entry.relativePath)

    if (entry.directory) {
      if (!(await pathExists(targetPath))) {
        await mkdir(targetPath)
        created?.directories.push(targetPath)
      }
      continue
    }

    const targetExists = await pathExists(targetPath)
    await cp(sourcePath, targetPath, {
      recursive: true,
      force: overwrite,
      errorOnExist: !overwrite,
      preserveTimestamps: true,
    })
    if (!targetExists) {
      created?.files.push(targetPath)
    }
  }
}

async function removeCreatedTargetEntries(created: CreatedTargetEntries): Promise<void> {
  const errors: unknown[] = []
  for (const filePath of created.files) {
    try {
      await rm(filePath, { recursive: true, force: true })
    } catch (error) {
      errors.push(error)
    }
  }
  for (const directory of [...created.directories].reverse()) {
    try {
      await rmdir(directory)
    } catch (error) {
      if (!isFileNotFound(error)) {
        errors.push(error)
      }
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, 'The copied model cache could not be fully removed.')
  }
}

async function removeCreatedDirectories(missingDirectories: string[]): Promise<void> {
  const errors: unknown[] = []
  for (const directory of missingDirectories) {
    try {
      await rmdir(directory)
    } catch (error) {
      if (!isFileNotFound(error)) {
        errors.push(error)
      }
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, 'Created model cache directories could not be removed.')
  }
}

async function cleanupTarget(
  created: CreatedTargetEntries,
  missingDirectories: string[],
): Promise<void> {
  await removeCreatedTargetEntries(created)
  await removeCreatedDirectories(missingDirectories)
}

async function restoreSource(
  sourceDirectory: string,
  targetDirectory: string,
  entries: CacheEntry[],
): Promise<void> {
  await mkdir(sourceDirectory, { recursive: true })
  await copyCacheEntries(targetDirectory, sourceDirectory, entries, true)
}

export async function stageModelCacheMove(
  source: string,
  target: string,
): Promise<StagedModelCacheMove> {
  const sourceDirectory = path.resolve(source)
  const targetDirectory = path.resolve(target)
  if (path.relative(sourceDirectory, targetDirectory) === '') {
    return { rollback: async () => undefined }
  }
  if (
    isNestedPath(sourceDirectory, targetDirectory) ||
    isNestedPath(targetDirectory, sourceDirectory)
  ) {
    throw new Error(
      'The new model cache directory cannot contain or be inside the current directory.',
    )
  }

  let sourceStats
  try {
    sourceStats = await stat(sourceDirectory)
  } catch (error) {
    if (isFileNotFound(error)) {
      return { rollback: async () => undefined }
    }
    throw error
  }
  if (!sourceStats.isDirectory()) {
    throw new Error('The current model cache path must be a directory.')
  }
  await access(sourceDirectory, constants.R_OK | constants.W_OK)

  const missingDirectories = await validateTargetDirectory(targetDirectory)
  const entries = await collectCacheEntries(sourceDirectory)
  await validateMerge(targetDirectory, entries)
  await mkdir(targetDirectory, { recursive: true })

  const created: CreatedTargetEntries = { files: [], directories: [] }
  let copyCompleted = false
  try {
    await copyCacheEntries(sourceDirectory, targetDirectory, entries, false, created)
    copyCompleted = true
    await rm(sourceDirectory, { recursive: true, force: true })
  } catch (moveError) {
    const rollbackErrors: unknown[] = []
    if (copyCompleted) {
      try {
        await restoreSource(sourceDirectory, targetDirectory, entries)
      } catch (error) {
        rollbackErrors.push(error)
      }
    }
    try {
      await cleanupTarget(created, missingDirectories)
    } catch (error) {
      rollbackErrors.push(error)
    }
    if (rollbackErrors.length > 0) {
      throw new AggregateError(
        [moveError, ...rollbackErrors],
        'The model cache move failed and could not be fully rolled back.',
      )
    }
    throw moveError
  }

  return {
    rollback: async () => {
      const rollbackErrors: unknown[] = []
      try {
        await restoreSource(sourceDirectory, targetDirectory, entries)
      } catch (error) {
        rollbackErrors.push(error)
      }
      if (rollbackErrors.length === 0) {
        try {
          await cleanupTarget(created, missingDirectories)
        } catch (error) {
          rollbackErrors.push(error)
        }
      }
      if (rollbackErrors.length > 0) {
        throw new AggregateError(rollbackErrors, 'The model cache move could not be rolled back.')
      }
    },
  }
}
