using System.ComponentModel;
using System.Runtime.InteropServices;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Win32;

internal sealed class ActiveContextReader(Win32Dispatcher dispatcher)
{
  internal Task<ActiveContext> ReadAsync()
  {
    return dispatcher.InvokeAsync(() =>
    {
      var foregroundWindow = NativeMethods.GetForegroundWindow();
      if (foregroundWindow == 0 || !NativeMethods.GetCursorPos(out var cursor))
      {
        throw new Win32Exception(
            Marshal.GetLastWin32Error(),
            "Could not capture the active window and cursor.");
      }

      return new ActiveContext(
          foregroundWindow,
          ReadFocusWindow(foregroundWindow),
          new PhysicalPoint(cursor.X, cursor.Y),
          DisplayReader.Read(foregroundWindow, cursor));
    });
  }

  private static nint ReadFocusWindow(nint foregroundWindow)
  {
    var threadId = NativeMethods.GetWindowThreadProcessId(foregroundWindow, out _);
    if (threadId == 0)
    {
      return 0;
    }

    var info = new NativeMethods.GuiThreadInfo
    {
      Size = (uint)Marshal.SizeOf<NativeMethods.GuiThreadInfo>(),
    };
    if (!NativeMethods.GetGUIThreadInfo(threadId, ref info) ||
        info.FocusWindow == 0 ||
        (info.FocusWindow != foregroundWindow &&
         !NativeMethods.IsChild(foregroundWindow, info.FocusWindow)))
    {
      return 0;
    }
    return info.FocusWindow;
  }
}

internal sealed record ActiveContext(
    nint ForegroundWindow,
    nint FocusWindow,
    PhysicalPoint Cursor,
    DisplaySnapshot Display);
