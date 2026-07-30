import type { ContextCaptureError, RichContextCapture } from '@shared/contracts/context'
import type { KeyboardShortcut } from '@shared/contracts/settings'
import type {
  NativeInputActivity,
  NativeInputCommandRequested,
  NativeInputInterceptionDismissed,
  NativeOperationResult,
  NativeStatePort,
} from '../dependencies'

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
  readonly context: RichContextCapture
  activateInputInterception(input: CompletionInputSessionRequest): Promise<NativeOperationResult>
  deactivateInputInterception(sessionId: string): Promise<boolean>
  insertText(text: string): Promise<NativeOperationResult>
  release(): Promise<boolean>
}

export type CompletionTargetCaptureResult =
  { ok: true; session: CompletionTargetSession } | { ok: false; error: ContextCaptureError }

export interface CompletionTargetProvider extends NativeStatePort {
  captureTarget(activationId: string): Promise<CompletionTargetCaptureResult>
  startInputObservation(observerId: string): Promise<boolean>
  stopInputObservation(observerId: string): Promise<boolean>
  onInputActivity(listener: (activity: NativeInputActivity) => void): () => void
  onInputCommandRequested(listener: (requested: NativeInputCommandRequested) => void): () => void
  onInputInterceptionDismissed(
    listener: (dismissed: NativeInputInterceptionDismissed) => void,
  ): () => void
}
