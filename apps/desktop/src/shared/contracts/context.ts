export type PhysicalPoint = {
  x: number
  y: number
}

export type PhysicalRect = PhysicalPoint & {
  width: number
  height: number
}

export type ContextCaptureError = {
  code: string
  debugMessage: string
  capturedAt: string
  triggerPoint: PhysicalPoint
}

export type ContextTarget = {
  window: {
    hwnd: string
    processId: number
  }
  focusedControl: {
    automationId: string
    controlType: string
    className: string
    runtimeId: string | null
    bounds: PhysicalRect | null
    isEditable: boolean
  }
}

export type ContextInspection = {
  inspectionId: string
  activationId: string
  capturedAt: string
  triggerPoint: PhysicalPoint
  window: {
    hwnd: string
    processId: number
    title: string
    appName: string
    executableName: string | null
    bounds: PhysicalRect | null
  }
  focusedControl: {
    name: string
    automationId: string
    controlType: string
    className: string
    frameworkId: string
    runtimeId: string | null
    bounds: PhysicalRect | null
    isEnabled: boolean
    isKeyboardFocusable: boolean
    isEditable: boolean
    isReadOnly: boolean | null
  }
  selection: {
    status: 'present' | 'empty' | 'unavailable'
    hasMeaningfulText: boolean
    rectangles: PhysicalRect[]
  }
  input: {
    contentStatus: 'empty' | 'nonEmpty' | 'unknown'
    caretRect: PhysicalRect | null
  }
  display: {
    monitorHandle: string
    deviceName: string
    bounds: PhysicalRect
    workArea: PhysicalRect
    dpiX: number
    dpiY: number
    scaleFactor: number
  }
}

export type SelectionContentCapture = {
  kind: 'selection'
  captureId: string
  activationId: string
  capturedAt: string
  target: ContextTarget
  selection: {
    ranges: Array<{
      text: string
      rectangles: PhysicalRect[]
      textTruncated: boolean
    }>
    selectedText: string
    selectedTextTruncated: boolean
  }
  surroundingText: {
    before: string
    after: string
    beforeTruncated: boolean
    afterTruncated: boolean
  }
}

export type InputContentCapture = {
  kind: 'input'
  captureId: string
  activationId: string
  capturedAt: string
  target: ContextTarget
  input: {
    text: string
    textTruncated: boolean
    caretRect: PhysicalRect | null
  }
}

export type InsertionContextCapture = {
  kind: 'insertion'
  captureId: string
  activationId: string
  capturedAt: string
  target: ContextTarget
  input: {
    contentStatus: 'empty' | 'nonEmpty' | 'unknown'
    caretRect: PhysicalRect | null
  }
}

export type EditableContextCapture = {
  contextToken: string
  capturedAt: string
  target: ContextTarget
  input: {
    before: string
    after: string
    beforeTruncated: boolean
    afterTruncated: boolean
    inputMode: 'singleLine' | 'multiLine' | 'unknown'
    caretPosition: 'start' | 'middle' | 'end' | 'unknown'
    caretRect: PhysicalRect | null
  }
  selection: {
    status: 'empty' | 'present' | 'unavailable'
  }
  control: {
    isEditable: boolean
    isReadOnly: boolean | null
    isPassword: boolean
  }
}

export type ActionContentCapture =
  SelectionContentCapture | InputContentCapture | InsertionContextCapture

export type ContextInspectionResult =
  { ok: true; inspection: ContextInspection } | { ok: false; error: ContextCaptureError }

export type SelectionCaptureResult =
  { ok: true; capture: SelectionContentCapture } | { ok: false; error: ContextCaptureError }

export type InputCaptureResult =
  { ok: true; capture: InputContentCapture } | { ok: false; error: ContextCaptureError }

export type InsertionCaptureResult =
  { ok: true; capture: InsertionContextCapture } | { ok: false; error: ContextCaptureError }

export type EditableContextCaptureResult =
  { ok: true; capture: EditableContextCapture } | { ok: false; error: ContextCaptureError }
