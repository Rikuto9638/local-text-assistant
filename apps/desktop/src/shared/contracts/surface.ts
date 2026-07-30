import type { AppLanguage, KeyboardShortcut } from './settings'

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
  groups: ActionGroup[]
  selectedAction: AssistantAction
  actionShortcuts: Partial<Record<AssistantAction, KeyboardShortcut>>
}

export type LoadingSurfaceViewState = SurfaceViewStateBase & {
  kind: 'loading'
  operationId: string
  action: AssistantAction
}

export type ResultSurfaceViewState = SurfaceViewStateBase & {
  kind: 'result'
  action: AssistantAction
  result: string
}

export type ErrorSurfaceViewState = SurfaceViewStateBase & {
  kind: 'error'
  errorCode: string
}

export type CompletionSurfaceViewState = SurfaceViewStateBase & {
  kind: 'completion'
  text: string
}

export type SurfaceViewState =
  | MenuSurfaceViewState
  | LoadingSurfaceViewState
  | ResultSurfaceViewState
  | ErrorSurfaceViewState
  | CompletionSurfaceViewState

export type SurfaceRenderedInput = {
  surfaceId: string
  width: number
  height: number
}

export type SurfaceActionInput = {
  surfaceId: string
  action: AssistantAction
}

export type SurfaceDismissInput = {
  surfaceId: string
}
