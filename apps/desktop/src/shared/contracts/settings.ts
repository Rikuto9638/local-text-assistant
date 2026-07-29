import type { DeepPartial } from '../types/common'

export type AppLanguage = 'en' | 'ja'

export type AssistantFeature = 'autocomplete' | 'selectedText' | 'clipboard' | 'formFilling'

export type ModelSelection = {
  modelId: string | null
  variantId: string | null
}

export type UserProfile = {
  personalContext: string
  responseGuidelines: string
}

export type PersistedSettings = {
  language: AppLanguage
  profile: UserProfile
  assistant: {
    enabled: boolean
    features: Record<AssistantFeature, boolean>
  }
  models: {
    selectedModelId: string | null
    selectedVariantId: string | null
    hasAppliedSelection: boolean
    cacheDirectory: string | null
  }
}

export type SettingsPatch = DeepPartial<Omit<PersistedSettings, 'models'>>
