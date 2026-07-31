import {
  browserCaptureChunkResultSchema,
  browserCaptureManifestSchema,
  browserPageContextSchema,
  browserContextInspectResultSchema,
  browserPageProbeResultSchema,
  browserProviderCapabilities,
  browserProviderMethods,
  type BrowserContextInspectParams,
  type BrowserContextInspectResult,
  type BrowserPageProbeParams,
  type BrowserPageProbeResult,
  type BrowserProviderIdentity,
  type BrowserPageCaptureLimits,
  type BrowserPageCaptureParams,
  type BrowserPageContext,
} from '@local-text-assistant/protocols/providers/browser'
import { createHash } from 'node:crypto'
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
    private readonly captureLimits: () => BrowserPageCaptureLimits,
  ) {
    this.id = endpointId
    this.capabilities = new Set(identity.capabilities)
  }

  async probePage(params: BrowserPageProbeParams): Promise<BrowserPageProbeResult> {
    return browserPageProbeResultSchema.parse(
      await this.request(browserProviderCapabilities.probePage, params),
    )
  }

  async inspectContext(params: BrowserContextInspectParams): Promise<BrowserContextInspectResult> {
    return browserContextInspectResultSchema.parse(
      await this.request(browserProviderMethods.inspectContext, params),
    )
  }

  async captureContext(
    params: Omit<BrowserPageCaptureParams, 'limits'>,
  ): Promise<BrowserPageContext> {
    const manifest = browserCaptureManifestSchema.parse(
      await this.request(browserProviderMethods.captureContext, {
        ...params,
        limits: this.captureLimits(),
      }),
    )
    const chunks = Array.from({ length: manifest.chunkCount }) as Buffer[]
    let nextIndex = 0
    const pull = async (): Promise<void> => {
      while (nextIndex < manifest.chunkCount) {
        const index = nextIndex++
        const chunk = browserCaptureChunkResultSchema.parse(
          await this.request(browserProviderMethods.captureChunk, {
            transferId: manifest.transferId,
            index,
          }),
        )
        const bytes = Buffer.from(chunk.data, 'base64')
        if (
          chunk.transferId !== manifest.transferId ||
          chunk.index !== index ||
          chunk.chunkCount !== manifest.chunkCount ||
          chunk.byteLength !== bytes.length ||
          createHash('sha256').update(bytes).digest('hex') !== chunk.sha256
        ) {
          throw new Error('A browser page context chunk failed integrity validation.')
        }
        chunks[index] = bytes
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, manifest.chunkCount) }, () => pull()))
    const bytes = Buffer.concat(chunks)
    if (
      bytes.length !== manifest.byteLength ||
      createHash('sha256').update(bytes).digest('hex') !== manifest.sha256
    ) {
      throw new Error('The browser page context failed integrity validation.')
    }
    return browserPageContextSchema.parse(JSON.parse(bytes.toString('utf8')))
  }
}
