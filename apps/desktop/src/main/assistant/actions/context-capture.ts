import type {
  ActionContentCapture,
  ContextCaptureError,
  ContextInspection,
  ContextTarget,
  PhysicalRect,
} from '@shared/contracts/context'
import type { AssistantAction } from '@shared/contracts/surface'
import type { AssistantNativeIntegration } from '../dependencies'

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
  const activationControl = inspection.focusedControl
  const actionControl = target.focusedControl

  if (
    inspection.window.hwnd !== target.window.hwnd ||
    inspection.window.processId !== target.window.processId
  ) {
    return false
  }

  if (
    activationControl.runtimeId &&
    actionControl.runtimeId &&
    activationControl.runtimeId === actionControl.runtimeId
  ) {
    return true
  }

  return (
    activationControl.automationId === actionControl.automationId &&
    activationControl.controlType === actionControl.controlType &&
    activationControl.className === actionControl.className &&
    rectanglesMatch(activationControl.bounds, actionControl.bounds)
  )
}

export function hasRequiredActionContent(
  action: AssistantAction,
  inspection: ContextInspection,
  content: ActionContentCapture,
): boolean {
  if (inspection.selection.hasMeaningfulText) {
    return content.kind === 'selection' && content.selection.selectedText.trim().length > 0
  }

  if (!content.target.focusedControl.isEditable) {
    return false
  }

  if (action === 'draft') {
    return content.kind === 'insertion' && content.input.contentStatus === 'empty'
  }

  return content.kind === 'input' && content.input.text.trim().length > 0
}

type ActionCaptureResult =
  { ok: true; capture: ActionContentCapture } | { ok: false; error: ContextCaptureError }

export function captureActionContent(
  helper: AssistantNativeIntegration,
  action: AssistantAction,
  inspection: ContextInspection,
): Promise<ActionCaptureResult> {
  if (inspection.selection.hasMeaningfulText) {
    return helper.captureSelection(inspection.activationId)
  }
  if (action === 'draft') {
    return helper.captureInsertion(inspection.activationId)
  }
  return helper.captureInput(inspection.activationId)
}
