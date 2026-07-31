import type { BrowserPageContext } from '@local-text-assistant/protocols/providers/browser'
import type { AssistantActionParameters } from '@shared/contracts/assistant-actions'
import type {
  AccessibilityElementReference,
  AccessibilityNodeSnapshot,
} from '@shared/contracts/context'
import type { AppLanguage, UserProfile } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'

export type LanguagePolicy =
  | { mode: 'app'; appLanguage: AppLanguage }
  | { mode: 'source'; appLanguage: AppLanguage }
  | { mode: 'target'; appLanguage: AppLanguage; targetLanguage: string }

export type ModelTextTarget = {
  operation: 'preview' | 'replaceSelection' | 'replaceInput' | 'insertAtCaret'
  text: string
  before: string
  after: string
  beforeTruncated: boolean
  afterTruncated: boolean
}

export type NativeModelContext = {
  kind: 'native-application'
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
  caret: {
    before: string
    after: string
    beforeTruncated: boolean
    afterTruncated: boolean
    inputMode: 'singleLine' | 'multiLine' | 'unknown'
    caretPosition: 'start' | 'middle' | 'end' | 'unknown'
  }
}

export type BrowserModelContext = BrowserPageContext & {
  kind: 'browser-page'
}

export type AssistantModelContext = NativeModelContext | BrowserModelContext

export type ActionExecution = {
  action: AssistantAction
  parameters: AssistantActionParameters
  context: AssistantModelContext
  profile: UserProfile
  language: LanguagePolicy
  target: ModelTextTarget
  snapshotSource?: 'captured' | 'cache'
}

export type CompletionExecution = {
  context: AssistantModelContext
  profile: UserProfile
  language: LanguagePolicy
  target: ModelTextTarget
}
