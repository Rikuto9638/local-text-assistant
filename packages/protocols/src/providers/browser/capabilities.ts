import { z } from 'zod'

export const browserProviderCapabilityLimit = 64

export const browserProviderIdentifierSchema = z
  .string()
  .min(3)
  .max(64)
  .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/)

export const browserProviderCapabilitySchema = browserProviderIdentifierSchema

export const browserProviderCapabilities = {
  health: 'browser.health',
  probePage: 'browser.page.probe',
  inspectContext: 'context.inspect',
  provideGeometry: 'context.geometry',
  captureContext: 'context.capture',
  editContext: 'context.edit',
  captureCompletion: 'completion.capture',
  observeInput: 'input.observe',
  interceptInput: 'input.intercept',
} as const

export const browserProviderCapabilityListSchema = z
  .array(browserProviderCapabilitySchema)
  .max(browserProviderCapabilityLimit)
  .superRefine((capabilities, context) => {
    if (new Set(capabilities).size !== capabilities.length) {
      context.addIssue({
        code: 'custom',
        message: 'Browser provider capabilities must be unique.',
      })
    }
  })

export type BrowserProviderCapability = z.infer<typeof browserProviderCapabilitySchema>
