import type { AssistantActionExecution, AssistantActionExecutor } from './executor'
import { formatModelRequestPreview } from '../context/request-preview'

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
  async execute(execution: AssistantActionExecution, signal: AbortSignal): Promise<string> {
    await waitForExecution(signal)
    return formatModelRequestPreview(execution)
  }
}
