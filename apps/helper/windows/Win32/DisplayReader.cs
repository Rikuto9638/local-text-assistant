using System.ComponentModel;
using System.Runtime.InteropServices;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Win32;

internal static class DisplayReader
{
  internal static DisplaySnapshot Read(
      nint foregroundWindow,
      NativeMethods.Point cursor)
  {
    var monitor = NativeMethods.MonitorFromPoint(cursor, NativeMethods.MonitorDefaultToNearest);
    if (monitor == 0)
    {
      monitor = NativeMethods.MonitorFromWindow(
          foregroundWindow,
          NativeMethods.MonitorDefaultToNearest);
    }
    if (monitor == 0)
    {
      throw new Win32Exception("Could not identify the active display.");
    }

    var info = new NativeMethods.MonitorInfo
    {
      Size = (uint)Marshal.SizeOf<NativeMethods.MonitorInfo>(),
      DeviceName = string.Empty,
    };
    if (!NativeMethods.GetMonitorInfo(monitor, ref info))
    {
      throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not read the active display.");
    }

    var dpi = NativeMethods.GetDpiForWindow(foregroundWindow);
    if (dpi == 0)
    {
      dpi = 96;
    }
    return new DisplaySnapshot(
        $"0x{monitor.ToInt64():X}",
        info.DeviceName,
        ToPhysicalRect(info.Monitor),
        ToPhysicalRect(info.Work),
        checked((int)dpi),
        checked((int)dpi),
        dpi / 96d);
  }

  private static PhysicalRect ToPhysicalRect(NativeMethods.Rect rect)
  {
    return new PhysicalRect(rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top);
  }
}
