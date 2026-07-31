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
  browserInputActivityEventSchema,
  browserInputCommandEventSchema,
  browserInputInterceptActivateParamsSchema,
  browserInputInterceptActivateResultSchema,
  browserInputInterceptDeactivateParamsSchema,
  browserInputInterceptDeactivateResultSchema,
  browserInputInterceptionDismissedEventSchema,
  browserInputObserveParamsSchema,
  browserInputObserveStartResultSchema,
  browserInputObserveStopResultSchema,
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
  type BrowserInputInterceptActivateParams,
  type BrowserInputInterceptDeactivateParams,
  type BrowserProviderEventMessage,
} from '@local-text-assistant/protocols/providers/browser'
import { createHash } from 'node:crypto'
import type {
  CompletionActivity,
  CompletionCommand,
  CompletionInterceptionDismissed,
} from '@main/assistant/completion/ports'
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
  private readonly activityListeners = new Set<(activity: CompletionActivity) => void>()
  private readonly commandListeners = new Set<(command: CompletionCommand) => void>()
  private readonly dismissedListeners = new Set<
    (dismissed: CompletionInterceptionDismissed) => void
  >()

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

  async startInputObservation(observerId: string): Promise<boolean> {
    return browserInputObserveStartResultSchema.parse(
      await this.request(
        browserProviderMethods.startInputObservation,
        browserInputObserveParamsSchema.parse({ observerId }),
      ),
    ).started
  }

  async stopInputObservation(observerId: string): Promise<boolean> {
    return browserInputObserveStopResultSchema.parse(
      await this.request(
        browserProviderMethods.stopInputObservation,
        browserInputObserveParamsSchema.parse({ observerId }),
      ),
    ).stopped
  }

  async activateInputInterception(params: BrowserInputInterceptActivateParams): Promise<boolean> {
    return browserInputInterceptActivateResultSchema.parse(
      await this.request(
        browserProviderMethods.activateInputInterception,
        browserInputInterceptActivateParamsSchema.parse(params),
      ),
    ).active
  }

  async deactivateInputInterception(
    params: BrowserInputInterceptDeactivateParams,
  ): Promise<boolean> {
    return browserInputInterceptDeactivateResultSchema.parse(
      await this.request(
        browserProviderMethods.deactivateInputInterception,
        browserInputInterceptDeactivateParamsSchema.parse(params),
      ),
    ).deactivated
  }

  onInputActivity(listener: (activity: CompletionActivity) => void): () => void {
    this.activityListeners.add(listener)
    return () => this.activityListeners.delete(listener)
  }

  onInputCommandRequested(listener: (command: CompletionCommand) => void): () => void {
    this.commandListeners.add(listener)
    return () => this.commandListeners.delete(listener)
  }

  onInputInterceptionDismissed(
    listener: (dismissed: CompletionInterceptionDismissed) => void,
  ): () => void {
    this.dismissedListeners.add(listener)
    return () => this.dismissedListeners.delete(listener)
  }

  handleEvent(message: BrowserProviderEventMessage): boolean {
    if (message.method === browserProviderMethods.inputActivity) {
      const activity = browserInputActivityEventSchema.parse(message.params)
      for (const listener of this.activityListeners) {
        listener({
          sequence: activity.sequence,
          kind: activity.kind,
          occurredAt: activity.occurredAt,
        })
      }
      return true
    }
    if (message.method === browserProviderMethods.inputCommand) {
      const command = browserInputCommandEventSchema.parse(message.params)
      for (const listener of this.commandListeners) {
        listener(command)
      }
      return true
    }
    if (message.method === browserProviderMethods.inputInterceptionDismissed) {
      const dismissed = browserInputInterceptionDismissedEventSchema.parse(message.params)
      for (const listener of this.dismissedListeners) {
        listener(dismissed)
      }
      return true
    }
    return false
  }
}
