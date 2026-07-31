import { z } from 'zod'

import { browserProviderCapabilities, browserProviderIdentifierSchema } from './capabilities.ts'

export const browserProviderMethodSchema = browserProviderIdentifierSchema

export const browserProviderMethods = {
  health: browserProviderCapabilities.health,
  probePage: browserProviderCapabilities.probePage,
  inspectContext: 'browser.context.inspect',
} as const

export type BrowserProviderMethod = z.infer<typeof browserProviderMethodSchema>
