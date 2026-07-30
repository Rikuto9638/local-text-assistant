import type { AssistantModelContext } from '@shared/contracts/assistant-actions'
import type { RichContextCapture } from '@shared/contracts/context'

export function projectAssistantContext(capture: RichContextCapture): AssistantModelContext {
  return {
    application: {
      name: capture.window.appName,
      executableName: capture.window.executableName,
      windowTitle: capture.window.title,
    },
    control: {
      name: capture.focusedControl.name,
      controlType: capture.focusedControl.controlType,
      localizedControlType: capture.focusedControl.localizedControlType,
      helpText: capture.focusedControl.helpText,
      ariaRole: capture.focusedControl.ariaRole,
      inputMode: capture.caret.inputMode,
      isEditable: capture.control.isEditable,
      isReadOnly: capture.control.isReadOnly,
      labelledBy: capture.focusedControl.labelledBy
        ? { ...capture.focusedControl.labelledBy }
        : null,
    },
    selection: {
      status: capture.selection.status,
      text: capture.selection.text,
      actualLength: capture.selection.actualLength,
      truncated: capture.selection.truncated,
    },
    input: { ...capture.input },
    surroundingText: { ...capture.surroundingText },
    document: { ...capture.document },
    focusPath: {
      status: capture.accessibilityAncestors.status,
      actualCount: capture.accessibilityAncestors.actualCount,
      truncated: capture.accessibilityAncestors.truncated,
      order: 'focusedToRoot',
      items: capture.accessibilityAncestors.items.map((ancestor) => ({ ...ancestor })),
    },
    accessibilityTree: structuredClone(capture.accessibilityTree),
    caretPosition: capture.caret.caretPosition,
  }
}
