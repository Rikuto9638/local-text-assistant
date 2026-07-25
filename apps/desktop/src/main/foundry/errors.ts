export class FoundryModelNotCachedError extends Error {
  constructor(modelId: string, variantId: string | null) {
    super(
      variantId
        ? `Model variant '${variantId}' is not cached.`
        : `No cached variant is available for model '${modelId}'.`,
    )
    this.name = 'FoundryModelNotCachedError'
  }
}

export class FoundryModelAlreadyLoadedError extends Error {
  constructor() {
    super('A different model is already loaded. Unload it before loading another model.')
    this.name = 'FoundryModelAlreadyLoadedError'
  }
}

export class FoundryModelNotLoadedError extends Error {
  constructor() {
    super('No model is loaded.')
    this.name = 'FoundryModelNotLoadedError'
  }
}

export class FoundryConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FoundryConfigurationError'
  }
}
