import type {
  AppLanguage,
  AssistantFeature,
  ModelSelection,
  PersistedSettings,
} from '@shared/contracts/settings'
import type { SettingsRepository } from './repository'

function cloneSettings(settings: PersistedSettings): PersistedSettings {
  return {
    ...settings,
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
