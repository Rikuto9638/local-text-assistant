export type AssistantActionParameters =
  | { kind: 'none' }
  | { kind: 'translate'; targetLanguage: string }
  | { kind: 'ask'; question: string }
  | { kind: 'draft'; instruction: string }
