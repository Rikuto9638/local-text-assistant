import { getFoundryService } from '@main/foundry/instance'
import { InferenceService } from './service'

let inferenceService: InferenceService | undefined

export function initializeInferenceService(): InferenceService {
  if (!inferenceService) {
    inferenceService = new InferenceService(getFoundryService())
  }

  return inferenceService
}

export function getInferenceService(): InferenceService {
  if (!inferenceService) {
    throw new Error('InferenceService has not been initialized.')
  }

  return inferenceService
}
