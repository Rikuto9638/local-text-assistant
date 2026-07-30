import type { ActionContextPort, ContextInspectionPort } from '../actions/ports'
import type {
  CompletionTargetCaptureResult,
  CompletionTargetProvider,
  CompletionTargetSession,
} from '../completion/ports'
import { ProviderLease } from './lease'
import type { ProviderRegistry } from './registry'
import { providerCapabilities, type AssistantProvider, type ProviderCapability } from './types'

export class ProviderRouter
  implements ContextInspectionPort, ActionContextPort, CompletionTargetProvider
{
  private readonly contextLeases = new Map<string, ProviderLease>()
  private readonly observerLeases = new Map<string, ProviderLease>()
  private readonly subscriptions = new Set<() => void>()
  private disposed = false

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly defaultProviderId: string,
  ) {}

  inspectContext: ContextInspectionPort['inspectContext'] = async (activationId) => {
    const lease = this.acquire(providerCapabilities.inspectContext)
    try {
      return await lease.use(providerCapabilities.inspectContext).inspectContext(activationId)
    } finally {
      lease.release()
    }
  }

  captureRich: ActionContextPort['captureRich'] = async (activationId) => {
    const lease = this.acquire(providerCapabilities.captureContext)
    try {
      const result = await lease.use(providerCapabilities.captureContext).captureRich(activationId)
      const contextToken = result.ok ? result.capture.contextToken : null
      if (!contextToken) {
        lease.release()
        return result
      }
      if (this.contextLeases.has(contextToken)) {
        throw new Error(`Context token "${contextToken}" is already active.`)
      }
      this.contextLeases.set(contextToken, lease)
      return result
    } catch (error) {
      lease.release()
      throw error
    }
  }

  restoreContext: ActionContextPort['restoreContext'] = (contextToken) =>
    this.contextProvider(contextToken, providerCapabilities.editContext).restoreContext(
      contextToken,
    )

  applyTextEdit: ActionContextPort['applyTextEdit'] = (contextToken, operation, text) =>
    this.contextProvider(contextToken, providerCapabilities.editContext).applyTextEdit(
      contextToken,
      operation,
      text,
    )

  releaseContext: ActionContextPort['releaseContext'] = async (contextToken) => {
    const lease = this.contextLeases.get(contextToken)
    if (!lease) {
      throw new Error(`Context token "${contextToken}" does not have an active provider lease.`)
    }
    this.contextLeases.delete(contextToken)
    try {
      return await lease.use(providerCapabilities.captureContext).releaseContext(contextToken)
    } finally {
      lease.release()
    }
  }

  captureTarget: CompletionTargetProvider['captureTarget'] = async (activationId) => {
    const lease = this.acquire(providerCapabilities.captureCompletion)
    try {
      const result = await lease
        .use(providerCapabilities.captureCompletion)
        .captureTarget(activationId)
      if (!result.ok) {
        lease.release()
        return result
      }
      return {
        ok: true,
        session: this.wrapCompletionSession(lease, result.session),
      } satisfies CompletionTargetCaptureResult
    } catch (error) {
      lease.release()
      throw error
    }
  }

  startInputObservation: CompletionTargetProvider['startInputObservation'] = async (observerId) => {
    if (this.observerLeases.has(observerId)) {
      throw new Error(`Input observer "${observerId}" is already active.`)
    }
    const lease = this.acquire(providerCapabilities.observeInput)
    try {
      const started = await lease
        .use(providerCapabilities.observeInput)
        .startInputObservation(observerId)
      if (started) {
        this.observerLeases.set(observerId, lease)
      } else {
        lease.release()
      }
      return started
    } catch (error) {
      lease.release()
      throw error
    }
  }

  stopInputObservation: CompletionTargetProvider['stopInputObservation'] = async (observerId) => {
    const lease = this.observerLeases.get(observerId)
    if (!lease) {
      return false
    }
    this.observerLeases.delete(observerId)
    try {
      return await lease.use(providerCapabilities.observeInput).stopInputObservation(observerId)
    } finally {
      lease.release()
    }
  }

  onInputActivity: CompletionTargetProvider['onInputActivity'] = (listener) =>
    this.subscribe(providerCapabilities.observeInput, (provider) =>
      provider.onInputActivity(listener),
    )

  onInputCommandRequested: CompletionTargetProvider['onInputCommandRequested'] = (listener) =>
    this.subscribe(providerCapabilities.interceptInput, (provider) =>
      provider.onInputCommandRequested(listener),
    )

  onInputInterceptionDismissed: CompletionTargetProvider['onInputInterceptionDismissed'] = (
    listener,
  ) =>
    this.subscribe(providerCapabilities.interceptInput, (provider) =>
      provider.onInputInterceptionDismissed(listener),
    )

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true

    for (const dispose of this.subscriptions) {
      dispose()
    }
    for (const [observerId, lease] of this.observerLeases) {
      this.observerLeases.delete(observerId)
      void lease
        .use(providerCapabilities.observeInput)
        .stopInputObservation(observerId)
        .catch((error) => console.error('Could not stop provider input observation.', error))
        .finally(() => lease.release())
    }
    for (const [contextToken, lease] of this.contextLeases) {
      this.contextLeases.delete(contextToken)
      void lease
        .use(providerCapabilities.captureContext)
        .releaseContext(contextToken)
        .catch((error) => console.error('Could not release provider context.', error))
        .finally(() => lease.release())
    }
  }

  private acquire(requiredCapability: ProviderCapability): ProviderLease {
    if (this.disposed) {
      throw new Error('The provider router has been disposed.')
    }
    const registration = this.registry.get(this.defaultProviderId)
    if (!registration) {
      throw new Error(`Provider "${this.defaultProviderId}" is not registered.`)
    }
    if (!registration.provider.capabilities.has(requiredCapability)) {
      throw new Error(
        `Provider "${this.defaultProviderId}" does not support capability "${requiredCapability}".`,
      )
    }
    return new ProviderLease(this.registry, registration)
  }

  private contextProvider(
    contextToken: string,
    requiredCapability: ProviderCapability,
  ): AssistantProvider {
    const lease = this.contextLeases.get(contextToken)
    if (!lease) {
      throw new Error(`Context token "${contextToken}" does not have an active provider lease.`)
    }
    return lease.use(requiredCapability)
  }

  private wrapCompletionSession(
    lease: ProviderLease,
    session: CompletionTargetSession,
  ): CompletionTargetSession {
    let released = false
    const use = (capability: ProviderCapability): void => {
      if (released) {
        throw new Error('The completion target session has been released.')
      }
      lease.use(capability)
    }
    return {
      context: session.context,
      activateInputInterception: (input) => {
        use(providerCapabilities.interceptInput)
        return session.activateInputInterception(input)
      },
      deactivateInputInterception: (sessionId) => {
        use(providerCapabilities.interceptInput)
        return session.deactivateInputInterception(sessionId)
      },
      insertText: (text) => {
        use(providerCapabilities.editContext)
        return session.insertText(text)
      },
      release: async () => {
        if (released) {
          return false
        }
        lease.use(providerCapabilities.captureCompletion)
        released = true
        try {
          return await session.release()
        } finally {
          lease.release()
        }
      },
    }
  }

  private subscribe(
    capability: ProviderCapability,
    subscribe: (provider: AssistantProvider) => () => void,
  ): () => void {
    const lease = this.acquire(capability)
    let disposeProviderSubscription: () => void
    try {
      disposeProviderSubscription = subscribe(lease.use(capability))
    } catch (error) {
      lease.release()
      throw error
    }
    let disposed = false
    const dispose = (): void => {
      if (disposed) {
        return
      }
      disposed = true
      this.subscriptions.delete(dispose)
      disposeProviderSubscription()
      lease.release()
    }
    this.subscriptions.add(dispose)
    return dispose
  }
}
