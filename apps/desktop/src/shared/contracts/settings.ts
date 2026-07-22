export type AppLanguage = 'en' | 'ja'

export type AssistantFeature = 'autocomplete' | 'selectedText' | 'clipboard' | 'formFilling'

export type ModelSelection = {
  modelId: string | null
  variantId: string | null
}

export type PersistedSettings = {
  schemaVersion: 3
  language: AppLanguage
  assistant: {
    enabled: boolean
    features: Record<AssistantFeature, boolean>
  }
  models: {
    selectedModelId: string | null
    selectedVariantId: string | null
    hasAppliedSelection: boolean
  }
}
