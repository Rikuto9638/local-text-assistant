import { z } from 'zod'

import { browserProviderProtocolErrorSchema } from './errors.ts'
import { browserProviderIdentitySchema } from './identity.ts'
import { browserProviderMethodSchema } from './methods.ts'

export const browserProviderProtocolVersion = 2
export const browserProviderTransportSchemaVersion = 1
export const browserProviderHeartbeatIntervalMs = 20_000
export const browserProviderMaxMessageBytes = 1024 * 1024

const protocolVersionSchema = z.literal(browserProviderProtocolVersion)
const transportSchemaVersionSchema = z.literal(browserProviderTransportSchemaVersion)
const correlationIdSchema = z.string().uuid()
const opaqueConnectionIdSchema = z.string().min(1).max(128)

export const browserProviderHelloMessageSchema = z.strictObject({
  type: z.literal('hello'),
  protocolVersion: protocolVersionSchema,
  transportSchemaVersion: transportSchemaVersionSchema,
  identity: browserProviderIdentitySchema,
})

export const browserProviderWelcomeMessageSchema = z.strictObject({
  type: z.literal('welcome'),
  protocolVersion: protocolVersionSchema,
  transportSchemaVersion: transportSchemaVersionSchema,
  endpointId: opaqueConnectionIdSchema,
  connectionId: opaqueConnectionIdSchema,
  heartbeatIntervalMs: z.literal(browserProviderHeartbeatIntervalMs),
  maxMessageBytes: z.literal(browserProviderMaxMessageBytes),
})

export const browserProviderRequestMessageSchema = z.strictObject({
  type: z.literal('request'),
  requestId: correlationIdSchema,
  method: browserProviderMethodSchema,
  params: z.unknown(),
})

export const browserProviderSuccessResponseMessageSchema = z.strictObject({
  type: z.literal('response'),
  requestId: correlationIdSchema,
  ok: z.literal(true),
  result: z.unknown(),
})

export const browserProviderErrorResponseMessageSchema = z.strictObject({
  type: z.literal('response'),
  requestId: correlationIdSchema,
  ok: z.literal(false),
  error: browserProviderProtocolErrorSchema,
})

export const browserProviderResponseMessageSchema = z.union([
  browserProviderSuccessResponseMessageSchema,
  browserProviderErrorResponseMessageSchema,
])

export const browserProviderEventMessageSchema = z.strictObject({
  type: z.literal('event'),
  eventId: correlationIdSchema,
  method: browserProviderMethodSchema,
  params: z.unknown(),
})

export const browserProviderPingMessageSchema = z.strictObject({
  type: z.literal('ping'),
  pingId: correlationIdSchema,
})

export const browserProviderPongMessageSchema = z.strictObject({
  type: z.literal('pong'),
  pingId: correlationIdSchema,
})

export const browserProviderEnvelopeSchema = z.union([
  browserProviderHelloMessageSchema,
  browserProviderWelcomeMessageSchema,
  browserProviderRequestMessageSchema,
  browserProviderResponseMessageSchema,
  browserProviderEventMessageSchema,
  browserProviderPingMessageSchema,
  browserProviderPongMessageSchema,
])

export function parseBrowserProviderEnvelope(input: unknown): BrowserProviderEnvelope {
  return browserProviderEnvelopeSchema.parse(input)
}

export function safeParseBrowserProviderEnvelope(input: unknown) {
  return browserProviderEnvelopeSchema.safeParse(input)
}

export type BrowserProviderHelloMessage = z.infer<typeof browserProviderHelloMessageSchema>
export type BrowserProviderWelcomeMessage = z.infer<typeof browserProviderWelcomeMessageSchema>
export type BrowserProviderRequestMessage = z.infer<typeof browserProviderRequestMessageSchema>
export type BrowserProviderSuccessResponseMessage = z.infer<
  typeof browserProviderSuccessResponseMessageSchema
>
export type BrowserProviderErrorResponseMessage = z.infer<
  typeof browserProviderErrorResponseMessageSchema
>
export type BrowserProviderResponseMessage = z.infer<typeof browserProviderResponseMessageSchema>
export type BrowserProviderEventMessage = z.infer<typeof browserProviderEventMessageSchema>
export type BrowserProviderPingMessage = z.infer<typeof browserProviderPingMessageSchema>
export type BrowserProviderPongMessage = z.infer<typeof browserProviderPongMessageSchema>
export type BrowserProviderEnvelope = z.infer<typeof browserProviderEnvelopeSchema>
