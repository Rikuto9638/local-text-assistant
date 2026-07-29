import { constants } from 'node:fs'
import { access, mkdir, stat } from 'node:fs/promises'
import path from 'node:path'
import type {
  AppLanguage,
  AssistantFeature,
  ModelSelection,
  PersistedSettings,
  UserProfile,
} from '@shared/contracts/settings'
import type { SettingsRepository } from './repository'

function cloneSettings(settings: PersistedSettings): PersistedSettings {
  return {
    ...settings,
    profile: { ...settings.profile },
    assistant: {
      ...settings.assistant,
      features: { ...settings.assistant.features },
    },
    models: { ...settings.models },
  }
}

function assertBoolean(value: boolean, name: string): void {
  if (typeof value !== 'boolean') {
    throw new TypeError(`${name} must be a boolean.`)
  }
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function normalizeModelCacheDirectory(directory: string): string {
  if (typeof directory !== 'string' || !directory.trim()) {
    throw new TypeError('The model cache directory must be a non-empty string.')
  }

  const normalizedDirectory = path.normalize(directory.trim())
  if (!path.isAbsolute(normalizedDirectory)) {
    throw new TypeError('The model cache directory must be an absolute path.')
  }

  return normalizedDirectory
}

async function validateModelCacheDirectory(directory: string): Promise<string> {
  const normalizedDirectory = normalizeModelCacheDirectory(directory)
  let existingDirectory = normalizedDirectory

  while (true) {
    try {
      const directoryStats = await stat(existingDirectory)
      if (!directoryStats.isDirectory()) {
        throw new Error('The model cache path or its parent must be a directory.')
      }
      await access(existingDirectory, constants.R_OK | constants.W_OK)
      return normalizedDirectory
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw error
      }
    }

    const parentDirectory = path.dirname(existingDirectory)
    if (parentDirectory === existingDirectory) {
      throw new Error('The model cache directory cannot be created.')
    }
    existingDirectory = parentDirectory
  }
}

export class SettingsService {
  private committedSnapshot: PersistedSettings | undefined
  private initialization: Promise<void> | undefined
  private mutationQueue: Promise<void> = Promise.resolve()

  constructor(private readonly repository: SettingsRepository) {}

  async initialize(): Promise<PersistedSettings> {
    this.initialization ??= this.repository.load().then((settings) => {
      this.committedSnapshot = cloneSettings(settings)
    })
    await this.initialization
    return this.getSnapshot()
  }

  getSnapshot(): PersistedSettings {
    if (!this.committedSnapshot) {
      throw new Error('SettingsService has not been initialized.')
    }
    return cloneSettings(this.committedSnapshot)
  }

  async setLanguage(language: AppLanguage): Promise<PersistedSettings> {
    if (language !== 'en' && language !== 'ja') {
      throw new TypeError('language must be either en or ja.')
    }
    return this.commit((settings) => ({ ...settings, language }))
  }

  async setProfile(profile: UserProfile): Promise<PersistedSettings> {
    if (
      !profile ||
      typeof profile.personalContext !== 'string' ||
      typeof profile.responseGuidelines !== 'string'
    ) {
      throw new TypeError('Profile fields must be strings.')
    }

    return this.commit((settings) => ({
      ...settings,
      profile: {
        personalContext: profile.personalContext.trim(),
        responseGuidelines: profile.responseGuidelines.trim(),
      },
    }))
  }

  async setAssistantEnabled(enabled: boolean): Promise<PersistedSettings> {
    assertBoolean(enabled, 'enabled')
    return this.commit((settings) => ({
      ...settings,
      assistant: { ...settings.assistant, enabled },
    }))
  }

  async setFeatureEnabled(feature: AssistantFeature, enabled: boolean): Promise<PersistedSettings> {
    if (!['autocomplete', 'selectedText', 'clipboard', 'formFilling'].includes(feature)) {
      throw new TypeError('feature is not supported.')
    }
    assertBoolean(enabled, 'enabled')

    return this.commit((settings) => ({
      ...settings,
      assistant: {
        ...settings.assistant,
        features: { ...settings.assistant.features, [feature]: enabled },
      },
    }))
  }

  async setModelSelection(selection: ModelSelection): Promise<PersistedSettings> {
    if (
      !selection ||
      (selection.modelId !== null &&
        (typeof selection.modelId !== 'string' || !selection.modelId.trim())) ||
      (selection.variantId !== null &&
        (typeof selection.variantId !== 'string' || !selection.variantId.trim()))
    ) {
      throw new TypeError('modelId and variantId must be non-empty strings or null.')
    }
    if (selection.modelId === null && selection.variantId !== null) {
      throw new TypeError('variantId cannot be set without modelId.')
    }

    const modelId = selection.modelId?.trim() ?? null
    const variantId = modelId ? (selection.variantId?.trim() ?? null) : null

    return this.commit((settings) => ({
      ...settings,
      models: {
        ...settings.models,
        selectedModelId: modelId,
        selectedVariantId: variantId,
        hasAppliedSelection: modelId !== null,
      },
    }))
  }

  async validateModelCacheDirectory(directory: string): Promise<void> {
    await validateModelCacheDirectory(directory)
  }

  async setModelCacheDirectory(directory: string | null): Promise<PersistedSettings> {
    if (directory !== null && typeof directory !== 'string') {
      throw new TypeError('The model cache directory must be a string or null.')
    }

    return this.commit(async (settings) => {
      let cacheDirectory: string | null = null
      if (directory !== null) {
        cacheDirectory = await validateModelCacheDirectory(directory)
        await mkdir(cacheDirectory, { recursive: true })
        await access(cacheDirectory, constants.R_OK | constants.W_OK)
      }

      return {
        ...settings,
        models: {
          ...settings.models,
          cacheDirectory,
        },
      }
    })
  }

  private commit(
    createNextSettings: (
      settings: PersistedSettings,
    ) => PersistedSettings | Promise<PersistedSettings>,
  ): Promise<PersistedSettings> {
    const operation = this.mutationQueue.then(async () => {
      await this.initialize()
      const nextSettings = await createNextSettings(this.getSnapshot())
      await this.repository.save(nextSettings)
      this.committedSnapshot = cloneSettings(nextSettings)
      return this.getSnapshot()
    })

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    )
    return operation
  }
}
