import { z } from 'zod'

import { browserProviderCapabilityListSchema } from './capabilities.ts'

export const browserProviderSchemaLimit = 32

export const browserProviderKindSchema = z.literal('browser-page')
export const browserFamilySchema = z.enum(['chromium', 'firefox'])
export const browserContextSchema = z.enum(['regular', 'incognito'])

export const browserProviderSchemaDescriptorSchema = z.strictObject({
  name: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z][a-z0-9]*(?:[-.][a-z][a-z0-9]*)*$/),
  version: z.number().int().positive(),
})

export const browserProviderSchemaListSchema = z
  .array(browserProviderSchemaDescriptorSchema)
  .max(browserProviderSchemaLimit)
  .superRefine((schemas, context) => {
    const descriptors = schemas.map(({ name, version }) => `${name}@${version}`)
    if (new Set(descriptors).size !== descriptors.length) {
      context.addIssue({
        code: 'custom',
        message: 'Browser provider schema descriptors must be unique.',
      })
    }
  })

export const browserProviderIdentitySchema = z.strictObject({
  providerKind: browserProviderKindSchema,
  instanceId: z.string().uuid(),
  sessionId: z.string().uuid(),
  browser: z.strictObject({
    family: browserFamilySchema,
    version: z.string().min(1).max(64),
  }),
  context: browserContextSchema,
  schemas: browserProviderSchemaListSchema,
  capabilities: browserProviderCapabilityListSchema,
})

export type BrowserProviderKind = z.infer<typeof browserProviderKindSchema>
export type BrowserFamily = z.infer<typeof browserFamilySchema>
export type BrowserContext = z.infer<typeof browserContextSchema>
export type BrowserProviderSchemaDescriptor = z.infer<typeof browserProviderSchemaDescriptorSchema>
export type BrowserProviderIdentity = z.infer<typeof browserProviderIdentitySchema>
