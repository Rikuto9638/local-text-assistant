import { z } from 'zod'

export const browserProviderProtocolErrorCodes = [
  'protocol-version-unsupported',
  'schema-version-unsupported',
  'malformed-message',
  'capability-not-declared',
  'method-not-found',
  'invalid-params',
  'request-failed',
  'internal-error',
] as const

export const browserProviderProtocolErrorCodeSchema = z.enum(browserProviderProtocolErrorCodes)

export const browserProviderProtocolErrorSchema = z.strictObject({
  code: browserProviderProtocolErrorCodeSchema,
  message: z.string().min(1).max(1024),
  data: z.unknown().optional(),
})

export type BrowserProviderProtocolErrorCode = z.infer<
  typeof browserProviderProtocolErrorCodeSchema
>
export type BrowserProviderProtocolError = z.infer<typeof browserProviderProtocolErrorSchema>
