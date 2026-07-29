import type { AssistantActionExecution, AssistantActionExecutor } from './executor'

const executionDelayMs = 1000

function waitForExecution(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancellationReason = (): unknown =>
      signal.reason ?? new Error('The assistant action was cancelled.')
    if (signal.aborted) {
      reject(cancellationReason())
      return
    }

    const onAbort = (): void => {
      clearTimeout(timer)
      reject(cancellationReason())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, executionDelayMs)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export class DummyAssistantActionExecutor implements AssistantActionExecutor {
  async execute(
    { action, content, language }: AssistantActionExecution,
    signal: AbortSignal,
  ): Promise<string> {
    await waitForExecution(signal)

    if (action === 'draft') {
      return language === 'ja'
        ? 'これは下書きのダミーテキストです。ここに新しい文章が生成されます。'
        : 'This is dummy draft text. Newly generated writing will appear here.'
    }

    if (content.kind === 'selection') {
      return content.selection.selectedText
    }

    return content.kind === 'input' ? content.input.text : ''
  }
}
