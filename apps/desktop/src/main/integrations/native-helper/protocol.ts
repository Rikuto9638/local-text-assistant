import { z } from 'zod'
import { shortcutKeys, shortcutModifiers } from '@shared/contracts/settings'
import { assistantActionIds } from '@shared/contracts/surface'

const pointSchema = z.strictObject({
  x: z.number().int(),
  y: z.number().int(),
})

const rectSchema = pointSchema.extend({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

const nullableRectSchema = rectSchema.nullable()

const windowTargetSchema = z.strictObject({
  hwnd: z.string().regex(/^0x[0-9A-F]+$/),
  processId: z.number().int().nonnegative(),
})

const focusedControlTargetSchema = z.strictObject({
  automationId: z.string(),
  controlType: z.string(),
  className: z.string(),
  runtimeId: z.string().nullable(),
  bounds: nullableRectSchema,
  isEditable: z.boolean(),
})

const contextTargetSchema = z.strictObject({
  window: windowTargetSchema,
  focusedControl: focusedControlTargetSchema,
})

const rangeSchema = z.strictObject({
  text: z.string(),
  rectangles: z.array(rectSchema),
  textTruncated: z.boolean(),
})

export const initializeResultSchema = z.strictObject({
  helperVersion: z.string().min(1),
  capabilities: z.array(z.string().min(1)),
})

export const contextInspectionSchema = z.strictObject({
  inspectionId: z.string().uuid(),
  activationId: z.string().uuid(),
  capturedAt: z.string(),
  triggerPoint: pointSchema,
  window: z.strictObject({
    ...windowTargetSchema.shape,
    title: z.string(),
    appName: z.string(),
    executableName: z.string().nullable(),
    bounds: nullableRectSchema,
  }),
  focusedControl: z.strictObject({
    name: z.string(),
    automationId: z.string(),
    controlType: z.string(),
    className: z.string(),
    frameworkId: z.string(),
    runtimeId: z.string().nullable(),
    bounds: nullableRectSchema,
    isEnabled: z.boolean(),
    isKeyboardFocusable: z.boolean(),
    isEditable: z.boolean(),
    isReadOnly: z.boolean().nullable(),
  }),
  selection: z.strictObject({
    status: z.enum(['present', 'empty', 'unavailable']),
    hasMeaningfulText: z.boolean(),
    rectangles: z.array(rectSchema),
  }),
  input: z.strictObject({
    contentStatus: z.enum(['empty', 'nonEmpty', 'unknown']),
    caretRect: nullableRectSchema,
  }),
  display: z.strictObject({
    monitorHandle: z.string().regex(/^0x[0-9A-F]+$/),
    deviceName: z.string(),
    bounds: rectSchema,
    workArea: rectSchema,
    dpiX: z.number().int().positive(),
    dpiY: z.number().int().positive(),
    scaleFactor: z.number().positive(),
  }),
})

export const captureErrorSchema = z.strictObject({
  code: z.string().min(1),
  debugMessage: z.string(),
  capturedAt: z.string(),
  triggerPoint: pointSchema,
})

export const contextInspectionResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), inspection: contextInspectionSchema }),
  z.strictObject({ ok: z.literal(false), error: captureErrorSchema }),
])

const selectionCaptureSchema = z.strictObject({
  kind: z.literal('selection'),
  captureId: z.string().uuid(),
  activationId: z.string().uuid(),
  capturedAt: z.string(),
  target: contextTargetSchema,
  selection: z.strictObject({
    ranges: z.array(rangeSchema),
    selectedText: z.string(),
    selectedTextTruncated: z.boolean(),
  }),
  surroundingText: z.strictObject({
    before: z.string(),
    after: z.string(),
    beforeTruncated: z.boolean(),
    afterTruncated: z.boolean(),
  }),
})

const inputCaptureSchema = z.strictObject({
  kind: z.literal('input'),
  captureId: z.string().uuid(),
  activationId: z.string().uuid(),
  capturedAt: z.string(),
  target: contextTargetSchema,
  input: z.strictObject({
    text: z.string(),
    textTruncated: z.boolean(),
    caretRect: nullableRectSchema,
  }),
})

const insertionCaptureSchema = z.strictObject({
  kind: z.literal('insertion'),
  captureId: z.string().uuid(),
  activationId: z.string().uuid(),
  capturedAt: z.string(),
  target: contextTargetSchema,
  input: z.strictObject({
    contentStatus: z.enum(['empty', 'nonEmpty', 'unknown']),
    caretRect: nullableRectSchema,
  }),
})

