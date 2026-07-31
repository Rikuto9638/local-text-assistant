import type { AssistantProvider, ProviderKind, ProviderRegistration } from './types'

export class ProviderRegistry {
  private readonly registrations = new Map<string, ProviderRegistration>()
  private readonly listeners = new Set<() => void>()
  private nextGeneration = 1
  private disposed = false

  register(provider: AssistantProvider): () => void {
    if (this.disposed) {
      throw new Error('The provider registry has been disposed.')
    }
    if (this.registrations.has(provider.id)) {
      throw new Error(`Provider "${provider.id}" is already registered.`)
    }

    const registration = {
      provider,
      generation: this.nextGeneration++,
    }
    this.registrations.set(provider.id, registration)
    this.notifyChanged()

    return () => {
      if (this.registrations.get(provider.id) === registration) {
        this.registrations.delete(provider.id)
        this.notifyChanged()
      }
    }
  }

  get(providerId: string): ProviderRegistration | null {
    return this.registrations.get(providerId) ?? null
  }

  list(kind?: ProviderKind): AssistantProvider[] {
    const providers = [...this.registrations.values()].map(({ provider }) => provider)
    return kind ? providers.filter((provider) => provider.kind === kind) : providers
  }

  isCurrent(providerId: string, generation: number): boolean {
    return this.registrations.get(providerId)?.generation === generation
  }

  onChanged(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  dispose(): void {
    this.disposed = true
    this.registrations.clear()
    this.notifyChanged()
    this.listeners.clear()
  }

  private notifyChanged(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}
