import type { CompletionExecution, CompletionExecutor } from './executor'
import { formatModelRequestPreview } from '../context/request-preview'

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
  async complete(execution: CompletionExecution, signal: AbortSignal): Promise<string> {
    await wait(signal)
    return formatModelRequestPreview(execution)
  }
}
