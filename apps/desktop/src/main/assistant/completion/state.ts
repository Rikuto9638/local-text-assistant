import type { SurfaceLease } from '../overlay/ports'
import type { CompletionActivity, CompletionTargetSession } from './ports'

export type CompletionSuggestion = {
  revision: number
  surfaceId: string
  sessionId: string
  target: CompletionTargetSession
  disposeInvalidation: () => void
  text: string
  canApply: boolean
  errorCode: string | null
}

export type CompletionState =
  | { kind: 'idle' }
  | {
      kind: 'waiting'
      revision: number
      timer: NodeJS.Timeout
    }
  | {
      kind: 'capturing'
      revision: number
    }
  | {
      kind: 'generating'
      revision: number
      abortController: AbortController
      target: CompletionTargetSession
      disposeInvalidation: () => void
    }
  | {
      kind: 'preparing'
      suggestion: CompletionSuggestion
      surface: SurfaceLease
    }
  | {
      kind: 'visible'
      suggestion: CompletionSuggestion
      surface: SurfaceLease
    }
  | {
      kind: 'committing'
      suggestion: CompletionSuggestion
      surface: SurfaceLease
      pendingActivity: CompletionActivity | null
    }
