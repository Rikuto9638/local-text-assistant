using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Interaction;

internal sealed record SuppressedKey(
    uint VirtualKey,
    uint ScanCode,
    bool Extended)
{
  internal static SuppressedKey From(NativeMethods.KeyboardHookData data)
  {
    return new SuppressedKey(
        data.VirtualKey,
        data.ScanCode,
        (data.Flags & 0x01) != 0);
  }
}

internal sealed record SuppressedInput(
    string SurfaceId,
    string? NavigationCommand);
