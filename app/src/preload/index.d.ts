export interface AssistantApi {
  infer: (prompt: string) => Promise<string>
}

declare global {
  interface Window {
    assistant: AssistantApi
  }
}
