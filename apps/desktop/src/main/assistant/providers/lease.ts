import type { ProviderRegistry } from './registry'
import type { AssistantProvider, ProviderCapability, ProviderRegistration } from './types'

export class ProviderLease {
  private released = false

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly registration: ProviderRegistration,
  ) {}

  get providerId(): string {
    return this.registration.provider.id
  }

  get providerKind(): AssistantProvider['kind'] {
    return this.registration.provider.kind
  }

  isValid(): boolean {
    return (
      !this.released &&
      this.registry.isCurrent(this.registration.provider.id, this.registration.generation)
    )
  }

  use(requiredCapability: ProviderCapability): AssistantProvider {
    if (!this.isValid()) {
      throw new Error(`Provider lease for "${this.providerId}" is no longer valid.`)
    }
    if (!this.registration.provider.capabilities.has(requiredCapability)) {
      throw new Error(
        `Provider "${this.providerId}" does not support capability "${requiredCapability}".`,
      )
    }
    return this.registration.provider
  }

  release(): void {
    this.released = true
  }
}
