using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;
using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.Surface;

internal static class SurfaceKeyboardPolicy
{
  private const uint ExtendedKeyFlag = 0x01;
  internal const string ReadOnlyResultMode = "readOnlyResult";

  private static readonly IReadOnlySet<string> KeyboardModes =
      new HashSet<string>(StringComparer.Ordinal)
      {
        "passive",
        "menu",
        "result",
        ReadOnlyResultMode,
        "completion",
      };

  private static readonly IReadOnlyDictionary<string, uint> NamedVirtualKeys =
      new Dictionary<string, uint>(StringComparer.Ordinal)
      {
        ["Backspace"] = 0x08,
        ["Tab"] = 0x09,
        ["Enter"] = 0x0D,
        ["Pause"] = 0x13,
        ["CapsLock"] = 0x14,
        ["Escape"] = 0x1B,
        ["Space"] = 0x20,
        ["PageUp"] = 0x21,
        ["PageDown"] = 0x22,
        ["End"] = 0x23,
        ["Home"] = 0x24,
        ["ArrowLeft"] = 0x25,
        ["ArrowUp"] = 0x26,
        ["ArrowRight"] = 0x27,
        ["ArrowDown"] = 0x28,
        ["PrintScreen"] = 0x2C,
        ["Insert"] = 0x2D,
        ["Delete"] = 0x2E,
        ["NumLock"] = 0x90,
        ["ScrollLock"] = 0x91,
        ["NumpadDecimal"] = 0x6E,
        ["NumpadAdd"] = 0x6B,
        ["NumpadSubtract"] = 0x6D,
        ["NumpadMultiply"] = 0x6A,
        ["NumpadDivide"] = 0x6F,
        ["NumpadEqual"] = 0x92,
        ["NumpadComma"] = 0x6C,
      };

  private static readonly IReadOnlyDictionary<string, uint> NamedScanCodes =
      new Dictionary<string, uint>(StringComparer.Ordinal)
      {
        ["Backquote"] = 0x29,
        ["Minus"] = 0x0C,
        ["Equal"] = 0x0D,
        ["BracketLeft"] = 0x1A,
        ["BracketRight"] = 0x1B,
        ["Backslash"] = 0x2B,
        ["Semicolon"] = 0x27,
        ["Quote"] = 0x28,
        ["Comma"] = 0x33,
        ["Period"] = 0x34,
        ["Slash"] = 0x35,
        ["IntlBackslash"] = 0x56,
        ["IntlRo"] = 0x73,
        ["IntlYen"] = 0x7D,
      };

  internal static bool IsKnownMode(string mode)
  {
    return KeyboardModes.Contains(mode);
  }

  internal static bool TryGetNavigationCommand(
      uint virtualKey,
      string mode,
      out string command)
  {
    var shift = NativeMethods.GetAsyncKeyState(NativeMethods.VkShift) < 0;
    var modified =
        NativeMethods.GetAsyncKeyState(NativeMethods.VkControl) < 0 ||
        NativeMethods.GetAsyncKeyState(NativeMethods.VkMenu) < 0 ||
        NativeMethods.GetAsyncKeyState(NativeMethods.VkLeftWindows) < 0 ||
        NativeMethods.GetAsyncKeyState(NativeMethods.VkRightWindows) < 0 ||
        (shift && virtualKey != NativeMethods.VkTab);
    if (modified)
    {
      command = string.Empty;
      return false;
    }

    command = mode switch
    {
      "menu" => virtualKey switch
      {
        NativeMethods.VkUp => "previous",
        NativeMethods.VkDown => "next",
        NativeMethods.VkTab => shift ? "reverseTab" : "next",
        NativeMethods.VkHome => "first",
        NativeMethods.VkEnd => "last",
        NativeMethods.VkReturn => "activate",
        _ => string.Empty,
      },
      "result" or ReadOnlyResultMode or "completion" => virtualKey == NativeMethods.VkTab
          ? shift ? "reverseTab" : "next"
          : string.Empty,
      _ => string.Empty,
    };
    return command.Length > 0;
  }

  internal static bool IsNonDismissingUtilityKey(uint virtualKey)
  {
    return virtualKey is 0x13 // Pause
        or 0x14 // Caps Lock
        or 0x2C // Print Screen
        or 0x90 // Num Lock
        or 0x91 // Scroll Lock
        or >= 0xAD and <= 0xAF // Volume mute/down/up
        or >= 0xB0 and <= 0xB3; // Media next/previous/stop/play-pause
  }

  internal static bool IsBrowsingKey(uint virtualKey)
  {
    return virtualKey is 0x21 or 0x22; // Page Up / Page Down
  }

