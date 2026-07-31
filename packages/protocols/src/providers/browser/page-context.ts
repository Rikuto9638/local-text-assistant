import { z } from 'zod'
import {
  browserCssRectSchema,
  browserEditorKindSchema,
  browserInteractionTargetSchema,
  browserViewportSchema,
} from './inspect.ts'
import { browserDocumentIdSchema, browserDocumentRevisionSchema } from './probe.ts'

export const browserPageContextSchemaName = 'browser-page-context'
export const browserPageContextSchemaVersion = 2

export const browserSemanticNodeTypeSchema = z.enum([
  'region',
  'section',
  'heading',
  'paragraph',
  'list',
  'list-item',
  'table',
  'row',
  'cell',
  'code',
  'quote',
  'link',
  'image',
  'form',
  'control',
  'dialog',
  'frame',
])

const nullableText = z.string().nullable()
const browserSemanticNodeBaseSchema = z.strictObject({
  id: z.string().min(1).max(128),
  type: browserSemanticNodeTypeSchema,
  role: nullableText,
  name: nullableText,
  description: nullableText,
  text: nullableText,
  language: nullableText,
  attributes: z.strictObject({
    level: z.number().int().positive().nullable(),
    href: nullableText,
    src: nullableText,
    placeholder: nullableText,
    inputType: nullableText,
    value: nullableText,
    checked: z.boolean().nullable(),
    selected: z.boolean().nullable(),
    expanded: z.boolean().nullable(),
    disabled: z.boolean(),
    required: z.boolean(),
    readOnly: z.boolean(),
    editable: z.boolean(),
    colSpan: z.number().int().positive().nullable(),
    rowSpan: z.number().int().positive().nullable(),
    childDocumentId: browserDocumentIdSchema.nullable(),
  }),
})

export type BrowserSemanticNode = z.infer<typeof browserSemanticNodeBaseSchema> & {
  children: BrowserSemanticNode[]
}

export const browserSemanticNodeSchema: z.ZodType<BrowserSemanticNode> =
  browserSemanticNodeBaseSchema.extend({
    children: z.lazy(() => z.array(browserSemanticNodeSchema)),
  })

export const browserDocumentSchema = z.strictObject({
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
  frameId: z.number().int().nonnegative(),
  parentFrameId: z.number().int(),
  parentDocumentId: browserDocumentIdSchema.nullable(),
  url: z.string(),
  origin: z.string(),
  access: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('captured') }),
    z.strictObject({
      status: z.literal('unavailable'),
      reason: z.enum(['restricted', 'missing-content-script', 'capture-failed']),
    }),
  ]),
  viewport: browserViewportSchema.nullable(),
  roots: z.array(browserSemanticNodeSchema),
})

const nodeReferenceSchema = z.strictObject({
  documentId: browserDocumentIdSchema,
  nodeId: z.string().min(1).max(128),
  offset: z.number().int().nonnegative().nullable(),
})

export const browserPageInteractionSchema = z.strictObject({
  focusedDocumentId: browserDocumentIdSchema,
  focusedNodeId: z.string().min(1).max(128).nullable(),
  selection: z.discriminatedUnion('status', [
    z.strictObject({ status: z.enum(['empty', 'unavailable']) }),
    z.strictObject({
      status: z.literal('present'),
      text: z.string(),
      start: nodeReferenceSchema,
      end: nodeReferenceSchema,
    }),
  ]),
  editor: z
    .strictObject({
      nodeId: z.string().min(1).max(128),
      kind: browserEditorKindSchema.exclude(['none']),
      value: z.string(),
      selectionStart: z.number().int().nonnegative().nullable(),
      selectionEnd: z.number().int().nonnegative().nullable(),
    })
    .nullable(),
  caret: nodeReferenceSchema.nullable(),
  currentBlockId: z.string().min(1).max(128).nullable(),
  currentSectionId: z.string().min(1).max(128).nullable(),
  geometry: browserInteractionTargetSchema,
  anchorRect: browserCssRectSchema.nullable(),
})

export const browserCaptureCompletenessSchema = z.strictObject({
  status: z.enum(['complete', 'partial']),
  reasons: z
    .array(z.enum(['byte-limit', 'node-limit', 'frame-unavailable']))
    .refine((reasons) => new Set(reasons).size === reasons.length, {
      message: 'Completeness reasons must be unique.',
    }),
  documentCount: z.number().int().nonnegative(),
  capturedDocumentCount: z.number().int().nonnegative(),
  nodeCount: z.number().int().nonnegative(),
  excluded: z.strictObject({
    password: z.number().int().nonnegative(),
    hidden: z.number().int().nonnegative(),
    nonContent: z.number().int().nonnegative(),
  }),
})

