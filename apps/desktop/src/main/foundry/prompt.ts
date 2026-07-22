const MAX_PROMPT_LENGTH = 8_000

export function normalizePrompt(prompt: string): string {
  const normalizedPrompt = prompt.trim()

  if (!normalizedPrompt) {
    throw new Error('プロンプトを入力してください。')
  }

  if (normalizedPrompt.length > MAX_PROMPT_LENGTH) {
    throw new Error(`プロンプトは ${MAX_PROMPT_LENGTH.toLocaleString()} 文字以内にしてください。`)
  }

  return normalizedPrompt
}
