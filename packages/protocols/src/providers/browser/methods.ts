import { z } from 'zod'

import { browserProviderCapabilities, browserProviderIdentifierSchema } from './capabilities.ts'

export const browserProviderMethodSchema = browserProviderIdentifierSchema

export const browserProviderMethods = {
  health: browserProviderCapabilities.health,
  probePage: browserProviderCapabilities.probePage,
  inspectContext: 'browser.context.inspect',
  captureContext: 'browser.context.capture',
  captureChunk: 'browser.context.chunk',
  prepareEdit: 'browser.edit.prepare',
  applyEdit: 'browser.edit.apply',
  releaseEdit: 'browser.edit.release',
} as const

export type BrowserProviderMethod = z.infer<typeof browserProviderMethodSchema>
