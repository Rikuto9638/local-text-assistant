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

      var focus = ReadFocus(foregroundWindow);
      return new ActiveContext(
          foregroundWindow,
          focus.Window,
          focus.CaretRect,
          new PhysicalPoint(cursor.X, cursor.Y),
          DisplayReader.Read(foregroundWindow, cursor));
    });
  }

  private static FocusContext ReadFocus(nint foregroundWindow)
  {
    var threadId = NativeMethods.GetWindowThreadProcessId(foregroundWindow, out _);
    if (threadId == 0)
    {
      return new FocusContext(0, null);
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
      return new FocusContext(0, null);
    }
    return new FocusContext(
        info.FocusWindow,
        ReadCaretRect(info));
  }

  private static PhysicalRect? ReadCaretRect(NativeMethods.GuiThreadInfo info)
  {
    var caretWindow = info.CaretWindow != 0 ? info.CaretWindow : info.FocusWindow;
    if (caretWindow == 0 ||
        info.CaretRect.Right <= info.CaretRect.Left ||
        info.CaretRect.Bottom <= info.CaretRect.Top)
    {
      return null;
    }
    var topLeft = new NativeMethods.Point
    {
      X = info.CaretRect.Left,
      Y = info.CaretRect.Top,
    };
    var bottomRight = new NativeMethods.Point
    {
      X = info.CaretRect.Right,
      Y = info.CaretRect.Bottom,
    };
    if (!NativeMethods.ClientToScreen(caretWindow, ref topLeft) ||
        !NativeMethods.ClientToScreen(caretWindow, ref bottomRight))
    {
      return null;
    }
    return new PhysicalRect(
        topLeft.X,
        topLeft.Y,
        Math.Max(1, bottomRight.X - topLeft.X),
        Math.Max(1, bottomRight.Y - topLeft.Y));
  }
}

internal sealed record ActiveContext(
    nint ForegroundWindow,
    nint FocusWindow,
    PhysicalRect? CaretRect,
    PhysicalPoint Cursor,
    DisplaySnapshot Display);

internal sealed record FocusContext(
    nint Window,
    PhysicalRect? CaretRect);
