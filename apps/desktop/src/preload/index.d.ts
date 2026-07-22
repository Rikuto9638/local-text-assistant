export interface AssistantApi {
  infer: (prompt: string) => Promise<string>
  selectModelDirectory: () => Promise<string | null>
}

declare global {
  interface Window {
    assistant: AssistantApi
  }
}
