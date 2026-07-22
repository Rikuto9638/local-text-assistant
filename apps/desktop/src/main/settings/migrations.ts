import type { PersistedSettings } from '@shared/contracts/settings'
import type { LegacyPersistedSettings, PreviousPersistedSettings } from './schema'

const LEGACY_DEFAULT_MODEL_ID = 'phi-4-mini'

export function migrateLegacySettings(settings: LegacyPersistedSettings): PersistedSettings {
  const legacyDefaultSelection =
    settings.models.selectedModelId === LEGACY_DEFAULT_MODEL_ID &&
    settings.models.selectedVariantId === null
  const selectedModelId = legacyDefaultSelection ? null : settings.models.selectedModelId
  const selectedVariantId = selectedModelId ? settings.models.selectedVariantId : null

  return {
    schemaVersion: 3,
    language: settings.language,
    assistant: {
      enabled: settings.assistant.enabled,
      features: { ...settings.assistant.features },
    },
    models: {
      selectedModelId,
      selectedVariantId,
      hasAppliedSelection: selectedModelId !== null,
    },
  }
}

export function migratePreviousSettings(settings: PreviousPersistedSettings): PersistedSettings {
  return {
    schemaVersion: 3,
    language: settings.language,
    assistant: {
      enabled: settings.assistant.enabled,
      features: { ...settings.assistant.features },
    },
    models: {
      selectedModelId: settings.models.selectedModelId,
      selectedVariantId: settings.models.selectedVariantId,
      hasAppliedSelection: settings.models.hasAppliedSelection,
    },
  }
}
