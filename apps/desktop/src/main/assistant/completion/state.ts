import type { NativeInputActivity } from '../dependencies'
import type { SurfaceLease } from '../overlay/ports'
import type { CompletionTargetSession } from './ports'

export type CompletionSuggestion = {
  revision: number
  surfaceId: string
  sessionId: string
  target: CompletionTargetSession
  text: string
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
      pendingActivity: NativeInputActivity | null
    }
