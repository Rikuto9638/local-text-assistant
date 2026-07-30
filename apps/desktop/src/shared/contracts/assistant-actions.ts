import type { AccessibilityElementReference, AccessibilityNodeSnapshot } from './context'
import type { AppLanguage, UserProfile } from './settings'
import type { AssistantAction } from './surface'

export type AssistantActionParameters =
  | { kind: 'none' }
  | { kind: 'translate'; targetLanguage: string }
  | { kind: 'ask'; question: string }
  | { kind: 'draft'; instruction: string }

export type LanguagePolicy =
  | { mode: 'app'; appLanguage: AppLanguage }
  | { mode: 'source'; appLanguage: AppLanguage }
  | { mode: 'target'; appLanguage: AppLanguage; targetLanguage: string }

export type AssistantModelContext = {
  application: {
    name: string
    executableName: string | null
    windowTitle: string
  }
  control: {
    name: string
    controlType: string
    localizedControlType: string
    helpText: string
    ariaRole: string
    inputMode: 'singleLine' | 'multiLine' | 'unknown'
    isEditable: boolean
    isReadOnly: boolean | null
    labelledBy: AccessibilityElementReference | null
  }
  selection: {
    status: 'present' | 'empty' | 'unavailable'
    text: string
    actualLength: number
    truncated: boolean
  }
  input: {
    status: 'available' | 'unavailable'
    text: string
    actualLength: number
    truncated: boolean
  }
  surroundingText: {
    status: 'available' | 'unavailable' | 'disabled'
    before: string
    beforeActualLength: number
    after: string
    afterActualLength: number
    beforeTruncated: boolean
    afterTruncated: boolean
  }
  document: {
    status: 'available' | 'unavailable' | 'disabled'
    text: string
    actualLength: number
    truncated: boolean
    paragraphStatus: 'available' | 'unavailable' | 'disabled'
    paragraph: string
    paragraphActualLength: number
    paragraphTruncated: boolean
  }
  focusPath: {
    status: 'available' | 'unavailable' | 'disabled'
    actualCount: number
    truncated: boolean
    order: 'focusedToRoot'
    items: Array<{
      name: string
      controlType: string
    }>
  }
  accessibilityTree: {
    status: 'available' | 'unavailable' | 'disabled'
    roots: AccessibilityNodeSnapshot[]
    capturedNodeCount: number
    textActualLength: number
    truncated: boolean
  }
  caretPosition: 'start' | 'middle' | 'end' | 'unknown'
}

export type AssistantActionExecution = {
  action: AssistantAction
  parameters: AssistantActionParameters
  context: AssistantModelContext
  profile: UserProfile
  language: LanguagePolicy
}
