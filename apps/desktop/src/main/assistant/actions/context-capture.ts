import type {
  ContextInspection,
  ContextTarget,
  PhysicalRect,
  RichContextCapture,
} from '@shared/contracts/context'
import type { AssistantAction } from '@shared/contracts/surface'

function rectanglesMatch(first: PhysicalRect | null, second: PhysicalRect | null): boolean {
  if (!first || !second) {
    return first === second
  }
  const tolerance = 4
  return (
    Math.abs(first.x - second.x) <= tolerance &&
    Math.abs(first.y - second.y) <= tolerance &&
    Math.abs(first.width - second.width) <= tolerance &&
    Math.abs(first.height - second.height) <= tolerance
  )
}

export function isSameContextTarget(inspection: ContextInspection, target: ContextTarget): boolean {
  const inspected = inspection.focusedControl
  const captured = target.focusedControl
  if (
    inspection.window.hwnd !== target.window.hwnd ||
    inspection.window.processId !== target.window.processId
  ) {
    return false
  }
  if (inspected.runtimeId && captured.runtimeId) {
    return inspected.runtimeId === captured.runtimeId
  }
  return (
    inspected.automationId === captured.automationId &&
    inspected.controlType === captured.controlType &&
    inspected.className === captured.className &&
    rectanglesMatch(inspected.bounds, captured.bounds)
  )
}

export function hasRequiredActionContent(
  action: AssistantAction,
  inspection: ContextInspection,
  capture: RichContextCapture,
): boolean {
  if (inspection.selection.hasMeaningfulText) {
    return capture.selection.status === 'present' && capture.selection.text.trim().length > 0
  }
  if (
    !capture.control.isEditable ||
    capture.control.isReadOnly === true ||
    capture.control.isPassword ||
    capture.input.status !== 'available'
  ) {
    return false
  }
  if (action === 'draft') {
    return capture.input.text.trim().length === 0
  }
  if (action === 'continue') {
    return capture.input.text.trim().length > 0 && capture.caret.caretPosition === 'end'
  }
  return capture.input.text.trim().length > 0
}
