import { z } from 'zod'
import { shortcutKeys, shortcutModifiers } from '@shared/contracts/settings'
import { assistantActionIds } from '@shared/contracts/surface'
import type { SurfaceInputRequested as AssistantSurfaceInputRequested } from '../../assistant/dependencies'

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

const accessibilityElementReferenceSchema = z.strictObject({
  name: z.string(),
  controlType: z.string(),
  localizedControlType: z.string(),
})

export const initializeResultSchema = z.strictObject({
  helperVersion: z.string().min(1),
  capabilities: z.array(z.string().min(1)),
})

export const contextConfigureResultSchema = z.strictObject({
  configured: z.boolean(),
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
    clientBounds: nullableRectSchema,
  }),
  focusedControl: z.strictObject({
    name: z.string(),
    automationId: z.string(),
    controlType: z.string(),
    localizedControlType: z.string(),
    className: z.string(),
    helpText: z.string(),
    ariaRole: z.string(),
    runtimeId: z.string().nullable(),
    bounds: nullableRectSchema,
    isEditable: z.boolean(),
    isReadOnly: z.boolean().nullable(),
    labelledBy: accessibilityElementReferenceSchema.nullable(),
  }),
  selection: z.strictObject({
    status: z.enum(['present', 'empty', 'unavailable']),
    hasMeaningfulText: z.boolean(),
    rectangles: z.array(rectSchema),
  }),
  input: z.strictObject({
    contentStatus: z.enum(['empty', 'nonEmpty', 'unknown']),
    caretRect: nullableRectSchema,
    caretPosition: z.enum(['start', 'middle', 'end', 'unknown']),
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

export const foregroundEvidenceSchema = z.strictObject({
  activationId: z.string().uuid(),
  capturedAt: z.string(),
  triggerPoint: pointSchema,
  window: contextInspectionSchema.shape.window,
  focusWindow: z
    .strictObject({
      hwnd: z.string().regex(/^0x[0-9A-F]+$/),
      bounds: rectSchema,
    })
    .nullable(),
  focusedDocumentBounds: rectSchema.nullable(),
  display: contextInspectionSchema.shape.display,
})

export const foregroundEvidenceResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), evidence: foregroundEvidenceSchema }),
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

type AccessibilityNodeWire = {
  name: string
  controlType: string
  localizedControlType: string
  itemType: string
  itemStatus: string
  helpText: string
  fullDescription: string
  ariaRole: string
  positionInSet: number | null
  sizeOfSet: number | null
  level: number | null
  isFocused: boolean
  isEnabled: boolean
  isOffscreen: boolean
  isEditable: boolean
  isReadOnly: boolean | null
  toggleState: string | null
  isSelected: boolean | null
  expandCollapseState: string | null
  labelledBy: z.infer<typeof accessibilityElementReferenceSchema> | null
  value: {
    status: 'available' | 'unavailable' | 'redacted'
    text: string
    actualLength: number
    truncated: boolean
  }
  children: AccessibilityNodeWire[]
  childrenTruncated: boolean
}

const accessibilityNodeSchema: z.ZodType<AccessibilityNodeWire> = z.lazy(() =>
  z.strictObject({
    name: z.string(),
    controlType: z.string(),
    localizedControlType: z.string(),
    itemType: z.string(),
    itemStatus: z.string(),
    helpText: z.string(),
    fullDescription: z.string(),
    ariaRole: z.string(),
    positionInSet: z.number().int().nullable(),
    sizeOfSet: z.number().int().nullable(),
    level: z.number().int().nullable(),
    isFocused: z.boolean(),
    isEnabled: z.boolean(),
    isOffscreen: z.boolean(),
    isEditable: z.boolean(),
    isReadOnly: z.boolean().nullable(),
    toggleState: z.string().nullable(),
    isSelected: z.boolean().nullable(),
    expandCollapseState: z.string().nullable(),
    labelledBy: accessibilityElementReferenceSchema.nullable(),
    value: z.strictObject({
      status: z.enum(['available', 'unavailable', 'redacted']),
      text: z.string(),
      actualLength: z.number().int().nonnegative(),
      truncated: z.boolean(),
    }),
    children: z.array(accessibilityNodeSchema),
    childrenTruncated: z.boolean(),
  }),
)

