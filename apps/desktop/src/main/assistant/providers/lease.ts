import type { ProviderRegistry } from './registry'
import type {
  AssistantProvider,
  ProviderCapability,
  ProviderRegistration,
  ProviderTarget,
} from './types'

export class ProviderLease<TProvider extends AssistantProvider = AssistantProvider> {
  private released = false

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly registration: ProviderRegistration<TProvider>,
    readonly target: ProviderTarget | null = null,
  ) {}

  get providerId(): string {
    return this.registration.provider.id
  }

  isValid(): boolean {
    return (
      !this.released &&
      this.registry.isCurrent(this.registration.provider.id, this.registration.generation)
    )
  }

  use(requiredCapability: ProviderCapability): TProvider {
    return this.useAll([requiredCapability])
  }

  useAll(requiredCapabilities: readonly ProviderCapability[]): TProvider {
    if (!this.isValid()) {
      throw new Error(`Provider lease for "${this.providerId}" is no longer valid.`)
    }
    const missing = requiredCapabilities.find(
      (capability) => !this.registration.provider.capabilities.has(capability),
    )
    if (missing) {
      throw new Error(`Provider "${this.providerId}" does not support capability "${missing}".`)
    }
    return this.registration.provider
  }

  release(): void {
    this.released = true
  }
}
