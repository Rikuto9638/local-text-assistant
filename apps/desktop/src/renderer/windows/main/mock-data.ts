export const mockModels = [
  { id: 'phi-4-mini', name: 'Phi-4 Mini Instruct' },
  { id: 'phi-3.5-mini', name: 'Phi-3.5 Mini Instruct' },
] as const

export const mockVariants = [
  { id: 'gpu-int4', name: 'GPU · INT4' },
  { id: 'cpu-int4', name: 'CPU · INT4' },
] as const

export const mockAssistantState = {
  enabled: true,
  featureEnabled: {
    readingAssistance: true,
    writingAssistance: true,
    autocomplete: true,
    clipboard: false,
    formFilling: false,
  },
  currentModelId: mockModels[0].id,
  currentVariantId: mockVariants[0].id,
  readiness: 72,
} as const

export const mockSettings = {
  modelDirectory: String.raw`C:\Users\CurrentUser\AppData\Local\Local Text Assistant\Models`,
} as const
