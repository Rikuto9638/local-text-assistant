import { shortcutKeys, type KeyboardShortcut, type ShortcutKey } from '@shared/contracts/settings'
import { normalizeKeyboardShortcut, shortcutModifiersFromFlags } from '@shared/keyboard-shortcuts'

const shortcutKeySet = new Set<string>(shortcutKeys)
const keyLabels: Partial<Record<ShortcutKey, string>> = {
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowRight: '→',
  ArrowDown: '↓',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −',
  NumpadMultiply: 'Num ×',
  NumpadDivide: 'Num ÷',
  NumpadDecimal: 'Num .',
  NumpadEnter: 'Num Enter',
  NumpadEqual: 'Num =',
  NumpadComma: 'Num ,',
}

const modifierLabels = {
  Control: 'Ctrl',
  Alt: 'Alt',
  Shift: 'Shift',
  Meta: 'Win',
} as const

export function shortcutKeyFromKeyboardEvent(event: KeyboardEvent): ShortcutKey | null {
  if (event.code.startsWith('Key') && event.code.length === 4) {
    const key = event.code.slice(3)
    return shortcutKeySet.has(key) ? (key as ShortcutKey) : null
  }
  if (event.code.startsWith('Digit') && event.code.length === 6) {
    const key = event.code.slice(5)
    return shortcutKeySet.has(key) ? (key as ShortcutKey) : null
  }
  return shortcutKeySet.has(event.code) ? (event.code as ShortcutKey) : null
}

export function shortcutFromKeyboardEvent(event: KeyboardEvent): KeyboardShortcut | null {
  const key = shortcutKeyFromKeyboardEvent(event)
  if (!key) {
    return null
  }
  return normalizeKeyboardShortcut({
    key,
    modifiers: shortcutModifiersFromFlags(event),
  })
}

export function formatKeyboardShortcut(shortcut: KeyboardShortcut): string {
  const normalized = normalizeKeyboardShortcut(shortcut)
  const key =
    keyLabels[normalized.key] ??
    (normalized.key.startsWith('Numpad')
      ? normalized.key.replace('Numpad', 'Num ')
      : normalized.key)
  return [...normalized.modifiers.map((modifier) => modifierLabels[modifier]), key].join(' + ')
}