  internal static bool IsModifierKey(uint virtualKey)
  {
    return virtualKey is NativeMethods.VkShift
        or NativeMethods.VkControl
        or NativeMethods.VkMenu
        or NativeMethods.VkLeftWindows
        or NativeMethods.VkRightWindows
        or NativeMethods.VkLeftShift
        or NativeMethods.VkRightShift
        or NativeMethods.VkLeftControl
        or NativeMethods.VkRightControl
        or NativeMethods.VkLeftMenu
        or NativeMethods.VkRightMenu;
  }

  internal static bool IsPotentialTextEdit(uint virtualKey)
  {
    var control = NativeMethods.GetAsyncKeyState(NativeMethods.VkControl) < 0;
    var alt = NativeMethods.GetAsyncKeyState(NativeMethods.VkMenu) < 0;
    var meta =
        NativeMethods.GetAsyncKeyState(NativeMethods.VkLeftWindows) < 0 ||
        NativeMethods.GetAsyncKeyState(NativeMethods.VkRightWindows) < 0;
    if (control || alt || meta)
    {
      return control &&
             !alt &&
             !meta &&
             virtualKey is 'V' or 'X' or 'Y' or 'Z';
    }
    return virtualKey is >= 0x20 and <= 0x7E
        or >= 0x60 and <= 0x6F
        or 0x08
        or 0x0D
        or 0x2E
        or 0xE5;
  }

  internal static bool TryGetAction(
      NativeMethods.KeyboardHookData data,
      IReadOnlyList<SurfaceActionShortcut> shortcuts,
      out string action)
  {
    foreach (var candidate in shortcuts)
    {
      if (ModifiersMatch(candidate.Shortcut.Modifiers) &&
          KeyMatches(candidate.Shortcut.Key, data))
      {
        action = candidate.Action;
        return true;
      }
    }
    action = string.Empty;
    return false;
  }

  internal static bool TryGetBinding(
      NativeMethods.KeyboardHookData data,
      IReadOnlyList<InputBinding> bindings,
      out InputBinding? binding)
  {
    foreach (var candidate in bindings)
    {
      if (ModifiersMatch(candidate.Shortcut.Modifiers) &&
          KeyMatches(candidate.Shortcut.Key, data))
      {
        binding = candidate;
        return true;
      }
    }
    binding = null;
    return false;
  }

  private static bool ModifiersMatch(IReadOnlyList<string> modifiers)
  {
    return ModifierMatches(modifiers, "Control", NativeMethods.VkControl) &&
           ModifierMatches(modifiers, "Alt", NativeMethods.VkMenu) &&
           ModifierMatches(modifiers, "Shift", NativeMethods.VkShift) &&
           MetaMatches(modifiers);
  }

  private static bool ModifierMatches(
      IReadOnlyList<string> modifiers,
      string modifier,
      int virtualKey)
  {
    return modifiers.Contains(modifier, StringComparer.Ordinal) ==
           (NativeMethods.GetAsyncKeyState(virtualKey) < 0);
  }

  private static bool MetaMatches(IReadOnlyList<string> modifiers)
  {
    var pressed =
        NativeMethods.GetAsyncKeyState(NativeMethods.VkLeftWindows) < 0 ||
        NativeMethods.GetAsyncKeyState(NativeMethods.VkRightWindows) < 0;
    return modifiers.Contains("Meta", StringComparer.Ordinal) == pressed;
  }

  private static bool KeyMatches(string key, NativeMethods.KeyboardHookData data)
  {
    if (key.Length == 1)
    {
      var character = key[0];
      if (character is >= 'A' and <= 'Z')
      {
        return data.VirtualKey == character;
      }
      if (character is >= '0' and <= '9')
      {
        return data.VirtualKey == character;
      }
    }

    if (key.StartsWith("F", StringComparison.Ordinal) &&
        int.TryParse(key.AsSpan(1), out var functionNumber) &&
        functionNumber is >= 1 and <= 24)
    {
      return data.VirtualKey == 0x6F + functionNumber;
    }

    if (key.StartsWith("Numpad", StringComparison.Ordinal) &&
        key.Length == 7 &&
        key[6] is >= '0' and <= '9')
    {
      return data.VirtualKey == 0x60 + (key[6] - '0');
    }

    if (key == "NumpadEnter")
    {
      return data.VirtualKey == NativeMethods.VkReturn &&
             (data.Flags & ExtendedKeyFlag) != 0;
    }
    if (key == "Enter")
    {
      return data.VirtualKey == NativeMethods.VkReturn &&
             (data.Flags & ExtendedKeyFlag) == 0;
    }

    if (NamedScanCodes.TryGetValue(key, out var scanCode))
    {
      return data.ScanCode == scanCode;
    }
    return NamedVirtualKeys.TryGetValue(key, out var virtualKey) && data.VirtualKey == virtualKey;
  }
}
