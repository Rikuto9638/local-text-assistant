import type { DeepPartial } from '../types/common'

export type AppLanguage = 'en' | 'ja'

export type AssistantFeature =
  'readingAssistance' | 'writingAssistance' | 'autocomplete' | 'clipboard' | 'formFilling'

export const shortcutIds = ['assistant.activate'] as const
export type ShortcutId = (typeof shortcutIds)[number]

export const shortcutModifiers = ['Control', 'Alt', 'Shift', 'Meta'] as const
export type ShortcutModifier = (typeof shortcutModifiers)[number]

export const shortcutKeys = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
  'F13',
  'F14',
  'F15',
  'F16',
  'F17',
  'F18',
  'F19',
  'F20',
  'F21',
  'F22',
  'F23',
  'F24',
  'Backspace',
  'Tab',
  'Enter',
  'Pause',
  'CapsLock',
  'Escape',
  'Space',
  'PageUp',
  'PageDown',
  'End',
  'Home',
  'ArrowLeft',
  'ArrowUp',
  'ArrowRight',
  'ArrowDown',
  'PrintScreen',
  'Insert',
  'Delete',
  'NumLock',
  'ScrollLock',
] as const
export type ShortcutKey = (typeof shortcutKeys)[number]

export type KeyboardShortcut = {
  modifiers: ShortcutModifier[]
  key: ShortcutKey
}

export type ShortcutSettings = Record<ShortcutId, KeyboardShortcut>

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
  ui: {
    sidebarOpen: boolean
  }
  profile: UserProfile
  assistant: {
    enabled: boolean
    features: Record<AssistantFeature, boolean>
  }
  shortcuts: ShortcutSettings
  models: {
    selectedModelId: string | null
    selectedVariantId: string | null
    hasAppliedSelection: boolean
    cacheDirectory: string | null
    inferenceParameters: Record<string, Record<string, InferenceParameters>>
  }
}

export type SettingsPatch = DeepPartial<Omit<PersistedSettings, 'models' | 'shortcuts'>>
