import { access, mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import path from 'node:path'
import { getRuntimePaths } from '@main/runtime-paths'
import type { PersistedSettings } from '@shared/contracts/settings'
import { createDefaultSettings } from './defaults'
import { migrateLegacySettings, migratePreviousSettings } from './migrations'
import {
  legacyPersistedSettingsSchema,
  persistedSettingsSchema,
  previousPersistedSettingsSchema,
} from './schema'

export interface SettingsRepository {
  load(): Promise<PersistedSettings>
  save(settings: PersistedSettings): Promise<void>
}

type RepositoryLogger = Pick<Console, 'error' | 'warn'>

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch (error) {
    if (isFileNotFound(error)) {
      return false
    }
    throw error
  }
}

export class FileSettingsRepository implements SettingsRepository {
  private readonly temporaryFilePath: string
  private readonly replacementBackupPath: string
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(
    private readonly settingsFilePath = path.join(getRuntimePaths().userData, 'settings.json'),
    private readonly logger: RepositoryLogger = console,
  ) {
    this.temporaryFilePath = `${settingsFilePath}.tmp`
    this.replacementBackupPath = `${settingsFilePath}.replace-backup`
  }

  async load(): Promise<PersistedSettings> {
    await this.writeQueue
    await mkdir(path.dirname(this.settingsFilePath), { recursive: true })
    await this.recoverInterruptedReplacement()
    await this.removeFileIfExists(this.temporaryFilePath)

    let source: string
    try {
      source = await readFile(this.settingsFilePath, 'utf8')
    } catch (error) {
      if (isFileNotFound(error)) {
        return createDefaultSettings()
      }
      throw error
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(source)
    } catch {
      const corruptPath = await this.moveCorruptSettings()
      this.logger.error(`Settings file contained invalid JSON and was moved to: ${corruptPath}`)
      return createDefaultSettings()
    }

    const currentResult = persistedSettingsSchema.safeParse(parsed)
    if (currentResult.success) {
      return currentResult.data
    }

    const previousResult = previousPersistedSettingsSchema.safeParse(parsed)
    if (previousResult.success) {
      const migrated = migratePreviousSettings(previousResult.data)
      await this.save(migrated)
      return migrated
    }

    const legacyResult = legacyPersistedSettingsSchema.safeParse(parsed)
    if (legacyResult.success) {
      const migrated = migrateLegacySettings(legacyResult.data)
      await this.save(migrated)
      return migrated
    }

    const corruptPath = await this.moveCorruptSettings()
    this.logger.error(
      `Settings file contained schema validation errors and was moved to: ${corruptPath}`,
    )
    return createDefaultSettings()
  }

  async save(settings: PersistedSettings): Promise<void> {
    const validatedSettings = persistedSettingsSchema.parse(settings)
    const operation = this.writeQueue.then(() => this.saveNow(validatedSettings))
    this.writeQueue = operation.catch(() => undefined)
    await operation
  }

  private async saveNow(settings: PersistedSettings): Promise<void> {
    await mkdir(path.dirname(this.settingsFilePath), { recursive: true })
    await this.recoverInterruptedReplacement()
    await this.removeFileIfExists(this.temporaryFilePath)

    try {
      const temporaryFile = await open(this.temporaryFilePath, 'wx')
      try {
        await temporaryFile.writeFile(`${JSON.stringify(settings, null, 2)}\n`, 'utf8')
        await temporaryFile.sync()
      } finally {
        await temporaryFile.close()
      }

      const writtenSource = await readFile(this.temporaryFilePath, 'utf8')
      persistedSettingsSchema.parse(JSON.parse(writtenSource))
      await this.replaceSettingsFile()
    } finally {
      await this.cleanupTemporaryFile()
    }
  }

  private async replaceSettingsFile(): Promise<void> {
    try {
      await rename(this.temporaryFilePath, this.settingsFilePath)
      return
    } catch (error) {
      if (!(await pathExists(this.settingsFilePath))) {
        throw error
      }
    }

    await this.removeFileIfExists(this.replacementBackupPath)
    await rename(this.settingsFilePath, this.replacementBackupPath)

    try {
      await rename(this.temporaryFilePath, this.settingsFilePath)
    } catch (replaceError) {
      try {
        await rename(this.replacementBackupPath, this.settingsFilePath)
      } catch (restoreError) {
        throw new AggregateError(
          [replaceError, restoreError],
          `Failed to replace settings and restore the previous file. The previous settings remain at: ${this.replacementBackupPath}`,
        )
      }
      throw replaceError
    }

    try {
      await this.removeFileIfExists(this.replacementBackupPath)
    } catch {
      this.logger.warn(
        `Settings were saved, but the replacement backup could not be removed: ${this.replacementBackupPath}`,
      )
    }
  }

  private async recoverInterruptedReplacement(): Promise<void> {
    if (!(await pathExists(this.replacementBackupPath))) {
      return
    }

    if (await pathExists(this.settingsFilePath)) {
      await this.removeFileIfExists(this.replacementBackupPath)
      return
    }

    await rename(this.replacementBackupPath, this.settingsFilePath)
    this.logger.warn('Recovered the previous settings file after an interrupted replacement.')
  }

  private async moveCorruptSettings(): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[-:.Z]/g, '')
    const directory = path.dirname(this.settingsFilePath)
    let corruptPath = path.join(directory, `settings.corrupt-${timestamp}.json`)
    let suffix = 1

    while (await pathExists(corruptPath)) {
      corruptPath = path.join(directory, `settings.corrupt-${timestamp}-${suffix}.json`)
      suffix += 1
    }

    await rename(this.settingsFilePath, corruptPath)
    return corruptPath
  }

  private async removeFileIfExists(filePath: string): Promise<void> {
    try {
      await unlink(filePath)
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw error
      }
    }
  }

  private async cleanupTemporaryFile(): Promise<void> {
    try {
      await this.removeFileIfExists(this.temporaryFilePath)
    } catch {
      this.logger.warn(`Could not remove the temporary settings file: ${this.temporaryFilePath}`)
    }
  }
}
