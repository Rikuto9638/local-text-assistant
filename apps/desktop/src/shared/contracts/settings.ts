import type { DeepPartial } from '../types/common'

export type AppLanguage = 'en' | 'ja'

export type AssistantFeature = 'autocomplete' | 'selectedText' | 'clipboard' | 'formFilling'

export type ModelSelection = {
  modelId: string | null
  variantId: string | null
}

export type InferenceParameters = {
  temperature: number
  topP: number
  maxTokens: number
  topK: number
  frequencyPenalty: number
  presencePenalty: number
}

export const defaultInferenceParameters: InferenceParameters = {
  temperature: 0.7,
  topP: 0.95,
  maxTokens: 512,
  topK: 50,
  frequencyPenalty: 0,
  presencePenalty: 0,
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
    inferenceParameters: Record<string, Record<string, InferenceParameters>>
  }
}

export type SettingsPatch = DeepPartial<Omit<PersistedSettings, 'models'>>