export const richContextCaptureSchema = z.strictObject({
  contextToken: z.string().uuid().nullable(),
  captureId: z.string().uuid(),
  activationId: z.string().uuid(),
  capturedAt: z.string(),
  triggerPoint: pointSchema,
  window: contextInspectionSchema.shape.window,
  focusedControl: contextInspectionSchema.shape.focusedControl,
  target: contextTargetSchema,
  selection: z.strictObject({
    status: z.enum(['present', 'empty', 'unavailable']),
    hasMeaningfulText: z.boolean(),
    ranges: z.array(rangeSchema),
    text: z.string(),
    actualLength: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  input: z.strictObject({
    status: z.enum(['available', 'unavailable']),
    text: z.string(),
    actualLength: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  surroundingText: z.strictObject({
    status: z.enum(['available', 'unavailable', 'disabled']),
    before: z.string(),
    beforeActualLength: z.number().int().nonnegative(),
    after: z.string(),
    afterActualLength: z.number().int().nonnegative(),
    beforeTruncated: z.boolean(),
    afterTruncated: z.boolean(),
  }),
  document: z.strictObject({
    status: z.enum(['available', 'unavailable', 'disabled']),
    text: z.string(),
    actualLength: z.number().int().nonnegative(),
    truncated: z.boolean(),
    paragraphStatus: z.enum(['available', 'unavailable', 'disabled']),
    paragraph: z.string(),
    paragraphActualLength: z.number().int().nonnegative(),
    paragraphTruncated: z.boolean(),
  }),
  accessibilityAncestors: z.strictObject({
    status: z.enum(['available', 'unavailable', 'disabled']),
    actualCount: z.number().int().nonnegative(),
    truncated: z.boolean(),
    items: z.array(
      z.strictObject({
        name: z.string(),
        controlType: z.string(),
      }),
    ),
  }),
  accessibilityTree: z.strictObject({
    status: z.enum(['available', 'unavailable', 'disabled']),
    roots: z.array(accessibilityNodeSchema),
    capturedNodeCount: z.number().int().nonnegative(),
    textActualLength: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  caret: editableContextCaptureSchema.shape.input,
  control: editableContextCaptureSchema.shape.control,
  safeTextEditOperations: z.array(z.enum(['replaceSelection', 'replaceInput', 'insertAtCaret'])),
  display: contextInspectionSchema.shape.display,
})

export const richContextCaptureResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), capture: richContextCaptureSchema }),
  z.strictObject({ ok: z.literal(false), error: captureErrorSchema }),
])

export const surfaceDismissedSchema = z.strictObject({
  surfaceId: z.string().min(1),
  reason: z.string().min(1),
})

export const surfaceInputRequestedSchema = z.discriminatedUnion('command', [
  z.strictObject({
    surfaceId: z.string().min(1),
    command: z.enum(['previous', 'next', 'reverseTab', 'first', 'last', 'activate']),
  }),
  z.strictObject({
    surfaceId: z.string().min(1),
    command: z.literal('action'),
    action: z.enum(assistantActionIds),
  }),
]) satisfies z.ZodType<AssistantSurfaceInputRequested>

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

export const contextRestoreResultSchema = z.strictObject({
  restored: z.boolean(),
  error: nativeErrorSchema.nullable(),
})

export const contextReleaseResultSchema = z.strictObject({
  released: z.boolean(),
})

export const textEditResultSchema = z.strictObject({
  applied: z.boolean(),
  error: nativeErrorSchema.nullable(),
})

export type SurfaceDismissed = z.infer<typeof surfaceDismissedSchema>
export type SurfaceInputRequested = z.infer<typeof surfaceInputRequestedSchema>
export type InputActivity = z.infer<typeof inputActivitySchema>
export type InputCommandRequested = z.infer<typeof inputCommandRequestedSchema>
export type InputInterceptionDismissed = z.infer<typeof inputInterceptionDismissedSchema>
export type InputInterceptionActivateResult = z.infer<typeof inputInterceptionActivateResultSchema>
export type SurfaceShowResult = z.infer<typeof surfaceShowResultSchema>
export type TextInsertionResult = z.infer<typeof textInsertionResultSchema>
export type ContextRestoreResult = z.infer<typeof contextRestoreResultSchema>
export type TextEditResult = z.infer<typeof textEditResultSchema>
