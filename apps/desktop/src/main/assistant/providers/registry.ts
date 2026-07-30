import type { AssistantProvider, ProviderRegistration } from './types'

export class ProviderRegistry {
  private readonly registrations = new Map<string, ProviderRegistration>()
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

    return () => {
      if (this.registrations.get(provider.id) === registration) {
        this.registrations.delete(provider.id)
      }
    }
  }

  get(providerId: string): ProviderRegistration | null {
    return this.registrations.get(providerId) ?? null
  }

  isCurrent(providerId: string, generation: number): boolean {
    return this.registrations.get(providerId)?.generation === generation
  }

  dispose(): void {
    this.disposed = true
    this.registrations.clear()
  }
}
