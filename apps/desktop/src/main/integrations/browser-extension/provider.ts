import {
  browserCaptureChunkResultSchema,
  browserCaptureManifestSchema,
  browserPageContextSchema,
  browserContextInspectResultSchema,
  browserPageProbeResultSchema,
  browserEditApplyResultSchema,
  browserEditApplyParamsSchema,
  browserEditPrepareResultSchema,
  browserEditPrepareParamsSchema,
  browserEditReleaseResultSchema,
  browserEditReleaseParamsSchema,
  browserProviderCapabilities,
  browserProviderMethods,
  type BrowserContextInspectParams,
  type BrowserContextInspectResult,
  type BrowserPageProbeParams,
  type BrowserPageProbeResult,
  type BrowserProviderIdentity,
  type BrowserPageCaptureLimits,
  type BrowserPageContext,
  type BrowserEditApplyParams,
  type BrowserEditApplyResult,
  type BrowserEditPrepareParams,
  type BrowserEditPrepareResult,
  type BrowserEditReleaseParams,
  type BrowserEditReleaseResult,
} from '@local-text-assistant/protocols/providers/browser'
import { createHash } from 'node:crypto'
import type {
  BrowserCapture,
  BrowserCaptureTarget,
  BrowserProviderContract,
  ProviderCapability,
} from '@main/assistant/providers/types'

type CachedCapture = {
  snapshotId: string
  tabId: number
  documentId: string
  revision: string
  frameId: number
  limits: BrowserPageCaptureLimits
  context: BrowserPageContext
}

export class BrowserProvider implements BrowserProviderContract {
  readonly id: string
  readonly kind = 'browser-page' as const
  readonly capabilities: ReadonlySet<ProviderCapability>
  private cachedCapture: CachedCapture | null = null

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

  async captureContext(params: BrowserCaptureTarget): Promise<BrowserCapture> {
    const limits = this.captureLimits()
    const cached = this.cachedCapture
    if (
      cached &&
      cached.snapshotId === params.snapshotId &&
      cached.tabId === params.target.tabId &&
      cached.documentId === params.target.documentId &&
      cached.revision === params.target.revision &&
      cached.frameId === params.target.frameId &&
      cached.limits.maxBytes === limits.maxBytes &&
      cached.limits.maxNodes === limits.maxNodes
    ) {
      return { context: cached.context, source: 'cache' }
    }

    const { snapshotId, ...captureParams } = params
    const manifest = browserCaptureManifestSchema.parse(
      await this.request(browserProviderMethods.captureContext, {
        ...captureParams,
        limits,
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
    const context = browserPageContextSchema.parse(JSON.parse(bytes.toString('utf8')))
    this.cachedCapture = {
      snapshotId,
      tabId: params.target.tabId,
      documentId: params.target.documentId,
      revision: params.target.revision,
      frameId: params.target.frameId,
      limits,
      context,
    }
    return { context, source: 'captured' }
  }

  async prepareEdit(params: BrowserEditPrepareParams): Promise<BrowserEditPrepareResult> {
    return browserEditPrepareResultSchema.parse(
      await this.request(
        browserProviderMethods.prepareEdit,
        browserEditPrepareParamsSchema.parse(params),
      ),
    )
  }

  async applyEdit(params: BrowserEditApplyParams): Promise<BrowserEditApplyResult> {
    return browserEditApplyResultSchema.parse(
      await this.request(
        browserProviderMethods.applyEdit,
        browserEditApplyParamsSchema.parse(params),
      ),
    )
  }

  async releaseEdit(params: BrowserEditReleaseParams): Promise<BrowserEditReleaseResult> {
    return browserEditReleaseResultSchema.parse(
      await this.request(
        browserProviderMethods.releaseEdit,
        browserEditReleaseParamsSchema.parse(params),
      ),
    )
  }
}
