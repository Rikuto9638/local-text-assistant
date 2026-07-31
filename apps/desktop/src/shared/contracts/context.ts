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
    clientBounds: PhysicalRect | null
  }
  focusedControl: {
    name: string
    automationId: string
    controlType: string
    localizedControlType: string
    className: string
    helpText: string
    ariaRole: string
    runtimeId: string | null
    bounds: PhysicalRect | null
    isEditable: boolean
    isReadOnly: boolean | null
    labelledBy: AccessibilityElementReference | null
  }
  selection: {
    status: 'present' | 'empty' | 'unavailable'
    hasMeaningfulText: boolean
    rectangles: PhysicalRect[]
  }
  input: {
    contentStatus: 'empty' | 'nonEmpty' | 'unknown'
    caretRect: PhysicalRect | null
    caretPosition: 'start' | 'middle' | 'end' | 'unknown'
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

export type ForegroundEvidence = {
  activationId: string
  capturedAt: string
  triggerPoint: PhysicalPoint
  window: ContextInspection['window']
  focusWindow: {
    hwnd: string
    bounds: PhysicalRect
  } | null
  focusedDocumentBounds: PhysicalRect | null
  display: ContextInspection['display']
}

export type AccessibilityElementReference = {
  name: string
  controlType: string
  localizedControlType: string
}

export type AccessibilityNodeSnapshot = {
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
  labelledBy: AccessibilityElementReference | null
  value: {
    status: 'available' | 'unavailable' | 'redacted'
    text: string
    actualLength: number
    truncated: boolean
  }
  children: AccessibilityNodeSnapshot[]
  childrenTruncated: boolean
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

export type ForegroundEvidenceResult =
  { ok: true; evidence: ForegroundEvidence } | { ok: false; error: ContextCaptureError }

export type SelectionCaptureResult =
  { ok: true; capture: SelectionContentCapture } | { ok: false; error: ContextCaptureError }

export type InputCaptureResult =
  { ok: true; capture: InputContentCapture } | { ok: false; error: ContextCaptureError }

export type InsertionCaptureResult =
  { ok: true; capture: InsertionContextCapture } | { ok: false; error: ContextCaptureError }

export type EditableContextCaptureResult =
  { ok: true; capture: EditableContextCapture } | { ok: false; error: ContextCaptureError }

export type RichContextCapture = {
  contextToken: string | null
  captureId: string
  activationId: string
  capturedAt: string
  triggerPoint: PhysicalPoint
  window: ContextInspection['window']
  focusedControl: ContextInspection['focusedControl']
  target: ContextTarget
  selection: {
    status: 'present' | 'empty' | 'unavailable'
    hasMeaningfulText: boolean
    ranges: Array<{
      text: string
      rectangles: PhysicalRect[]
      textTruncated: boolean
    }>
    text: string
    actualLength: number
    truncated: boolean
  }
  input: {
    status: 'available' | 'unavailable'
    text: string
    actualLength: number
    truncated: boolean
  }
  surroundingText: {
    status: 'available' | 'unavailable' | 'disabled'
    before: string
    beforeActualLength: number
    after: string
    afterActualLength: number
    beforeTruncated: boolean
    afterTruncated: boolean
  }
  document: {
    status: 'available' | 'unavailable' | 'disabled'
    text: string
    actualLength: number
    truncated: boolean
    paragraphStatus: 'available' | 'unavailable' | 'disabled'
    paragraph: string
    paragraphActualLength: number
    paragraphTruncated: boolean
  }
  accessibilityAncestors: {
    status: 'available' | 'unavailable' | 'disabled'
    actualCount: number
    truncated: boolean
    items: Array<{
      name: string
      controlType: string
    }>
  }
  accessibilityTree: {
    status: 'available' | 'unavailable' | 'disabled'
    roots: AccessibilityNodeSnapshot[]
    capturedNodeCount: number
    textActualLength: number
    truncated: boolean
  }
  caret: EditableContextCapture['input']
  control: EditableContextCapture['control']
  safeTextEditOperations: Array<'replaceSelection' | 'replaceInput' | 'insertAtCaret'>
  display: ContextInspection['display']
}

export type RichContextCaptureResult =
  { ok: true; capture: RichContextCapture } | { ok: false; error: ContextCaptureError }
