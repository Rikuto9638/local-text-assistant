import type { BrowserProviderIdentity } from '@local-text-assistant/protocols/providers/browser'
import type { AssistantProvider, ProviderCapability } from '@main/assistant/providers/types'

export class BrowserPageProvider implements AssistantProvider {
  readonly id: string
  readonly kind = 'browser-page' as const
  readonly capabilities = new Set<ProviderCapability>()

  constructor(
    readonly endpointId: string,
    readonly connectionId: string,
    readonly identity: BrowserProviderIdentity,
  ) {
    this.id = endpointId
  }
}
