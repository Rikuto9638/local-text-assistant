import path from 'node:path'
import { FoundryLocalManager, type IModel } from 'foundry-local-sdk'
import {
  ModelNotLoadedError,
  type ChatMessage,
  type GenerationEvent,
  type GenerationFinishReason,
  type LoadedTextModel,
} from '@main/assistant/inference/generation'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogItem,
  ModelCatalogSnapshot,
  ModelCatalogVariant,
  ModelDownloadSnapshot,
  ModelTarget,
} from '@shared/contracts/models'
import type { InferenceParameters } from '@shared/contracts/settings'
import { getModelThinkingCapability } from '@shared/model-thinking'
import {
  FoundryConfigurationError,
  FoundryModelAlreadyLoadedError,
  FoundryModelNotCachedError,
} from './errors'
import { preloadWindowsCudaRuntime } from './windows-cuda-runtime'

type SnapshotListener<T> = (snapshot: T) => void

type RefreshableCatalog = FoundryLocalManager['catalog'] & {
  refresh?: () => Promise<void> | void
  invalidateCache?: () => void
}

type ChatCompletionChunk = {
  choices?: Array<{
    delta?: { content?: unknown }
    finish_reason?: unknown
  }>
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function cloneCatalogSnapshot(snapshot: ModelCatalogSnapshot): ModelCatalogSnapshot {
  return {
    ...snapshot,
    models: snapshot.models.map((model) => ({
      ...model,
      variants: model.variants.map((variant) => ({ ...variant })),
    })),
  }
}

function cloneRuntimeSnapshot(snapshot: FoundryRuntimeSnapshot): FoundryRuntimeSnapshot {
  return { ...snapshot }
}

function cloneDownloadSnapshot(snapshot: ModelDownloadSnapshot): ModelDownloadSnapshot {
  return {
    ...snapshot,
    target: snapshot.target ? { ...snapshot.target } : null,
  }
}

function normalizeTarget(target: ModelTarget): ModelTarget {
  const modelId = target.modelId.trim()
  const variantId = target.variantId?.trim() || null

  if (!modelId) {
    throw new FoundryConfigurationError('modelId must be a non-empty string.')
  }

  return { modelId, variantId }
}

function targetsMatch(left: ModelTarget | null, right: ModelTarget): boolean {
  return left?.modelId === right.modelId && left.variantId === right.variantId
}

function positiveInteger(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

function finishReason(value: unknown): GenerationFinishReason {
  if (value === 'stop' || value === 'length') {
    return value
  }
  return 'unknown'
}

function uniqueVariants(model: IModel): IModel[] {
  const variants = model.variants.length > 0 ? model.variants : [model]
  const seen = new Set<string>()
  return variants.filter((variant) => {
    if (seen.has(variant.id)) {
      return false
    }
    seen.add(variant.id)
    return true
  })
}

export class FoundryService {
  private manager: FoundryLocalManager | null = null
  private managerPromise: Promise<FoundryLocalManager> | null = null
  private executionProviderSetup: Promise<void> | null = null
  private loadedModel: IModel | null = null
  private operationQueue: Promise<void> = Promise.resolve()
  private modelReservation: Promise<void> = Promise.resolve()
  private refreshPromise: Promise<ModelCatalogSnapshot> | null = null
  private downloadPromise: Promise<void> | null = null
  private activeDownloadController: AbortController | null = null
  private catalogListeners = new Set<SnapshotListener<ModelCatalogSnapshot>>()
  private runtimeListeners = new Set<SnapshotListener<FoundryRuntimeSnapshot>>()
  private downloadListeners = new Set<SnapshotListener<ModelDownloadSnapshot>>()

  private catalogSnapshot: ModelCatalogSnapshot = {
    status: 'idle',
    models: [],
    refreshedAt: null,
    error: null,
  }

  private runtimeSnapshot: FoundryRuntimeSnapshot
  private downloadSnapshot: ModelDownloadSnapshot = {
    status: 'idle',
    target: null,
    progress: null,
    error: null,
  }

  private readonly modelCacheDirectory: string
  private readonly defaultModelCacheDirectory: string

  constructor(
    private readonly appDataDirectory: string,
    configuredModelCacheDirectory: string | null,
  ) {
    if (!appDataDirectory.trim() || !path.isAbsolute(appDataDirectory)) {
      throw new FoundryConfigurationError('The Foundry data directory must be an absolute path.')
    }

    this.defaultModelCacheDirectory = path.join(this.appDataDirectory, 'foundry', 'cache', 'models')
    this.modelCacheDirectory = path.normalize(
      configuredModelCacheDirectory ?? this.defaultModelCacheDirectory,
    )
    if (!path.isAbsolute(this.modelCacheDirectory)) {
      throw new FoundryConfigurationError('The model cache directory must be an absolute path.')
    }

    this.runtimeSnapshot = {
      status: 'idle',
      operation: 'none',
      executionProviderStatus: 'idle',
      executionProviderName: null,
      executionProviderIndex: null,
      executionProviderTotal: null,
      executionProviderProgress: null,
      executionProviderError: null,
      appDataDirectory,
      modelCacheDirectory: this.modelCacheDirectory,
      defaultModelCacheDirectory: this.defaultModelCacheDirectory,
      loadedModelId: null,
      loadedVariantId: null,
      error: null,
    }
  }

  getCatalogSnapshot(): ModelCatalogSnapshot {
    return cloneCatalogSnapshot(this.catalogSnapshot)
  }

  getRuntimeSnapshot(): FoundryRuntimeSnapshot {
    return cloneRuntimeSnapshot(this.runtimeSnapshot)
  }

  getDownloadSnapshot(): ModelDownloadSnapshot {
    return cloneDownloadSnapshot(this.downloadSnapshot)
  }

  getLoadedModel(): LoadedTextModel | null {
    const model = this.loadedModel
    if (!model) {
      return null
    }

    return {
      modelId: model.alias,
      variantId: model.id,
      contextLength: positiveInteger(model.contextLength ?? model.info.contextLength),
      maxOutputTokens: positiveInteger(model.info.maxOutputTokens),
    }
  }

  async *generate(
    messages: ChatMessage[],
    parameters: InferenceParameters,
    signal: AbortSignal,
  ): AsyncGenerator<GenerationEvent> {
    if (signal.aborted) {
      yield { type: 'finish', reason: 'cancelled' }
      return
    }

    const release = await this.reserveGeneration(signal)
    if (!release) {
      yield { type: 'finish', reason: 'cancelled' }
      return
    }
    let stream: AsyncIterator<ChatCompletionChunk> | null = null
    let streamEnded = false

    try {
      if (signal.aborted) {
        yield { type: 'finish', reason: 'cancelled' }
        return
      }

      const model = this.loadedModel
      if (!model) {
        throw new ModelNotLoadedError()
      }

      const client = model.createChatClient()
      client.settings.temperature = parameters.temperature
      client.settings.topP = parameters.topP
      client.settings.topK = parameters.topK
      client.settings.maxTokens = Math.min(
        parameters.maxTokens,
        positiveInteger(model.info.maxOutputTokens) ?? parameters.maxTokens,
      )
      if (parameters.frequencyPenalty !== 0) {
        client.settings.frequencyPenalty = parameters.frequencyPenalty
      }
      if (parameters.presencePenalty !== 0) {
        client.settings.presencePenalty = parameters.presencePenalty
      }

      stream = client.completeStreamingChat(messages)[Symbol.asyncIterator]()
      while (true) {
        const chunk = await stream.next()
        if (chunk.done) {
          streamEnded = true
          yield { type: 'finish', reason: 'unknown' }
          return
        }
        if (signal.aborted) {
          yield { type: 'finish', reason: 'cancelled' }
          return
        }

        const choice = chunk.value.choices?.[0]
        const content = choice?.delta?.content
        if (typeof content === 'string' && content.length > 0) {
          yield { type: 'text', text: content }
        }
        if (choice?.finish_reason !== undefined && choice.finish_reason !== null) {
          yield { type: 'finish', reason: finishReason(choice.finish_reason) }
          return
        }
      }
    } finally {
      if (stream && !streamEnded) {
        void this.drainGeneration(stream).finally(release)
      } else {
        release()
      }
    }
  }

  private reserveModel(): Promise<() => void> {
    const previous = this.modelReservation
    let release = (): void => undefined
    this.modelReservation = new Promise<void>((resolve) => {
      release = resolve
    })
    return previous.then(() => release)
  }

  private async reserveGeneration(signal: AbortSignal): Promise<(() => void) | null> {
    const reservation = this.reserveModel()
    if (signal.aborted) {
      void reservation.then((release) => release())
      return null
    }

    let onAbort = (): void => undefined
    const cancelled = new Promise<null>((resolve) => {
      onAbort = () => resolve(null)
      signal.addEventListener('abort', onAbort, { once: true })
    })
    const release = await Promise.race([reservation, cancelled])
    signal.removeEventListener('abort', onAbort)
    if (!release) {
      void reservation.then((queuedRelease) => queuedRelease())
    }
    return release
  }

  private async drainGeneration(stream: AsyncIterator<ChatCompletionChunk>): Promise<void> {
    try {
      while (!(await stream.next()).done) {
        // Foundry cannot cancel native generation, so consume the abandoned stream to completion.
      }
    } catch (error) {
      console.error('Could not finish a cancelled model generation.', error)
      this.setRuntimeError(error)
    }
  }

  subscribeCatalog(listener: SnapshotListener<ModelCatalogSnapshot>): () => void {
    this.catalogListeners.add(listener)
    return () => this.catalogListeners.delete(listener)
  }

  subscribeRuntime(listener: SnapshotListener<FoundryRuntimeSnapshot>): () => void {
    this.runtimeListeners.add(listener)
    return () => this.runtimeListeners.delete(listener)
  }

  subscribeDownload(listener: SnapshotListener<ModelDownloadSnapshot>): () => void {
    this.downloadListeners.add(listener)
    return () => this.downloadListeners.delete(listener)
  }

  prepareExecutionProviders(): Promise<void> {
    return this.enqueue(async () => {
      const manager = await this.ensureManager()
      await this.ensureExecutionProviders(manager)
    })
  }

  refreshCatalog(): Promise<ModelCatalogSnapshot> {
    if (this.refreshPromise) {
      return this.refreshPromise
    }

    const operation = this.enqueue(async () => {
      this.setCatalogSnapshot({ ...this.catalogSnapshot, status: 'refreshing', error: null })

      try {
        const manager = await this.ensureManager()
        await this.forceCatalogRefresh(manager)
        const snapshot = await this.collectCatalogSnapshot(manager)
        this.setCatalogSnapshot(snapshot)
        return this.getCatalogSnapshot()
      } catch (error) {
        this.setCatalogSnapshot({
          ...this.catalogSnapshot,
          status: 'error',
          error: getErrorMessage(error),
        })
        throw error
      }
    })

    const wrappedOperation = operation.finally(() => {
      this.refreshPromise = null
    })
    this.refreshPromise = wrappedOperation
    return wrappedOperation
  }

  downloadModel(target: ModelTarget): Promise<void> {
    const normalizedTarget = normalizeTarget(target)
    if (this.downloadPromise) {
      return Promise.reject(new Error('A model download is already in progress.'))
    }

    const controller = new AbortController()
    this.activeDownloadController = controller
    this.setDownloadSnapshot({
      status: 'preparing',
      target: normalizedTarget,
      progress: null,
      error: null,
    })

    const operation = this.enqueue(async () => {
      this.patchRuntime({
        status: this.getRestingStatus(),
        operation: 'preparing',
        error: null,
      })

      try {
        const manager = await this.ensureManager()
        await this.ensureExecutionProviders(manager)
        const model = await this.resolveTarget(manager, normalizedTarget, false)

        this.patchRuntime({ operation: 'downloading' })
        this.setDownloadSnapshot({
          status: 'downloading',
          target: normalizedTarget,
          progress: 0,
          error: null,
        })
        await model.download((progress) => {
          if (!Number.isFinite(progress)) {
            return
          }
          this.setDownloadSnapshot({
            status: 'downloading',
            target: normalizedTarget,
            progress: Math.min(100, Math.max(0, progress)),
            error: null,
          })
        }, controller.signal)

        this.patchRuntime({ status: this.getRestingStatus(), operation: 'none', error: null })
        this.setDownloadSnapshot({
          status: 'completed',
          target: normalizedTarget,
          progress: 100,
          error: null,
        })
        this.setCatalogSnapshot(await this.collectCatalogSnapshot(manager))
      } catch (error) {
        if (controller.signal.aborted) {
          this.patchRuntime({ status: this.getRestingStatus(), operation: 'none', error: null })
          this.setDownloadSnapshot({
            status: 'cancelled',
            target: normalizedTarget,
            progress: this.downloadSnapshot.progress,
            error: null,
          })
          if (this.manager) {
            this.setCatalogSnapshot(await this.collectCatalogSnapshot(this.manager))
          }
          return
        }

        const message = getErrorMessage(error)
        this.setDownloadSnapshot({
          status: 'error',
          target: normalizedTarget,
          progress: this.downloadSnapshot.progress,
          error: message,
        })
        this.setRuntimeError(error)
        throw error
      }
    })

    const wrappedOperation = operation.finally(() => {
      if (this.activeDownloadController === controller) {
        this.activeDownloadController = null
      }
      if (this.downloadPromise === wrappedOperation) {
        this.downloadPromise = null
      }
    })
    this.downloadPromise = wrappedOperation
    return wrappedOperation
  }

  cancelDownload(): void {
    this.activeDownloadController?.abort()
  }

  loadModel(target: ModelTarget): Promise<void> {
    const normalizedTarget = normalizeTarget(target)
    const reservation = this.reserveModel()

    return this.enqueue(async () => {
      const release = await reservation
      try {
        if (
          this.loadedModel &&
          this.runtimeSnapshot.loadedModelId === normalizedTarget.modelId &&
          (normalizedTarget.variantId === null ||
            this.runtimeSnapshot.loadedVariantId === normalizedTarget.variantId)
        ) {
          return
        }

        if (this.loadedModel) {
          throw new FoundryModelAlreadyLoadedError()
        }

        this.patchRuntime({
          status: this.getRestingStatus(),
          operation: 'preparing',
          error: null,
        })

        const manager = await this.ensureManager()
        await this.ensureExecutionProviders(manager)
        const model = await this.resolveTarget(manager, normalizedTarget, true)

        this.patchRuntime({ operation: 'loading' })
        if (!(await model.isLoaded())) {
          await model.load()
        }

        this.loadedModel = model
        this.patchRuntime({
          status: 'ready',
          operation: 'none',
          loadedModelId: model.alias,
          loadedVariantId: model.id,
          error: null,
        })
        this.setCatalogSnapshot(await this.collectCatalogSnapshot(manager))
      } catch (error) {
        this.setRuntimeError(error)
        throw error
      } finally {
        release()
      }
    })
  }

  unloadModel(): Promise<void> {
    const reservation = this.reserveModel()

    return this.enqueue(async () => {
      const release = await reservation
      try {
        if (!this.loadedModel) {
          return
        }

        this.patchRuntime({ operation: 'unloading', error: null })

        const model = this.loadedModel
        if (await model.isLoaded()) {
          await model.unload()
        }
        this.loadedModel = null
        this.patchRuntime({
          status: 'idle',
          operation: 'none',
          loadedModelId: null,
          loadedVariantId: null,
          error: null,
        })

        if (this.manager) {
          this.setCatalogSnapshot(await this.collectCatalogSnapshot(this.manager))
        }
      } catch (error) {
        this.setRuntimeError(error)
        throw error
      } finally {
        release()
      }
    })
  }

  removeCachedModel(target: ModelTarget): Promise<void> {
    const normalizedTarget = normalizeTarget(target)
    if (this.downloadPromise || this.runtimeSnapshot.operation !== 'none') {
      return Promise.reject(
        new Error('The model cache cannot be changed during another operation.'),
      )
    }
    if (
      this.runtimeSnapshot.loadedModelId === normalizedTarget.modelId &&
      (normalizedTarget.variantId === null ||
        this.runtimeSnapshot.loadedVariantId === normalizedTarget.variantId)
    ) {
      return Promise.reject(new Error('Unload the model before removing it from the cache.'))
    }

    return this.enqueue(async () => {
      this.patchRuntime({ operation: 'removing', error: null })

      try {
        const manager = await this.ensureManager()
        const model = await this.resolveTarget(manager, normalizedTarget, true)
        if (await model.isLoaded()) {
          throw new Error('Unload the model before removing it from the cache.')
        }
        if (targetsMatch(this.downloadSnapshot.target, normalizedTarget) && this.downloadPromise) {
          throw new Error('Cancel the model download before removing it from the cache.')
        }

        model.removeFromCache()
        this.patchRuntime({ status: this.getRestingStatus(), operation: 'none', error: null })
        this.setCatalogSnapshot(await this.collectCatalogSnapshot(manager))
      } catch (error) {
        this.setRuntimeError(error)
        throw error
      }
    })
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.operationQueue.then(operation)
    this.operationQueue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  private ensureManager(): Promise<FoundryLocalManager> {
    if (this.manager) {
      return Promise.resolve(this.manager)
    }
    if (this.managerPromise) {
      return this.managerPromise
    }

    const operation = Promise.resolve().then(async () => {
      const foundryDataDirectory = path.join(this.appDataDirectory, 'foundry')
      const manager = await FoundryLocalManager.createAsync({
        appName: 'local-text-assistant',
        appDataDir: foundryDataDirectory,
        logLevel: 'info',
        modelCacheDir: this.modelCacheDirectory,
      })
      this.manager = manager
      return manager
    })

    const managerPromise = operation
      .catch((error) => {
        this.manager = null
        throw error
      })
      .finally(() => {
        this.managerPromise = null
      })

    this.managerPromise = managerPromise
    return managerPromise
  }

  private ensureExecutionProviders(manager: FoundryLocalManager): Promise<void> {
    if (this.executionProviderSetup) {
      return this.executionProviderSetup
    }

    const executionProviderTotal = manager.discoverEps().length
    let executionProviderIndex = 0
    let currentExecutionProvider: string | null = null
    let previousProgress: number | null = null

    this.patchRuntime({
      executionProviderStatus: 'preparing',
      executionProviderName: null,
      executionProviderIndex: null,
      executionProviderTotal,
      executionProviderProgress: null,
      executionProviderError: null,
    })

    const operation = manager
      .downloadAndRegisterEps((epName, percent) => {
        if (
          epName !== currentExecutionProvider ||
          (previousProgress !== null && percent < previousProgress)
        ) {
          executionProviderIndex += 1
          currentExecutionProvider = epName
        }
        previousProgress = percent

        this.patchRuntime({
          executionProviderStatus: 'downloading',
          executionProviderName: epName,
          executionProviderIndex,
          executionProviderTotal,
          executionProviderProgress: percent,
          executionProviderError: null,
        })
      })
      .then(() => {
        preloadWindowsCudaRuntime(path.join(this.appDataDirectory, 'foundry'))
        this.patchRuntime({
          executionProviderStatus: 'ready',
          executionProviderName: null,
          executionProviderIndex: null,
          executionProviderTotal,
          executionProviderProgress: null,
          executionProviderError: null,
        })
      })
      .catch((error) => {
        this.executionProviderSetup = null
        this.patchRuntime({
          executionProviderStatus: 'error',
          executionProviderName: null,
          executionProviderIndex: null,
          executionProviderTotal,
          executionProviderProgress: null,
          executionProviderError: getErrorMessage(error),
        })
        throw error
      })
    this.executionProviderSetup = operation
    return operation
  }

  private async forceCatalogRefresh(manager: FoundryLocalManager): Promise<void> {
    const catalog = manager.catalog as RefreshableCatalog

    if (typeof catalog.refresh === 'function') {
      await catalog.refresh.call(catalog)
      return
    }

    if (typeof catalog.invalidateCache === 'function') {
      catalog.invalidateCache.call(catalog)
    }
  }

  private async collectCatalogSnapshot(
    manager: FoundryLocalManager,
  ): Promise<ModelCatalogSnapshot> {
    const models = await manager.catalog.getModels()
    const [cachedModels, loadedModels] = await Promise.all([
      manager.catalog.getCachedModels(),
      manager.catalog.getLoadedModels(),
    ])
    const cachedIds = new Set(cachedModels.map((model) => model.id))
    const loadedIds = new Set(loadedModels.map((model) => model.id))

    const serializedModels = models
      .map((model) => this.serializeCatalogModel(model, cachedIds, loadedIds))
      .sort((left, right) => left.displayName.localeCompare(right.displayName))

    return {
      status: 'ready',
      models: serializedModels,
      refreshedAt: new Date().toISOString(),
      error: null,
    }
  }

  private serializeCatalogModel(
    model: IModel,
    cachedIds: ReadonlySet<string>,
    loadedIds: ReadonlySet<string>,
  ): ModelCatalogItem {
    const variants = uniqueVariants(model).map((variant) =>
      this.serializeCatalogVariant(variant, cachedIds, loadedIds),
    )
    const info = model.info

    return {
      modelId: model.alias,
      alias: model.alias,
      displayName: model.alias,
      publisher: info.publisher ?? null,
      task: info.task ?? null,
      variants,
    }
  }

  private serializeCatalogVariant(
    model: IModel,
    cachedIds: ReadonlySet<string>,
    loadedIds: ReadonlySet<string>,
  ): ModelCatalogVariant {
    const info = model.info

    return {
      variantId: model.id,
      displayName: info.displayName ?? info.name ?? model.id,
      version: info.version,
      cached: cachedIds.has(model.id) || model.isCached,
      loaded: loadedIds.has(model.id),
      task: info.task ?? null,
      deviceType: info.runtime?.deviceType ?? null,
      executionProvider: info.runtime?.executionProvider ?? null,
      fileSizeMb: info.fileSizeMb ?? null,
      contextLength: positiveInteger(model.contextLength ?? info.contextLength),
      maxOutputTokens: positiveInteger(info.maxOutputTokens),
      supportsToolCalling: info.supportsToolCalling ?? null,
      thinkingCapability: getModelThinkingCapability(model.alias),
    }
  }

  private async resolveTarget(
    manager: FoundryLocalManager,
    target: ModelTarget,
    requireCached: boolean,
  ): Promise<IModel> {
    const baseModel = await manager.catalog.getModel(target.modelId)

    if (target.variantId) {
      const variant = await manager.catalog.getModelVariant(target.variantId)
      if (variant.alias !== baseModel.alias) {
        throw new FoundryConfigurationError(
          `Model variant '${target.variantId}' does not belong to '${target.modelId}'.`,
        )
      }
      if (requireCached && !variant.isCached) {
        throw new FoundryModelNotCachedError(target.modelId, target.variantId)
      }
      return variant
    }

    if (!requireCached) {
      return baseModel
    }

    const cachedIds = new Set((await manager.catalog.getCachedModels()).map((model) => model.id))
    const cachedVariant = uniqueVariants(baseModel).find(
      (variant) => cachedIds.has(variant.id) || variant.isCached,
    )

    if (!cachedVariant) {
      throw new FoundryModelNotCachedError(target.modelId, null)
    }

    return cachedVariant
  }

  private setCatalogSnapshot(snapshot: ModelCatalogSnapshot): void {
    this.catalogSnapshot = cloneCatalogSnapshot(snapshot)
    const safeSnapshot = this.getCatalogSnapshot()
    for (const listener of this.catalogListeners) {
      try {
        listener(safeSnapshot)
      } catch (error) {
        console.error('Foundry catalog listener failed.', error)
      }
    }
  }

  private patchRuntime(patch: Partial<FoundryRuntimeSnapshot>): void {
    this.runtimeSnapshot = { ...this.runtimeSnapshot, ...patch }
    const safeSnapshot = this.getRuntimeSnapshot()
    for (const listener of this.runtimeListeners) {
      try {
        listener(safeSnapshot)
      } catch (error) {
        console.error('Foundry runtime listener failed.', error)
      }
    }
  }

  private setDownloadSnapshot(snapshot: ModelDownloadSnapshot): void {
    this.downloadSnapshot = cloneDownloadSnapshot(snapshot)
    const safeSnapshot = this.getDownloadSnapshot()
    for (const listener of this.downloadListeners) {
      try {
        listener(safeSnapshot)
      } catch (error) {
        console.error('Foundry download listener failed.', error)
      }
    }
  }

  private getRestingStatus(): FoundryRuntimeSnapshot['status'] {
    return this.loadedModel ? 'ready' : 'idle'
  }

  private setRuntimeError(error: unknown): void {
    this.patchRuntime({
      status: 'error',
      operation: 'none',
      error: getErrorMessage(error),
    })
  }
}
