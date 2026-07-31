import {
  browserInputContentActivityMessageType,
  browserInputContentCommandMessageType,
  browserInputContentDismissedMessageType,
  type BrowserInputActivityKind,
  type BrowserInputDismissReason,
} from '@local-text-assistant/protocols/providers/browser'

import { editableContent, editableTextControl, isEditTargetCurrent } from './edit'
import { documentRevisionNumber } from './revision'

type Editor = HTMLInputElement | HTMLTextAreaElement | HTMLElement

type EditorState = {
  element: Editor
  value: string
  selection: string
}

type Interception = {
  sessionId: string
  targetToken: string
}

let interception: Interception | null = null
let composing = false
let compositionTimer: ReturnType<typeof setTimeout> | null = null
let lastState: EditorState | null = null

function activeEditor(): Editor | null {
  const control = editableTextControl(document.activeElement)
  if (control && !control.disabled && !control.readOnly) {
    return control
  }
  return editableContent(document.activeElement)
}

function state(): EditorState | null {
  const element = activeEditor()
  if (!element) {
    return null
  }
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return {
      element,
      value: element.value,
      selection: `${element.selectionStart ?? -1}:${element.selectionEnd ?? -1}`,
    }
  }
  const selection = getSelection()
  const range =
    selection?.rangeCount === 1 && element.contains(selection.anchorNode)
      ? selection.getRangeAt(0)
      : null
  return {
    element,
    value: element.innerText,
    selection: range
      ? `${range.startOffset}:${range.endOffset}:${range.collapsed ? 'collapsed' : 'range'}`
      : 'unavailable',
  }
}

function post(message: unknown): void {
  void browser.runtime.sendMessage(message).catch(() => undefined)
}

function activity(kind: BrowserInputActivityKind): void {
  post({
    type: browserInputContentActivityMessageType,
    kind,
    revision: documentRevisionNumber(),
  })
}

function command(sessionId: string, value: 'accept' | 'dismiss'): void {
  post({ type: browserInputContentCommandMessageType, sessionId, command: value })
}

function dismissed(sessionId: string, reason: BrowserInputDismissReason): void {
  post({ type: browserInputContentDismissedMessageType, sessionId, reason })
}

function dismissInterception(reason: BrowserInputDismissReason): void {
  const current = interception
  if (!current) {
    return
  }
  interception = null
  dismissed(current.sessionId, reason)
}

function ensureInterception(): Interception | null {
  const current = interception
  if (current && !isEditTargetCurrent(current.targetToken)) {
    dismissInterception('target-invalid')
    return null
  }
  return current
}

export function activateInputInterception(sessionId: string, targetToken: string): boolean {
  if (!isEditTargetCurrent(targetToken)) {
    return false
  }
  if (interception && interception.sessionId !== sessionId) {
    dismissInterception('target-invalid')
  }
  interception = { sessionId, targetToken }
  lastState = state()
  return true
}

export function deactivateInputInterception(sessionId: string): boolean {
  if (interception?.sessionId !== sessionId) {
    return false
  }
  interception = null
  return true
}

addEventListener(
  'keydown',
  (event) => {
    if (!activeEditor()) {
      return
    }
    if (['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) {
      return
    }
    const current = ensureInterception()
    const noModifiers = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    if (current && noModifiers && event.key === 'Tab') {
      event.preventDefault()
      event.stopImmediatePropagation()
      command(current.sessionId, 'accept')
      return
    }
    if (current && noModifiers && event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      command(current.sessionId, 'dismiss')
      return
    }
    if (current) {
      dismissInterception('other-keyboard-input')
    }
    activity('keyboard')
  },
  true,
)

addEventListener(
  'compositionstart',
  () => {
    if (!activeEditor()) {
      return
    }
    composing = true
    activity('compositionStarted')
    dismissInterception('other-keyboard-input')
  },
  true,
)

addEventListener(
  'compositionend',
  () => {
    if (!activeEditor()) {
      return
    }
    composing = false
    if (compositionTimer) {
      clearTimeout(compositionTimer)
    }
    compositionTimer = setTimeout(() => {
      compositionTimer = null
      lastState = state()
      activity('textChanged')
    }, 0)
  },
  true,
)

addEventListener(
  'input',
  (event) => {
    if (!activeEditor() || composing || (event instanceof InputEvent && event.isComposing)) {
      return
    }
    if (compositionTimer) {
      clearTimeout(compositionTimer)
      compositionTimer = null
    }
    lastState = state()
    activity('textChanged')
  },
  true,
)

addEventListener('selectionchange', () => {
  const current = state()
  if (!current) {
    lastState = null
    return
  }
  const changed =
    lastState?.element === current.element &&
    lastState.value === current.value &&
    lastState.selection !== current.selection
  lastState = current
  if (changed) {
    activity('selectionChanged')
    dismissInterception('selection-change')
  }
})

addEventListener(
  'pointerdown',
  () => {
    if (activeEditor()) {
      activity('pointer')
      dismissInterception('pointer-input')
    }
  },
  true,
)

for (const eventName of ['focusin', 'focusout'] as const) {
  addEventListener(
    eventName,
    () => {
      lastState = state()
      activity('focusChanged')
      dismissInterception('focus-change')
    },
    true,
  )
}

const viewportChanged = (): void => {
  if (!activeEditor()) {
    return
  }
  activity('viewportChanged')
  dismissInterception('viewport-change')
}

addEventListener('scroll', viewportChanged, true)
addEventListener('resize', viewportChanged)
visualViewport?.addEventListener('resize', viewportChanged)
visualViewport?.addEventListener('scroll', viewportChanged)
addEventListener('pagehide', () => dismissInterception('navigation'))
