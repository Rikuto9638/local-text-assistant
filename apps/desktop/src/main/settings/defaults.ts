import type { PersistedSettings } from '@shared/contracts/settings'

export function createDefaultSettings(): PersistedSettings {
  return {
    schemaVersion: 3,
    language: 'en',
    assistant: {
      enabled: true,
      features: {
        autocomplete: true,
        selectedText: true,
        clipboard: true,
        formFilling: true,
      },
    },
    models: {
      selectedModelId: null,
      selectedVariantId: null,
      hasAppliedSelection: false,
    },
  }
}
