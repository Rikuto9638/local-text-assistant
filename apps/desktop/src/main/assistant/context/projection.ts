import type { BrowserPageContext } from '@local-text-assistant/protocols/providers/browser'
import type { RichContextCapture } from '@shared/contracts/context'
import type { BrowserModelContext, NativeModelContext } from '../model'

export function projectNativeContext(capture: RichContextCapture): NativeModelContext {
  return {
    kind: 'native-application',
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
    caret: {
      before: capture.caret.before,
      after: capture.caret.after,
      beforeTruncated: capture.caret.beforeTruncated,
      afterTruncated: capture.caret.afterTruncated,
      inputMode: capture.caret.inputMode,
      caretPosition: capture.caret.caretPosition,
    },
  }
}

export function projectBrowserContext(context: BrowserPageContext): BrowserModelContext {
  return { kind: 'browser-page', ...context }
}
