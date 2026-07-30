import type { CompletionExecution, CompletionExecutor } from './executor'

const dummyDelayMs = 250

function wait(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(resolve, dummyDelayMs)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}

export class DummyCompletionExecutor implements CompletionExecutor {
  async complete({ context, language }: CompletionExecution, signal: AbortSignal): Promise<string> {
    await wait(signal)
    if (language === 'ja') {
      return context.input.inputMode === 'multiLine'
        ? '［ネイティブ補完］\n［次の行］'
        : '［ネイティブ補完］'
    }
    return context.input.inputMode === 'multiLine'
      ? '[native completion]\n[next line]'
      : '[native completion]'
  }
}
