import {
  browserContextInspectResultSchema,
  browserPageProbeResultSchema,
  browserProviderCapabilities,
  browserProviderMethods,
  type BrowserContextInspectParams,
  type BrowserContextInspectResult,
  type BrowserPageProbeParams,
  type BrowserPageProbeResult,
  type BrowserProviderIdentity,
} from '@local-text-assistant/protocols/providers/browser'
import type {
  BrowserPageProviderContract,
  ProviderCapability,
} from '@main/assistant/providers/types'

export class BrowserPageProvider implements BrowserPageProviderContract {
  readonly id: string
  readonly kind = 'browser-page' as const
  readonly capabilities: ReadonlySet<ProviderCapability>

  constructor(
    readonly endpointId: string,
    readonly connectionId: string,
    readonly identity: BrowserProviderIdentity,
    private readonly request: (method: string, params: unknown) => Promise<unknown>,
  ) {
    this.id = endpointId
    this.capabilities = new Set(identity.capabilities)
  }

  async probePage(params: BrowserPageProbeParams): Promise<BrowserPageProbeResult> {
    return browserPageProbeResultSchema.parse(
      await this.request(browserProviderCapabilities.probePage, params),
    )
  }

  async inspectBrowserContext(
    params: BrowserContextInspectParams,
  ): Promise<BrowserContextInspectResult> {
    return browserContextInspectResultSchema.parse(
      await this.request(browserProviderMethods.inspectContext, params),
    )
  }
}
