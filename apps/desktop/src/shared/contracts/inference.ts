export type SelectedTextActionKind =
  'makeShorter' | 'makeLonger' | 'toneCasual' | 'toneProfessional' | 'custom'

export type InferenceParameters = {
  temperature: number
  topP: number
  maxTokens: number
}

export type AutocompleteRequest = {
  requestId: string
  textBefore: string
  textAfter: string
  parameters: InferenceParameters
}

export type SelectedTextActionRequest = {
  requestId: string
  action: SelectedTextActionKind
  selectedText: string
  contextBefore: string
  contextAfter: string
  instruction: string | null
  parameters: InferenceParameters
}

export type InferenceDeltaEvent = { requestId: string; delta: string }

export type InferenceCompletedEvent = {
  requestId: string
  text: string
  durationMs: number
  promptTokens: number | null
  completionTokens: number | null
}

export type InferenceFailedEvent = { requestId: string; message: string }

export type InferenceCancelledEvent = { requestId: string }
