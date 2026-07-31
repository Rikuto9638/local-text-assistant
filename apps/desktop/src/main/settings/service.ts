import { constants } from 'node:fs'
import { access, mkdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { merge } from 'ts-deepmerge'
import {
  defaultInferenceParameters,
  type InferenceParameters,
  type KeyboardShortcut,
  type ModelSelection,
  type PersistedSettings,
  type ShortcutId,
  type ShortcutSettingsPatch,
  type SettingsPatch,
} from '@shared/contracts/settings'
import { keyboardShortcutIdentity, normalizeKeyboardShortcut } from '@shared/keyboard-shortcuts'
import { browserProviderPortSchema } from '@local-text-assistant/protocols/providers/browser'
import type { SettingsRepository } from './repository'
import {
  inferenceParametersPatchSchema,
  inferenceParametersSchema,
  actionKeyboardShortcutSchema,
  activationKeyboardShortcutSchema,
  persistedSettingsSchema,
  shortcutIdSchema,
} from './schema'

function cloneSettings(settings: PersistedSettings): PersistedSettings {
  return {
    ...settings,
    ui: { ...settings.ui },
    browserExtension: { ...settings.browserExtension },
    profile: { ...settings.profile },
    assistant: {
      ...settings.assistant,
      features: { ...settings.assistant.features },
      autocomplete: { ...settings.assistant.autocomplete },
      writing: { ...settings.assistant.writing },
      contextCapture: { ...settings.assistant.contextCapture },
    },
    shortcuts: Object.fromEntries(
      Object.entries(settings.shortcuts).map(([id, shortcut]) => [
        id,
        {
          ...shortcut,
          modifiers: [...shortcut.modifiers],
        },
      ]),
    ) as PersistedSettings['shortcuts'],
    models: {
      ...settings.models,
      inferenceParameters: Object.fromEntries(
        Object.entries(settings.models.inferenceParameters).map(([modelId, variants]) => [
          modelId,
          Object.fromEntries(
            Object.entries(variants).map(([variantId, parameters]) => [
              variantId,
              { ...parameters },
            ]),
          ),
        ]),
      ),
    },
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
  private readonly committedListeners = new Set<(settings: PersistedSettings) => void>()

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

  onCommitted(listener: (settings: PersistedSettings) => void): () => void {
    this.committedListeners.add(listener)
    return () => this.committedListeners.delete(listener)
  }

  async updateSettings(patch: SettingsPatch): Promise<PersistedSettings> {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new TypeError('Settings patch must be an object.')
    }
    if (Object.hasOwn(patch, 'models')) {
      throw new TypeError('Model settings must be updated through their dedicated operations.')
    }
    if (Object.hasOwn(patch, 'shortcuts')) {
      throw new TypeError('Shortcut settings must be updated through their dedicated operations.')
    }
    if (Object.hasOwn(patch, 'browserExtension')) {
      throw new TypeError(
        'Browser extension settings must be updated through their dedicated operations.',
      )
    }

    return this.commit((settings) =>
      persistedSettingsSchema.parse(
        merge.withOptions(
          {
            allowUndefinedOverrides: false,
            mergeArrays: false,
          },
          settings,
          patch,
        ),
      ),
    )
  }

  setBrowserExtensionPort(port: number | null): Promise<PersistedSettings> {
    const validatedPort = port === null ? null : browserProviderPortSchema.parse(port)
    return this.commit((settings) => ({
      ...settings,
      browserExtension: {
        port: validatedPort,
      },
    }))
  }

  getShortcut(shortcutId: ShortcutId): KeyboardShortcut {
    const id = shortcutIdSchema.parse(shortcutId)
    const shortcut = this.getSnapshot().shortcuts[id]
    return {
      ...shortcut,
      modifiers: [...shortcut.modifiers],
    }
  }

  setShortcut(shortcutId: ShortcutId, shortcut: KeyboardShortcut): Promise<PersistedSettings> {
    const id = shortcutIdSchema.parse(shortcutId)
    return this.setShortcuts({ [id]: shortcut })
  }

  setShortcuts(shortcuts: ShortcutSettingsPatch): Promise<PersistedSettings> {
    if (!shortcuts || typeof shortcuts !== 'object' || Array.isArray(shortcuts)) {
      throw new TypeError('Shortcut settings must be an object.')
    }
    const entries = Object.entries(shortcuts)
    if (entries.length === 0) {
      throw new TypeError('At least one shortcut must be provided.')
    }
    const validatedShortcuts = Object.fromEntries(
      entries.map(([shortcutId, shortcut]) => {
        const id = shortcutIdSchema.parse(shortcutId)
        const validatedShortcut =
          id === 'assistant.activate'
            ? activationKeyboardShortcutSchema.parse(shortcut)
            : actionKeyboardShortcutSchema.parse(shortcut)
        return [id, normalizeKeyboardShortcut(validatedShortcut)]
      }),
    ) as ShortcutSettingsPatch

    return this.commit((settings) => {
      const nextShortcuts = {
        ...settings.shortcuts,
        ...validatedShortcuts,
      }
      const shortcutByIdentity = new Map<string, string>()
      for (const [shortcutId, candidate] of Object.entries(nextShortcuts)) {
        const identity = keyboardShortcutIdentity(candidate)
        const conflictingId = shortcutByIdentity.get(identity)
        if (conflictingId) {
          throw new RangeError(`Shortcut ${shortcutId} conflicts with ${conflictingId}.`)
        }
        shortcutByIdentity.set(identity, shortcutId)
      }

      return {
        ...settings,
        shortcuts: nextShortcuts,
      }
    })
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

  async setVariantInferenceParameters(
    modelId: string,
    variantId: string,
    parameters: Partial<InferenceParameters>,
  ): Promise<PersistedSettings> {
    if (typeof modelId !== 'string' || !modelId.trim()) {
      throw new TypeError('modelId must be a non-empty string.')
    }
    if (typeof variantId !== 'string' || !variantId.trim()) {
      throw new TypeError('variantId must be a non-empty string.')
    }

    const normalizedModelId = modelId.trim()
    const normalizedVariantId = variantId.trim()
    const validatedPatch = inferenceParametersPatchSchema.parse(parameters)

    return this.commit((settings) => {
      const modelParameters = settings.models.inferenceParameters[normalizedModelId] ?? {}
      const currentParameters = modelParameters[normalizedVariantId] ?? defaultInferenceParameters
      const nextParameters = inferenceParametersSchema.parse({
        ...currentParameters,
        ...validatedPatch,
      })

      return {
        ...settings,
        models: {
          ...settings.models,
          inferenceParameters: {
            ...settings.models.inferenceParameters,
            [normalizedModelId]: {
              ...modelParameters,
              [normalizedVariantId]: nextParameters,
            },
          },
        },
      }
    })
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
      const snapshot = this.getSnapshot()
      for (const listener of this.committedListeners) {
        try {
          listener(cloneSettings(snapshot))
        } catch (error) {
          console.error('A settings commit listener failed.', error)
        }
      }
      return snapshot
    })

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    )
    return operation
  }
}
