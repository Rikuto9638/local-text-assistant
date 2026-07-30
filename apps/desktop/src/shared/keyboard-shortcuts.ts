import {
  shortcutModifiers,
  type KeyboardShortcut,
  type ShortcutModifier,
} from './contracts/settings'

const modifierOrder = new Map(shortcutModifiers.map((modifier, index) => [modifier, index]))
const reservedActionKeys = new Set([
  'ArrowUp',
  'ArrowDown',
  'Tab',
  'Home',
  'End',
  'Enter',
  'NumpadEnter',
  'Escape',
])

export function normalizeKeyboardShortcut(shortcut: KeyboardShortcut): KeyboardShortcut {
  return {
    key: shortcut.key,
    modifiers: [...shortcut.modifiers].sort(
      (left, right) => (modifierOrder.get(left) ?? 0) - (modifierOrder.get(right) ?? 0),
    ),
  }
}

export function keyboardShortcutIdentity(shortcut: KeyboardShortcut): string {
  const normalized = normalizeKeyboardShortcut(shortcut)
  return [...normalized.modifiers, normalized.key].join('+')
}

export function isReservedActionShortcut(shortcut: KeyboardShortcut): boolean {
  return (
    (shortcut.modifiers.length === 0 && reservedActionKeys.has(shortcut.key)) ||
    (shortcut.key === 'Tab' && shortcut.modifiers.length === 1 && shortcut.modifiers[0] === 'Shift')
  )
}

export function shortcutModifiersFromFlags(flags: {
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}): ShortcutModifier[] {
  return shortcutModifiers.filter((modifier) => {
    switch (modifier) {
      case 'Control':
        return flags.ctrlKey
      case 'Alt':
        return flags.altKey
      case 'Shift':
        return flags.shiftKey
      case 'Meta':
        return flags.metaKey
    }
  })
}
