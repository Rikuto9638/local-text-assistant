import { globalShortcut } from 'electron'

import type {
  KeyboardShortcut,
  ShortcutId,
  ShortcutKey,
  ShortcutModifier,
} from '@shared/contracts/settings'

const modifierNames: Record<ShortcutModifier, string> = {
  Control: 'Control',
  Alt: 'Alt',
  Shift: 'Shift',
  Meta: 'Super',
}

const keyNames: Partial<Record<ShortcutKey, string>> = {
  ArrowLeft: 'Left',
  ArrowUp: 'Up',
  ArrowRight: 'Right',
  ArrowDown: 'Down',
  Enter: 'Return',
  CapsLock: 'Capslock',
  NumLock: 'Numlock',
  ScrollLock: 'Scrolllock',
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
  Numpad0: 'num0',
  Numpad1: 'num1',
  Numpad2: 'num2',
  Numpad3: 'num3',
  Numpad4: 'num4',
  Numpad5: 'num5',
  Numpad6: 'num6',
  Numpad7: 'num7',
  Numpad8: 'num8',
  Numpad9: 'num9',
  NumpadDecimal: 'numdec',
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadEnter: 'numenter',
}

function toAccelerator(shortcut: KeyboardShortcut): string {
  const modifiers = shortcut.modifiers.map((modifier) => modifierNames[modifier])
  return [...modifiers, keyNames[shortcut.key] ?? shortcut.key].join('+')
}

export class GlobalShortcutService {
  private readonly registered = new Map<ShortcutId, string>()

  register(shortcutId: ShortcutId, shortcut: KeyboardShortcut, callback: () => void): boolean {
    this.unregister(shortcutId)
    const accelerator = toAccelerator(shortcut)
    if (!globalShortcut.register(accelerator, callback)) {
      return false
    }
    this.registered.set(shortcutId, accelerator)
    return true
  }

  unregister(shortcutId: ShortcutId): void {
    const accelerator = this.registered.get(shortcutId)
    if (!accelerator) {
      return
    }
    globalShortcut.unregister(accelerator)
    this.registered.delete(shortcutId)
  }

  dispose(): void {
    for (const accelerator of this.registered.values()) {
      globalShortcut.unregister(accelerator)
    }
    this.registered.clear()
  }
}
