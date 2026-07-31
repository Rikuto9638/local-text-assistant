import { z } from 'zod'
import { browserInteractionTargetIdentitySchema } from './inspect.ts'
import {
  browserDocumentSchema,
  browserPageContextSchemaName,
  browserPageContextSchemaVersion,
  browserPageInteractionSchema,
} from './page-context.ts'

export const browserCaptureMessageType = 'browser-context-capture'
export const browserCaptureChunkMessageType = 'browser-context-chunk'
export const browserCaptureChunkPayloadBytes = 720 * 1024
export const browserCaptureTransferTtlMs = 60_000
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/)
const base64Schema = z
  .string()
  .min(1)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)

export const browserPageCaptureLimitsSchema = z.strictObject({
  maxBytes: z
    .number()
    .int()
    .min(1024 * 1024)
    .max(512 * 1024 * 1024)
    .nullable(),
  maxNodes: z.number().int().min(1000).max(1_000_000).nullable(),
})

export const browserPageCaptureParamsSchema = z.strictObject({
  activationId: z.string().uuid(),
  target: browserInteractionTargetIdentitySchema,
  limits: browserPageCaptureLimitsSchema,
})

export const browserCaptureManifestSchema = z.strictObject({
  transferId: z.string().uuid(),
  schema: z.literal(browserPageContextSchemaName),
  schemaVersion: z.literal(browserPageContextSchemaVersion),
  encoding: z.literal('base64'),
  byteLength: z.number().int().nonnegative(),
  chunkCount: z.number().int().positive(),
  sha256: sha256Schema,
})

export const browserCaptureChunkParamsSchema = z.strictObject({
  transferId: z.string().uuid(),
  index: z.number().int().nonnegative(),
})

export const browserCaptureChunkResultSchema = z.strictObject({
  transferId: z.string().uuid(),
  index: z.number().int().nonnegative(),
  chunkCount: z.number().int().positive(),
  byteLength: z.number().int().positive().max(browserCaptureChunkPayloadBytes),
  sha256: sha256Schema,
  data: base64Schema,
})

export const browserDocumentCaptureRequestSchema = z.strictObject({
  type: z.literal(browserCaptureMessageType),
  activationId: z.string().uuid(),
  documentId: z.string().min(1).max(128),
  frameId: z.number().int().nonnegative(),
  parentFrameId: z.number().int(),
  parentDocumentId: z.string().min(1).max(128).nullable(),
  expectedRevision: z.string().min(3).max(256).nullable(),
  includeInteraction: z.boolean(),
  maxNodes: z.number().int().nonnegative().nullable(),
})

export const browserDocumentCapturePayloadSchema = z.strictObject({
  document: browserDocumentSchema,
  pageMetadata: z.strictObject({
    title: z.string(),
    language: z.string(),
    description: z.string().nullable(),
    canonicalUrl: z.string().nullable(),
  }),
  interaction: browserPageInteractionSchema.nullable(),
  excluded: z.strictObject({
    password: z.number().int().nonnegative(),
    hidden: z.number().int().nonnegative(),
    nonContent: z.number().int().nonnegative(),
  }),
  nodeLimitReached: z.boolean(),
})

export const browserDocumentChunkRequestSchema = z.strictObject({
  type: z.literal(browserCaptureChunkMessageType),
  transferId: z.string().uuid(),
  index: z.number().int().nonnegative(),
})

export type BrowserPageCaptureLimits = z.infer<typeof browserPageCaptureLimitsSchema>
export type BrowserPageCaptureParams = z.infer<typeof browserPageCaptureParamsSchema>
export type BrowserCaptureManifest = z.infer<typeof browserCaptureManifestSchema>
export type BrowserCaptureChunkResult = z.infer<typeof browserCaptureChunkResultSchema>
export type BrowserDocumentCapturePayload = z.infer<typeof browserDocumentCapturePayloadSchema>
