import type { LegacyAssistantApi, LocalTextAssistantApi } from '@shared/contracts/api'

declare global {
  interface Window {
    localTextAssistant: LocalTextAssistantApi
    assistant: LegacyAssistantApi
  }
}

export {}
