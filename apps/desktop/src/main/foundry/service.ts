import path from 'node:path'
import { FoundryLocalManager, type IModel } from 'foundry-local-sdk'
import type { ChatMessage, LoadedModelTarget } from '@main/assistant/inference/ports'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogItem,
  ModelCatalogSnapshot,
  ModelCatalogVariant,
  ModelDownloadSnapshot,
  ModelTarget,
} from '@shared/contracts/models'
import type { InferenceParameters } from '@shared/contracts/settings'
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

type ChatCompletionChunk = {
  choices?: Array<{ delta?: { content?: unknown } }>
}

/** Reads a cancelled generation to the end so the model becomes free again. */
async function drainStream(stream: AsyncIterator<unknown>): Promise<void> {
  try {
    while (!(await stream.next()).done) {
      // The remaining chunks belong to a generation nobody is waiting for any more.
    }
  } catch (error) {
    console.error('Could not finish a cancelled generation.', error)
  }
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
  private executionProvidersPromise: Promise<void> | null = null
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

  getLoadedTarget(): LoadedModelTarget | null {
    const { loadedModelId, loadedVariantId } = this.runtimeSnapshot
    return loadedModelId && loadedVariantId
      ? { modelId: loadedModelId, variantId: loadedVariantId }
      : null
  }

  async *generateText(
    messages: ChatMessage[],
    parameters: InferenceParameters,
    signal: AbortSignal,
  ): AsyncGenerator<string> {
    const release = await this.reserveModel()
    // Everything past the reservation runs inside the try, so a throw on the way to the stream
    // still releases the model. Leaking it would stall every later generation, load and unload.
    let stream: AsyncIterator<ChatCompletionChunk> | null = null
    try {
      const model = this.loadedModel
      if (!model || signal.aborted) {
        return
      }

      const client = model.createChatClient()
      client.settings.temperature = parameters.temperature
      client.settings.topP = parameters.topP
      client.settings.topK = parameters.topK
      client.settings.maxTokens = parameters.maxTokens
      // Despite the OpenAI name, Foundry Local treats this as a repetition penalty where 1 is
      // neutral. Sending the OpenAI-neutral 0 makes every model emit one repeated token.
      client.settings.frequencyPenalty = parameters.repetitionPenalty
      client.settings.presencePenalty = parameters.presencePenalty

      // Iterated by hand rather than with `for await` so that abandoning the generator does not
      // close the stream: the caller has to be able to walk away while the model finishes.
      stream = client.completeStreamingChat(messages)[Symbol.asyncIterator]()
      while (true) {
        const chunk = await stream.next()
        if (chunk.done || signal.aborted) {
          break
        }
        const delta = chunk.value?.choices?.[0]?.delta?.content
        if (typeof delta === 'string' && delta.length > 0) {
          yield delta
        }
      }
    } finally {
      // Foundry Local has no way to stop a running generation, so the model stays reserved until
      // the native stream ends on its own. Releasing here would let the next request overlap it.
      if (stream) {
        void drainStream(stream).finally(release)
      } else {
        release()
      }
    }
  }

  /**
   * Reserves the loaded model until the returned callback runs. Generating and loading or
   * unloading must never overlap, because there is a single model instance behind them.
   */
  private reserveModel(): Promise<() => void> {
    const previous = this.modelReservation
    let release = (): void => undefined
    this.modelReservation = new Promise<void>((resolve) => {
      release = resolve
    })
    return previous.then(() => release)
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

    return this.enqueue(async () => {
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

      const release = await this.reserveModel()
      try {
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
    return this.enqueue(async () => {
      if (!this.loadedModel) {
        return
      }

      this.patchRuntime({ operation: 'unloading', error: null })

      const release = await this.reserveModel()
      const model = this.loadedModel
      try {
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
    if (this.executionProvidersPromise) {
      return this.executionProvidersPromise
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

    const executionProvidersPromise = manager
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
        this.executionProvidersPromise = null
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
    this.executionProvidersPromise = executionProvidersPromise
    return executionProvidersPromise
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
      contextLength: info.contextLength ?? null,
      supportsToolCalling: info.supportsToolCalling ?? null,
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
