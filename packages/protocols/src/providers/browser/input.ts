import { z } from 'zod'

import { browserDocumentIdSchema, browserDocumentRevisionSchema } from './probe.ts'

export const browserInputContentActivityMessageType = 'browser-input-activity'
export const browserInputContentCommandMessageType = 'browser-input-command'
export const browserInputContentDismissedMessageType = 'browser-input-interception-dismissed'
export const browserInputInterceptActivateMessageType = 'browser-input-intercept-activate'
export const browserInputInterceptDeactivateMessageType = 'browser-input-intercept-deactivate'

export const browserInputActivityKindSchema = z.enum([
  'textChanged',
  'compositionStarted',
  'selectionChanged',
  'keyboard',
  'pointer',
  'focusChanged',
  'viewportChanged',
])

export const browserInputCommandSchema = z.enum(['accept', 'dismiss'])

export const browserInputDismissReasonSchema = z.enum([
  'other-keyboard-input',
  'pointer-input',
  'focus-change',
  'selection-change',
  'viewport-change',
  'target-invalid',
  'navigation',
])

export const browserInputTargetSchema = z.strictObject({
  tabId: z.number().int().nonnegative(),
  frameId: z.number().int().nonnegative(),
  documentId: browserDocumentIdSchema,
  revision: browserDocumentRevisionSchema,
})

export const browserInputObserveParamsSchema = z.strictObject({
  observerId: z.string().uuid(),
})

export const browserInputObserveStartResultSchema = z.strictObject({
  started: z.boolean(),
})

export const browserInputObserveStopResultSchema = z.strictObject({
  stopped: z.boolean(),
})

export const browserInputInterceptActivateParamsSchema = z.strictObject({
  sessionId: z.string().uuid(),
  targetToken: z.string().uuid(),
})

export const browserInputInterceptActivateResultSchema = z.strictObject({
  active: z.boolean(),
})

export const browserInputInterceptDeactivateParamsSchema = z.strictObject({
  sessionId: z.string().uuid(),
})

export const browserInputInterceptDeactivateResultSchema = z.strictObject({
  deactivated: z.boolean(),
})

export const browserInputActivityEventSchema = z.strictObject({
  observerId: z.string().uuid(),
  sequence: z.number().int().nonnegative(),
  occurredAt: z.string().datetime({ offset: true }),
  kind: browserInputActivityKindSchema,
  target: browserInputTargetSchema,
})

export const browserInputCommandEventSchema = z.strictObject({
  sessionId: z.string().uuid(),
  command: browserInputCommandSchema,
})

export const browserInputInterceptionDismissedEventSchema = z.strictObject({
  sessionId: z.string().uuid(),
  reason: browserInputDismissReasonSchema,
})

export const browserInputContentActivityMessageSchema = z.strictObject({
  type: z.literal(browserInputContentActivityMessageType),
  kind: browserInputActivityKindSchema,
  revision: z.number().int().nonnegative(),
})

export const browserInputContentCommandMessageSchema = z.strictObject({
  type: z.literal(browserInputContentCommandMessageType),
  sessionId: z.string().uuid(),
  command: browserInputCommandSchema,
})

export const browserInputContentDismissedMessageSchema = z.strictObject({
  type: z.literal(browserInputContentDismissedMessageType),
  sessionId: z.string().uuid(),
  reason: browserInputDismissReasonSchema,
})

export const browserInputInterceptActivateContentRequestSchema = z.strictObject({
  type: z.literal(browserInputInterceptActivateMessageType),
  sessionId: z.string().uuid(),
  targetToken: z.string().uuid(),
})

export const browserInputInterceptDeactivateContentRequestSchema = z.strictObject({
  type: z.literal(browserInputInterceptDeactivateMessageType),
  sessionId: z.string().uuid(),
})

export type BrowserInputActivityKind = z.infer<typeof browserInputActivityKindSchema>
export type BrowserInputDismissReason = z.infer<typeof browserInputDismissReasonSchema>
export type BrowserInputTarget = z.infer<typeof browserInputTargetSchema>
export type BrowserInputObserveParams = z.infer<typeof browserInputObserveParamsSchema>
export type BrowserInputActivityEvent = z.infer<typeof browserInputActivityEventSchema>
export type BrowserInputCommandEvent = z.infer<typeof browserInputCommandEventSchema>
export type BrowserInputInterceptionDismissedEvent = z.infer<
  typeof browserInputInterceptionDismissedEventSchema
>
export type BrowserInputInterceptActivateParams = z.infer<
  typeof browserInputInterceptActivateParamsSchema
>
export type BrowserInputInterceptDeactivateParams = z.infer<
  typeof browserInputInterceptDeactivateParamsSchema
>
