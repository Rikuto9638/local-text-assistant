import { create } from 'zustand'

import type {
  AutocompleteRequest,
  SelectedTextActionKind,
  SelectedTextActionRequest,
} from '@shared/contracts/inference'

export type PlaygroundParameters = {
  temperature: number
  topP: number
  autocompleteMaxTokens: number
  actionMaxTokens: number
}

export type PlaygroundSuggestion = {
  requestId: string
  text: string
  status: 'streaming' | 'ready'
}

export type PlaygroundAction = {
  requestId: string
  kind: SelectedTextActionKind
  instruction: string | null
  selection: { start: number; end: number }
  result: string
  status: 'streaming' | 'ready' | 'failed'
  error: string | null
}

export type PlaygroundLastRun = {
  durationMs: number
  promptTokens: number | null
  completionTokens: number | null
}

type StartActionInput = {
  kind: SelectedTextActionKind
  instruction: string | null
  selection: { start: number; end: number }
  selectedText: string
  contextBefore: string
  contextAfter: string
}

type PlaygroundStore = {
  text: string
  textIsEdited: boolean
  parameters: PlaygroundParameters
  autoCompleteEnabled: boolean
  autoCompleteDelayMs: number
  suggestion: PlaygroundSuggestion | null
  action: PlaygroundAction | null
  lastRun: PlaygroundLastRun | null
  setText: (text: string) => void
  setSampleText: (text: string) => void
  setParameters: (parameters: Partial<PlaygroundParameters>) => void
  setAutoCompleteEnabled: (enabled: boolean) => void
  setAutoCompleteDelayMs: (delayMs: number) => void
  startAutocomplete: (textBefore: string, textAfter: string) => string
  cancelSuggestion: () => void
  startAction: (input: StartActionInput) => string
  cancelAction: () => void
  clearAction: () => void
}

export const usePlaygroundStore = create<PlaygroundStore>((set, get) => ({
  text: '',
  textIsEdited: false,
  parameters: {
    temperature: 0.7,
    topP: 0.95,
    autocompleteMaxTokens: 64,
    actionMaxTokens: 512,
  },
  autoCompleteEnabled: true,
  autoCompleteDelayMs: 500,
  suggestion: null,
  action: null,
  lastRun: null,

  setText: (text) => set({ text, textIsEdited: true }),
  setSampleText: (text) => set({ text, textIsEdited: false }),
  setParameters: (parameters) =>
    set((state) => ({ parameters: { ...state.parameters, ...parameters } })),
  setAutoCompleteEnabled: (autoCompleteEnabled) => set({ autoCompleteEnabled }),
  setAutoCompleteDelayMs: (autoCompleteDelayMs) => set({ autoCompleteDelayMs }),

  startAutocomplete: (textBefore, textAfter) => {
    const currentSuggestion = get().suggestion
    if (currentSuggestion) {
      void renderer.inference.cancel(currentSuggestion.requestId).catch(() => undefined)
    }

    const requestId = crypto.randomUUID()
    const parameters = get().parameters
    const request: AutocompleteRequest = {
      requestId,
      textBefore,
      textAfter,
      parameters: {
        temperature: parameters.temperature,
        topP: parameters.topP,
        maxTokens: parameters.autocompleteMaxTokens,
      },
    }

    set({ suggestion: { requestId, text: '', status: 'streaming' } })
    void renderer.inference.startAutocomplete(request).catch(() => {
      set((state) => (state.suggestion?.requestId === requestId ? { suggestion: null } : state))
    })
    return requestId
  },

  cancelSuggestion: () => {
    const suggestion = get().suggestion
    if (!suggestion) {
      return
    }

    set({ suggestion: null })
    void renderer.inference.cancel(suggestion.requestId).catch(() => undefined)
  },

  startAction: (input) => {
    const currentAction = get().action
    if (currentAction?.status === 'streaming') {
      void renderer.inference.cancel(currentAction.requestId).catch(() => undefined)
    }

    const requestId = crypto.randomUUID()
    const parameters = get().parameters
    const request: SelectedTextActionRequest = {
      requestId,
      action: input.kind,
      selectedText: input.selectedText,
      contextBefore: input.contextBefore,
      contextAfter: input.contextAfter,
      instruction: input.instruction,
      parameters: {
        temperature: parameters.temperature,
        topP: parameters.topP,
        maxTokens: parameters.actionMaxTokens,
      },
    }

    set({
      action: {
        requestId,
        kind: input.kind,
        instruction: input.instruction,
        selection: input.selection,
        result: '',
        status: 'streaming',
        error: null,
      },
    })
    void renderer.inference.startSelectedTextAction(request).catch((error: unknown) => {
      set((state) =>
        state.action?.requestId === requestId
          ? {
              action: {
                ...state.action,
                status: 'failed',
                error: error instanceof Error ? error.message : null,
              },
            }
          : state,
      )
    })
    return requestId
  },

  cancelAction: () => {
    const action = get().action
    if (!action) {
      return
    }

    set({ action: null })
    if (action.status === 'streaming') {
      void renderer.inference.cancel(action.requestId).catch(() => undefined)
    }
  },

  clearAction: () => set({ action: null }),
}))

let unsubscribeFromInference: (() => void)[] = []

export function initializePlaygroundInferenceSubscriptions(): void {
  if (unsubscribeFromInference.length > 0) {
    return
  }

  unsubscribeFromInference = [
    renderer.inference.onDelta(({ requestId, delta }) => {
      usePlaygroundStore.setState((state) => {
        if (state.suggestion?.requestId === requestId) {
          return {
            suggestion: {
              ...state.suggestion,
              text: state.suggestion.text + delta,
            },
          }
        }
        if (state.action?.requestId === requestId) {
          return {
            action: {
              ...state.action,
              result: state.action.result + delta,
            },
          }
        }
        return state
      })
    }),
    renderer.inference.onCompleted(
      ({ requestId, text, durationMs, promptTokens, completionTokens }) => {
        usePlaygroundStore.setState((state) => {
          const lastRun = { durationMs, promptTokens, completionTokens }
          if (state.suggestion?.requestId === requestId) {
            return {
              suggestion: { ...state.suggestion, text, status: 'ready' },
              lastRun,
            }
          }
          if (state.action?.requestId === requestId) {
            return {
              action: {
                ...state.action,
                result: text,
                status: 'ready',
                error: null,
              },
              lastRun,
            }
          }
          return state
        })
      },
    ),
    renderer.inference.onFailed(({ requestId, message }) => {
      usePlaygroundStore.setState((state) => {
        if (state.suggestion?.requestId === requestId) {
          return { suggestion: null }
        }
        if (state.action?.requestId === requestId) {
          return {
            action: {
              ...state.action,
              status: 'failed',
              error: message,
            },
          }
        }
        return state
      })
    }),
    renderer.inference.onCancelled(({ requestId }) => {
      usePlaygroundStore.setState((state) => {
        if (state.suggestion?.requestId === requestId) {
          return { suggestion: null }
        }
        if (state.action?.requestId === requestId) {
          return { action: null }
        }
        return state
      })
    }),
  ]
}

export function disposePlaygroundInferenceSubscriptions(): void {
  for (const unsubscribe of unsubscribeFromInference) {
    unsubscribe()
  }
  unsubscribeFromInference = []
}
