export function formatError(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message) {
      return message
    }
  }

  return fallbackMessage
}
