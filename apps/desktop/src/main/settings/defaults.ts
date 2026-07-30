import type { PersistedSettings } from '@shared/contracts/settings'

export function createDefaultSettings(): PersistedSettings {
  return {
    language: 'en',
    ui: {
      sidebarOpen: true,
    },
    profile: {
      personalContext: '',
      responseGuidelines: '',
    },
    assistant: {
      enabled: true,
      features: {
        readingAssistance: true,
        writingAssistance: true,
        autocomplete: true,
        clipboard: true,
        formFilling: true,
      },
    },
    shortcuts: {
      'assistant.activate': {
        modifiers: ['Control', 'Shift'],
        key: 'X',
      },
    },
    models: {
      selectedModelId: null,
      selectedVariantId: null,
      hasAppliedSelection: false,
      cacheDirectory: null,
      inferenceParameters: {},
    },
  }
}
