import type { AppLanguage, KeyboardShortcut } from './settings'
import type { AssistantActionParameters } from './assistant-actions'

export const assistantActionIds = [
  'polish',
  'translate',
  'shorten',
  'expand',
  'explain',
  'summarize',
  'ask',
  'draft',
  'continue',
] as const

export type AssistantAction = (typeof assistantActionIds)[number]

export type SurfaceActionShortcut = {
  action: AssistantAction
  shortcut: KeyboardShortcut
}

export type ActionGroup = {
  kind: 'writing' | 'reading'
  actions: AssistantAction[]
}

type SurfaceViewStateBase = {
  surfaceId: string
  language: AppLanguage
}

export type MenuSurfaceViewState = SurfaceViewStateBase & {
  kind: 'menu'
  appName: string
  contextHint: 'browser-extension' | null
  groups: ActionGroup[]
  selectedAction: AssistantAction
  actionShortcuts: Partial<Record<AssistantAction, KeyboardShortcut>>
}

export type LoadingSurfaceViewState = SurfaceViewStateBase & {
  kind: 'loading'
  operationId: string
  action: AssistantAction
  phase: 'preparing' | 'generating'
}

export type ParametersSurfaceViewState = SurfaceViewStateBase & {
  kind: 'parameters'
  action: 'translate' | 'ask' | 'draft'
  parameterKind: 'targetLanguage' | 'question' | 'instruction'
  initialValue: string
}

export type ResultSurfaceViewState = SurfaceViewStateBase & {
  kind: 'result'
  action: AssistantAction
  parameters: AssistantActionParameters
  result: string
  original: string
  behavior: 'replaceSelection' | 'replaceInput' | 'insertAtCaret' | 'preview'
  canApply: boolean
  longTextWarning: boolean
  isGenerating: boolean
  isApplying: boolean
  errorCode: string | null
}

export type ErrorSurfaceViewState = SurfaceViewStateBase & {
  kind: 'error'
  errorCode: string
  action: AssistantAction | null
  canRetry: boolean
  canGoBack: boolean
}

export type CompletionSurfaceViewState = SurfaceViewStateBase & {
  kind: 'completion'
  contextHint: 'browser-extension' | null
  text: string
  canApply: boolean
  longTextWarning: boolean
  isApplying: boolean
  errorCode: string | null
}

export type SurfaceViewState =
  | MenuSurfaceViewState
  | ParametersSurfaceViewState
  | LoadingSurfaceViewState
  | ResultSurfaceViewState
  | ErrorSurfaceViewState
  | CompletionSurfaceViewState

export type SurfaceRenderedInput = {
  surfaceId: string
  width: number
  height: number
}

export type SurfacePlacement = {
  x: number
  y: number
}

export type SurfaceRegion = {
  x: number
  y: number
  width: number
  height: number
}

export type SurfaceRegionsInput = {
  surfaceId: string
  regions: SurfaceRegion[]
}

export type SurfaceActionInput = {
  surfaceId: string
  action: AssistantAction
}

export type SurfaceParametersInput = {
  surfaceId: string
  parameters: AssistantActionParameters
}

export type SurfaceResultCommandInput = {
  surfaceId: string
  command: 'accept' | 'reject' | 'copy' | 'copyAndClose' | 'retry'
}

export type SurfaceDismissInput = {
  surfaceId: string
}

export type SurfaceBackInput = {
  surfaceId: string
}