export const browserPageContextSchema = z
  .strictObject({
    schema: z.literal(browserPageContextSchemaName),
    schemaVersion: z.literal(browserPageContextSchemaVersion),
    page: z.strictObject({
      title: z.string(),
      url: z.string(),
      language: z.string(),
      documentId: browserDocumentIdSchema,
      revision: browserDocumentRevisionSchema,
      viewport: browserViewportSchema,
      metadata: z.strictObject({
        description: nullableText,
        canonicalUrl: nullableText,
      }),
    }),
    documents: z.array(browserDocumentSchema).min(1),
    interaction: browserPageInteractionSchema,
    completeness: browserCaptureCompletenessSchema,
  })
  .superRefine((context, refinement) => {
    const documents = new Map<string, BrowserDocument>()
    const nodeIds = new Map<string, Set<string>>()
    for (const document of context.documents) {
      if (documents.has(document.documentId)) {
        refinement.addIssue({
          code: 'custom',
          path: ['documents'],
          message: 'Document IDs must be unique.',
        })
      }
      documents.set(document.documentId, document)
      const ids = new Set<string>()
      const visitDocument = (nodes: readonly BrowserSemanticNode[]): void => {
        for (const node of nodes) {
          if (ids.has(node.id)) {
            refinement.addIssue({
              code: 'custom',
              path: ['documents'],
              message: 'Node IDs must be unique within a document.',
            })
          }
          ids.add(node.id)
          visitDocument(node.children)
        }
      }
      visitDocument(document.roots)
      nodeIds.set(document.documentId, ids)
    }
    if (!documents.has(context.page.documentId)) {
      refinement.addIssue({
        code: 'custom',
        path: ['page', 'documentId'],
        message: 'The page document is missing.',
      })
    }
    const pageDocument = documents.get(context.page.documentId)
    if (
      pageDocument?.revision !== context.page.revision ||
      pageDocument.frameId !== 0 ||
      pageDocument.access.status !== 'captured'
    ) {
      refinement.addIssue({
        code: 'custom',
        path: ['page'],
        message: 'The page metadata must reference the captured top document.',
      })
    }
    for (const document of context.documents) {
      if (document.parentDocumentId && !documents.has(document.parentDocumentId)) {
        refinement.addIssue({
          code: 'custom',
          path: ['documents'],
          message: 'A parent document reference is missing.',
        })
      }
      const visitFrames = (nodes: readonly BrowserSemanticNode[]): void => {
        for (const node of nodes) {
          if (node.attributes.childDocumentId && !documents.has(node.attributes.childDocumentId)) {
            refinement.addIssue({
              code: 'custom',
              path: ['documents'],
              message: 'A frame document reference is missing.',
            })
          }
          visitFrames(node.children)
        }
      }
      visitFrames(document.roots)
    }
    const focused = documents.get(context.interaction.focusedDocumentId)
    if (!focused || focused.access.status !== 'captured') {
      refinement.addIssue({
        code: 'custom',
        path: ['interaction', 'focusedDocumentId'],
        message: 'The focused document must be captured.',
      })
      return
    }
    const ids = nodeIds.get(focused.documentId)!
    for (const [field, id] of [
      ['focusedNodeId', context.interaction.focusedNodeId],
      ['currentBlockId', context.interaction.currentBlockId],
      ['currentSectionId', context.interaction.currentSectionId],
      ['editor', context.interaction.editor?.nodeId],
    ] as const) {
      if (id && !ids.has(id)) {
        refinement.addIssue({
          code: 'custom',
          path: ['interaction', field],
          message: 'The interaction node reference is missing.',
        })
      }
    }
    const references = [
      context.interaction.caret,
      ...(context.interaction.selection.status === 'present'
        ? [context.interaction.selection.start, context.interaction.selection.end]
        : []),
    ].filter((reference) => reference !== null)
    for (const reference of references) {
      if (!nodeIds.get(reference.documentId)?.has(reference.nodeId)) {
        refinement.addIssue({
          code: 'custom',
          path: ['interaction'],
          message: 'An interaction range reference is missing.',
        })
      }
    }
  })

export type BrowserDocument = z.infer<typeof browserDocumentSchema>
export type BrowserPageInteraction = z.infer<typeof browserPageInteractionSchema>
export type BrowserPageContext = z.infer<typeof browserPageContextSchema>
