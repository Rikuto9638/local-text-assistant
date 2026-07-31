import { z } from 'zod'
import { browserDocumentIdSchema, browserDocumentRevisionSchema } from './probe.ts'

export const browserContextInspectMessageType = 'browser-context-inspect'
export const browserGeometryRectLimit = 256
export const browserGeometryFrameLimit = 32
export const browserEditorKindSchema = z.enum([
  'none',
  'input',
  'textarea',
  'contenteditable',
  'prosemirror',
  'codemirror',
  'monaco',
  'lexical',
  'slate',
])

export const browserCssRectSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
})

export const browserViewportSchema = z.strictObject({
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  devicePixelRatio: z.number().finite().positive(),
  visualViewport: z.strictObject({
    offsetLeft: z.number().finite().nonnegative(),
    offsetTop: z.number().finite().nonnegative(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
    scale: z.number().finite().positive(),
  }),
})

export const browserInteractionTargetSchema = z.strictObject({
  selection: z.strictObject({
    status: z.enum(['present', 'empty', 'unavailable']),
    hasMeaningfulText: z.boolean(),
    rectangles: z.array(browserCssRectSchema).max(browserGeometryRectLimit),
  }),
  focusedElement: z.strictObject({
    tagName: z.string().min(1).max(64),
    bounds: browserCssRectSchema.nullable(),
    editorKind: browserEditorKindSchema,
    isEditable: z.boolean(),
    isReadOnly: z.boolean(),
    isPassword: z.boolean(),
    contentStatus: z.enum(['empty', 'nonEmpty', 'unknown']),
    caretPosition: z.enum(['start', 'middle', 'end', 'unknown']),
    caretRect: browserCssRectSchema.nullable(),
  }),
})

export const browserFrameGeometrySchema = z.strictObject({
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  frameId: z.number().int().nonnegative(),
  parentFrameId: z.number().int(),
  viewport: browserViewportSchema,
  focusedChildFrame: z
    .strictObject({
      bounds: browserCssRectSchema,
      clientLeft: z.number().finite().nonnegative(),
      clientTop: z.number().finite().nonnegative(),
      transformed: z.boolean(),
    })
    .nullable(),
})

export const browserInteractionTargetIdentitySchema = z.strictObject({
  tabId: z.number().int().nonnegative(),
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  frameId: z.number().int().nonnegative(),
})

export const browserContextInspectParamsSchema = z.strictObject({
  activationId: z.string().uuid(),
  target: browserInteractionTargetIdentitySchema,
})

export const browserContextInspectResultSchema = z.strictObject({
  activationId: z.string().uuid(),
  sessionId: z.string().uuid(),
  target: browserInteractionTargetIdentitySchema,
  title: z.string(),
  frames: z.array(browserFrameGeometrySchema).min(1).max(browserGeometryFrameLimit),
  interaction: browserInteractionTargetSchema,
})

export const browserContextInspectContentRequestSchema = z.strictObject({
  type: z.literal(browserContextInspectMessageType),
  activationId: z.string().uuid(),
  documentId: browserDocumentIdSchema,
  includeInteraction: z.boolean(),
})

export const browserContextInspectContentResultSchema = z.strictObject({
  type: z.literal(browserContextInspectMessageType),
  activationId: z.string().uuid(),
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  visible: z.boolean(),
  focused: z.boolean(),
  viewport: browserViewportSchema,
  focusedChildFrame: browserFrameGeometrySchema.shape.focusedChildFrame,
  interaction: browserInteractionTargetSchema.nullable(),
})

export type BrowserCssRect = z.infer<typeof browserCssRectSchema>
export type BrowserViewport = z.infer<typeof browserViewportSchema>
export type BrowserEditorKind = z.infer<typeof browserEditorKindSchema>
export type BrowserInteractionTarget = z.infer<typeof browserInteractionTargetSchema>
export type BrowserFrameGeometry = z.infer<typeof browserFrameGeometrySchema>
export type BrowserContextInspectParams = z.infer<typeof browserContextInspectParamsSchema>
export type BrowserContextInspectResult = z.infer<typeof browserContextInspectResultSchema>
export type BrowserContextInspectContentRequest = z.infer<
  typeof browserContextInspectContentRequestSchema
>
export type BrowserContextInspectContentResult = z.infer<
  typeof browserContextInspectContentResultSchema
>
