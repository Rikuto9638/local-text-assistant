import { z } from 'zod'

import { browserProviderCapabilityListSchema } from './capabilities.ts'
import { browserFamilySchema } from './identity.ts'

export const browserPageProbeMessageType = 'browser-page-probe'
export const browserDocumentIdSchema = z.string().min(1).max(128)
export const browserDocumentRevisionSchema = z.string().min(3).max(256)
export const browserSnapshotIdSchema = z.string().regex(/^[0-9a-f]{64}$/)

export const browserScreenRectSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
})

export const browserPageProbeParamsSchema = z.strictObject({
  activationId: z.string().uuid(),
  nonce: z.string().uuid(),
  browserFamily: browserFamilySchema,
  foregroundWindow: z.strictObject({
    title: z.string(),
    bounds: browserScreenRectSchema.nullable(),
    clientBounds: browserScreenRectSchema.nullable(),
    displayScaleFactor: z.number().finite().positive(),
  }),
  requiredCapabilities: browserProviderCapabilityListSchema,
})

const probeCorrelationSchema = {
  activationId: z.string().uuid(),
  nonce: z.string().uuid(),
  sessionId: z.string().uuid(),
} as const

const browserDocumentProofSchema = z.strictObject({
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  frameId: z.number().int().nonnegative(),
  parentFrameId: z.number().int(),
  visible: z.literal(true),
  focused: z.literal(true),
})

export const browserPageProbeResultSchema = z.discriminatedUnion('owned', [
  z.strictObject({
    owned: z.literal(false),
    ...probeCorrelationSchema,
  }),
  z.strictObject({
    owned: z.literal(true),
    ...probeCorrelationSchema,
    browser: z.strictObject({
      family: browserFamilySchema,
      windowId: z.number().int(),
      focused: z.literal(true),
      bounds: browserScreenRectSchema,
    }),
    tab: z.strictObject({
      id: z.number().int().nonnegative(),
      windowId: z.number().int(),
      active: z.literal(true),
      title: z.string(),
    }),
    topDocument: browserDocumentProofSchema.extend({
      frameId: z.literal(0),
      parentFrameId: z.literal(-1),
    }),
    targetDocument: browserDocumentProofSchema,
    snapshotId: browserSnapshotIdSchema,
    interactionTarget: z.strictObject({
      focusedElement: z.literal(true),
    }),
  }),
])

export const browserPageProbeContentRequestSchema = z.strictObject({
  type: z.literal(browserPageProbeMessageType),
  activationId: z.string().uuid(),
  nonce: z.string().uuid(),
  documentId: browserDocumentIdSchema,
})

export const browserPageProbeContentResultSchema = z.strictObject({
  type: z.literal(browserPageProbeMessageType),
  activationId: z.string().uuid(),
  nonce: z.string().uuid(),
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  visible: z.boolean(),
  focused: z.boolean(),
  focusedElement: z.boolean(),
})

export type BrowserScreenRect = z.infer<typeof browserScreenRectSchema>
export type BrowserPageProbeParams = z.infer<typeof browserPageProbeParamsSchema>
export type BrowserPageProbeResult = z.infer<typeof browserPageProbeResultSchema>
export type BrowserPageProbeContentRequest = z.infer<typeof browserPageProbeContentRequestSchema>
export type BrowserPageProbeContentResult = z.infer<typeof browserPageProbeContentResultSchema>
