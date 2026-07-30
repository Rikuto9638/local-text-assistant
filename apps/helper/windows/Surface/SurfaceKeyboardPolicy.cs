using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Surface;

internal static class SurfaceKeyboardPolicy
{
  internal static bool TryGetNavigationCommand(uint virtualKey, out string command)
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

    command = virtualKey switch
    {
      NativeMethods.VkUp => "previous",
      NativeMethods.VkDown => "next",
      NativeMethods.VkTab => shift ? "previous" : "next",
      NativeMethods.VkHome => "first",
      NativeMethods.VkEnd => "last",
      NativeMethods.VkReturn => "activate",
      NativeMethods.VkEscape => "dismiss",
      _ => string.Empty,
    };
    return command.Length > 0;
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
}
