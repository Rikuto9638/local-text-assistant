import type { DeepPartial } from '../types/common'
import type { ThinkingValue } from '../model-thinking'
import type { AssistantAction } from './surface'

export type AppLanguage = 'en' | 'ja'

export type AssistantFeature =
  'readingAssistance' | 'writingAssistance' | 'autocomplete' | 'clipboard' | 'formFilling'

export const actionShortcutIdByAction = {
  polish: 'assistant.action.polish',
  translate: 'assistant.action.translate',
  shorten: 'assistant.action.shorten',
  expand: 'assistant.action.expand',
  explain: 'assistant.action.explain',
  summarize: 'assistant.action.summarize',
  ask: 'assistant.action.ask',
  draft: 'assistant.action.draft',
  continue: 'assistant.action.continue',
} as const satisfies Record<AssistantAction, string>

export const actionShortcutIds = [
  actionShortcutIdByAction.polish,
  actionShortcutIdByAction.translate,
  actionShortcutIdByAction.shorten,
  actionShortcutIdByAction.expand,
  actionShortcutIdByAction.explain,
  actionShortcutIdByAction.summarize,
  actionShortcutIdByAction.ask,
  actionShortcutIdByAction.draft,
  actionShortcutIdByAction.continue,
] as const
export type ActionShortcutId = (typeof actionShortcutIds)[number]

export const shortcutIds = ['assistant.activate', ...actionShortcutIds] as const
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
  'Backquote',
  'Minus',
  'Equal',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'Semicolon',
  'Quote',
  'Comma',
  'Period',
  'Slash',
  'IntlBackslash',
  'IntlRo',
  'IntlYen',
  'Numpad0',
  'Numpad1',
  'Numpad2',
  'Numpad3',
  'Numpad4',
  'Numpad5',
  'Numpad6',
  'Numpad7',
  'Numpad8',
  'Numpad9',
  'NumpadDecimal',
  'NumpadAdd',
  'NumpadSubtract',
  'NumpadMultiply',
  'NumpadDivide',
  'NumpadEnter',
  'NumpadEqual',
  'NumpadComma',
] as const
export type ShortcutKey = (typeof shortcutKeys)[number]

export type KeyboardShortcut = {
  modifiers: ShortcutModifier[]
  key: ShortcutKey
}

export type ShortcutSettings = Record<ShortcutId, KeyboardShortcut>
export type ShortcutSettingsPatch = Partial<ShortcutSettings>

export const defaultKeyboardShortcuts = {
  'assistant.activate': {
    modifiers: ['Control', 'Shift'],
    key: 'X',
  },
  'assistant.action.polish': { modifiers: [], key: 'P' },
  'assistant.action.translate': { modifiers: [], key: 'T' },
  'assistant.action.shorten': { modifiers: [], key: 'S' },
  'assistant.action.expand': { modifiers: [], key: 'X' },
  'assistant.action.explain': { modifiers: [], key: 'E' },
  'assistant.action.summarize': { modifiers: [], key: 'M' },
  'assistant.action.ask': { modifiers: [], key: 'A' },
  'assistant.action.draft': { modifiers: [], key: 'D' },
  'assistant.action.continue': { modifiers: [], key: 'C' },
} satisfies ShortcutSettings

export type ModelSelection = {
  modelId: string | null
  variantId: string | null
}

export type InferenceParameters = {
  temperature: number
  topP: number
  maxInputTokens: number
  maxTokens: number
  topK: number
  frequencyPenalty: number
  presencePenalty: number
  thinking: ThinkingValue
}

export const defaultInferenceParameters: InferenceParameters = {
  temperature: 0.7,
  topP: 0.95,
  maxInputTokens: 4096,
  maxTokens: 1024,
  topK: 50,
  frequencyPenalty: 0,
  presencePenalty: 0,
  thinking: 'off',
}

export type UserProfile = {
  personalContext: string
  responseGuidelines: string
}

export type ContextCaptureLimits = {
  unlimited: boolean
  selectedTextLimit: number
  inputTextLimit: number
  surroundingTextLimit: number
  documentTextLimit: number
  accessibilityTreeNodeLimit: number
  accessibilityTreeDepthLimit: number
  accessibilityTreeTextLimit: number
  browserPageSizeLimitMiB: number
  browserPageNodeLimit: number
}

export const defaultContextCaptureLimits: ContextCaptureLimits = {
  unlimited: false,
  selectedTextLimit: 32768,
  inputTextLimit: 32768,
  surroundingTextLimit: 8192,
  documentTextLimit: 32768,
  accessibilityTreeNodeLimit: 512,
  accessibilityTreeDepthLimit: 16,
  accessibilityTreeTextLimit: 65536,
  browserPageSizeLimitMiB: 64,
  browserPageNodeLimit: 100000,
}

export const defaultLongTextWarningLimit = 2048

export type PersistedSettings = {
  language: AppLanguage
  ui: {
    sidebarOpen: boolean
  }
  browserExtension: {
    port: number | null
  }
  profile: UserProfile
  assistant: {
    enabled: boolean
    features: Record<AssistantFeature, boolean>
    autocomplete: {
      delayMs: number
    }
    writing: {
      longTextWarningLimit: number | null
    }
    contextCapture: ContextCaptureLimits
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

export type SettingsPatch = DeepPartial<
  Omit<PersistedSettings, 'models' | 'shortcuts' | 'browserExtension'>
>
