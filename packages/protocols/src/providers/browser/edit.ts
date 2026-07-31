import { z } from 'zod'

import { browserInteractionTargetIdentitySchema } from './inspect.ts'
import { browserDocumentIdSchema, browserDocumentRevisionSchema } from './probe.ts'

export const browserEditPrepareMessageType = 'browser-edit-prepare'
export const browserEditApplyMessageType = 'browser-edit-apply'
export const browserEditReleaseMessageType = 'browser-edit-release'
export const browserEditTextMaxBytes = 720 * 1024

export const browserEditOperationSchema = z.enum([
  'replaceSelection',
  'replaceInput',
  'insertAtCaret',
])

export const browserEditErrorCodeSchema = z.enum([
  'target-invalid',
  'unsupported',
  'rejected',
  'failed',
])

const editFailureSchema = z.strictObject({
  ok: z.literal(false),
  error: z.strictObject({
    code: browserEditErrorCodeSchema,
    message: z.string().min(1).max(1024),
  }),
})

export const browserEditPrepareParamsSchema = z.strictObject({
  activationId: z.string().uuid(),
  target: browserInteractionTargetIdentitySchema,
  operation: browserEditOperationSchema,
})

export const browserEditPrepareResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    targetToken: z.string().uuid(),
  }),
  editFailureSchema,
])

export const browserEditApplyParamsSchema = z.strictObject({
  targetToken: z.string().uuid(),
  text: z.string().superRefine((text, context) => {
    if (new TextEncoder().encode(text).byteLength > browserEditTextMaxBytes) {
      context.addIssue({
        code: 'custom',
        message: `Edit text must not exceed ${browserEditTextMaxBytes} UTF-8 bytes.`,
      })
    }
  }),
})

export const browserEditApplyResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true) }),
  editFailureSchema,
])

export const browserEditReleaseParamsSchema = z.strictObject({
  targetToken: z.string().uuid(),
})

export const browserEditReleaseResultSchema = z.strictObject({
  released: z.boolean(),
})

export const browserEditPrepareContentRequestSchema = z.strictObject({
  type: z.literal(browserEditPrepareMessageType),
  activationId: z.string().uuid(),
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  operation: browserEditOperationSchema,
})

export const browserEditApplyContentRequestSchema = z.strictObject({
  type: z.literal(browserEditApplyMessageType),
  targetToken: z.string().uuid(),
  text: browserEditApplyParamsSchema.shape.text,
})

export const browserEditReleaseContentRequestSchema = z.strictObject({
  type: z.literal(browserEditReleaseMessageType),
  targetToken: z.string().uuid(),
})

export type BrowserEditOperation = z.infer<typeof browserEditOperationSchema>
export type BrowserEditErrorCode = z.infer<typeof browserEditErrorCodeSchema>
export type BrowserEditPrepareParams = z.infer<typeof browserEditPrepareParamsSchema>
export type BrowserEditPrepareResult = z.infer<typeof browserEditPrepareResultSchema>
export type BrowserEditApplyParams = z.infer<typeof browserEditApplyParamsSchema>
export type BrowserEditApplyResult = z.infer<typeof browserEditApplyResultSchema>
export type BrowserEditReleaseParams = z.infer<typeof browserEditReleaseParamsSchema>
export type BrowserEditReleaseResult = z.infer<typeof browserEditReleaseResultSchema>
export type BrowserEditPrepareContentRequest = z.infer<
  typeof browserEditPrepareContentRequestSchema
>
export type BrowserEditApplyContentRequest = z.infer<typeof browserEditApplyContentRequestSchema>
export type BrowserEditReleaseContentRequest = z.infer<
  typeof browserEditReleaseContentRequestSchema
>
