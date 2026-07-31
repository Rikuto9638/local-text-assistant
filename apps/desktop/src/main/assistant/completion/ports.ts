import type { ContextCaptureError, PhysicalRect } from '@shared/contracts/context'
import type { KeyboardShortcut } from '@shared/contracts/settings'
import type { NativeOperationResult } from '../dependencies'
import type { AssistantModelContext } from '../model'

export type CompletionActivity = {
  sequence: number
  kind:
    | 'textChanged'
    | 'potentialTextEdit'
    | 'compositionStarted'
    | 'selectionChanged'
    | 'keyboard'
    | 'pointer'
    | 'focusChanged'
    | 'viewportChanged'
  occurredAt: string
}

export type CompletionCommand = {
  sessionId: string
  command: string
}

export type CompletionInterceptionDismissed = {
  sessionId: string
  reason: string
}

export type CompletionInsertionContext = {
  targetId: string
  before: string
  after: string
  beforeTruncated: boolean
  afterTruncated: boolean
}

export type CompletionInputSessionRequest = {
  sessionId: string
  bindings: Array<{
    shortcut: KeyboardShortcut
    command: string
    suppress: boolean
  }>
  dismissOnOtherKeyboardInput: boolean
  dismissOnPointerInput: boolean
  dismissOnFocusChange: boolean
}

export interface CompletionTargetSession {
  readonly context: AssistantModelContext
  readonly anchor: PhysicalRect
  readonly insertion: CompletionInsertionContext
  readonly canApply: boolean
  activateInputInterception(input: CompletionInputSessionRequest): Promise<NativeOperationResult>
  deactivateInputInterception(sessionId: string): Promise<boolean>
  applyTextEdit(text: string): Promise<NativeOperationResult>
  onInvalidated(listener: () => void): () => void
  release(): Promise<boolean>
}

export type CompletionTargetCaptureResult =
  { ok: true; session: CompletionTargetSession } | { ok: false; error: ContextCaptureError }

export interface CompletionTargetProvider {
  captureTarget(activationId: string): Promise<CompletionTargetCaptureResult>
  startInputObservation(observerId: string): Promise<boolean>
  stopInputObservation(observerId: string): Promise<boolean>
  onInputActivity(listener: (activity: CompletionActivity) => void): () => void
  onInputCommandRequested(listener: (requested: CompletionCommand) => void): () => void
  onInputInterceptionDismissed(
    listener: (dismissed: CompletionInterceptionDismissed) => void,
  ): () => void
}