export const selectionCaptureResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), capture: selectionCaptureSchema }),
  z.strictObject({ ok: z.literal(false), error: captureErrorSchema }),
])

export const inputCaptureResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), capture: inputCaptureSchema }),
  z.strictObject({ ok: z.literal(false), error: captureErrorSchema }),
])

export const insertionCaptureResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), capture: insertionCaptureSchema }),
  z.strictObject({ ok: z.literal(false), error: captureErrorSchema }),
])

export const editableContextCaptureSchema = z.strictObject({
  contextToken: z.string().uuid(),
  capturedAt: z.string(),
  target: contextTargetSchema,
  input: z.strictObject({
    before: z.string(),
    after: z.string(),
    beforeTruncated: z.boolean(),
    afterTruncated: z.boolean(),
    inputMode: z.enum(['singleLine', 'multiLine', 'unknown']),
    caretPosition: z.enum(['start', 'middle', 'end', 'unknown']),
    caretRect: nullableRectSchema,
  }),
  selection: z.strictObject({
    status: z.enum(['empty', 'present', 'unavailable']),
  }),
  control: z.strictObject({
    isEditable: z.boolean(),
    isReadOnly: z.boolean().nullable(),
    isPassword: z.boolean(),
  }),
})

export const editableContextCaptureResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), capture: editableContextCaptureSchema }),
  z.strictObject({ ok: z.literal(false), error: captureErrorSchema }),
])

export const surfaceDismissedSchema = z.strictObject({
  surfaceId: z.string().min(1),
  reason: z.string().min(1),
})

export const surfaceNavigationRequestedSchema = z.discriminatedUnion('command', [
  z.strictObject({
    surfaceId: z.string().min(1),
    command: z.enum(['previous', 'next', 'first', 'last', 'activate']),
  }),
  z.strictObject({
    surfaceId: z.string().min(1),
    command: z.literal('action'),
    action: z.enum(assistantActionIds),
  }),
])

export const surfaceActionShortcutSchema = z.strictObject({
  action: z.enum(assistantActionIds),
  shortcut: z.strictObject({
    modifiers: z.array(z.enum(shortcutModifiers)),
    key: z.enum(shortcutKeys),
  }),
})

export const fatalErrorSchema = z.strictObject({
  code: z.string().min(1),
  debugMessage: z.string(),
})

const nativeErrorSchema = z.strictObject({
  code: z.string().min(1),
  debugMessage: z.string(),
})

export const surfaceShowResultSchema = z.strictObject({
  shown: z.boolean(),
  error: nativeErrorSchema.nullable(),
})

export const surfaceHideResultSchema = z.strictObject({
  hidden: z.boolean(),
})

export const inputObservationResultSchema = z.strictObject({
  active: z.boolean(),
})

export const inputActivitySchema = z.strictObject({
  sequence: z.number().int().nonnegative(),
  kind: z.enum(['textChanged', 'potentialTextEdit', 'pointer', 'focusChanged']),
  occurredAt: z.string(),
})

export const inputCommandRequestedSchema = z.strictObject({
  sessionId: z.string().min(1),
  command: z.string().min(1),
})

export const inputInterceptionDismissedSchema = z.strictObject({
  sessionId: z.string().min(1),
  reason: z.string().min(1),
})

export const inputInterceptionActivateResultSchema = z.strictObject({
  active: z.boolean(),
  error: nativeErrorSchema.nullable(),
})

export const inputInterceptionDeactivateResultSchema = z.strictObject({
  deactivated: z.boolean(),
})

export const textInsertionResultSchema = z.strictObject({
  inserted: z.boolean(),
  error: nativeErrorSchema.nullable(),
})

export type SurfaceDismissed = z.infer<typeof surfaceDismissedSchema>
export type SurfaceNavigationRequested = z.infer<typeof surfaceNavigationRequestedSchema>
export type InputActivity = z.infer<typeof inputActivitySchema>
export type InputCommandRequested = z.infer<typeof inputCommandRequestedSchema>
export type InputInterceptionDismissed = z.infer<typeof inputInterceptionDismissedSchema>
export type InputInterceptionActivateResult = z.infer<typeof inputInterceptionActivateResultSchema>
export type SurfaceShowResult = z.infer<typeof surfaceShowResultSchema>
export type TextInsertionResult = z.infer<typeof textInsertionResultSchema>
