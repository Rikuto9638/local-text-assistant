using System.Collections.Concurrent;
using System.ComponentModel;
using System.Runtime.InteropServices;

namespace LocalTextAssistant.NativeHelper.Windows;

internal sealed class WindowsMessageThread : IDisposable
{
  private readonly ConcurrentQueue<QueuedCommand> _commands = new();
  private readonly object _commandGate = new();
  private readonly ManualResetEventSlim _ready = new();
  private readonly Thread _thread;
  private readonly NativeMethods.HookProc _mouseHookCallback;
  private readonly NativeMethods.HookProc _keyboardHookCallback;
  private uint _threadId;
  private nint _mouseHook;
  private nint _keyboardHook;
  private ActiveSurface? _surface;
  private Task? _stopTask;
  private bool _acceptingCommands = true;
  private bool _disposed;

  internal WindowsMessageThread()
  {
    _mouseHookCallback = MouseHookCallback;
    _keyboardHookCallback = KeyboardHookCallback;
    _thread = new Thread(Run)
    {
      IsBackground = true,
      Name = "Native Helper Win32 Message Thread",
    };
    _thread.Start();
    _ready.Wait();
  }

  internal event Action<SurfaceDismissed>? SurfaceDismissed;
  internal event Action<SurfaceNavigationRequested>? SurfaceNavigationRequested;

  internal Task<CaptureTrigger> CaptureTriggerAsync()
  {
    return InvokeAsync(() =>
    {
      var foregroundWindow = NativeMethods.GetForegroundWindow();
      if (foregroundWindow == 0 || !NativeMethods.GetCursorPos(out var cursor))
      {
        throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not capture the active window and cursor.");
      }

      var point = new PhysicalPoint(cursor.X, cursor.Y);
      return new CaptureTrigger(
          foregroundWindow,
          ReadFocusWindow(foregroundWindow),
          point,
          ReadDisplay(foregroundWindow, cursor));
    });
  }

  internal Task<SurfaceShowResult> ShowSurfaceAsync(SurfaceShowRequest request)
  {
    return InvokeAsync(() =>
    {
      var installedMouse = false;
      var installedKeyboard = false;
      try
      {
        if (_mouseHook == 0)
        {
          _mouseHook = NativeMethods.SetWindowsHookEx(
              NativeMethods.WhMouseLl,
              _mouseHookCallback,
              NativeMethods.GetModuleHandle(null),
              0);
          if (_mouseHook == 0)
          {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not install the mouse hook.");
          }
          installedMouse = true;
        }

        if (_keyboardHook == 0)
        {
          _keyboardHook = NativeMethods.SetWindowsHookEx(
              NativeMethods.WhKeyboardLl,
              _keyboardHookCallback,
              NativeMethods.GetModuleHandle(null),
              0);
          if (_keyboardHook == 0)
          {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not install the keyboard hook.");
          }
          installedKeyboard = true;
        }

        _surface = new ActiveSurface(
            request.SurfaceId,
            request.Bounds,
            request.KeyboardNavigation);
        return new SurfaceShowResult(true, null);
      }
      catch (Exception exception)
      {
        if (installedKeyboard)
        {
          NativeMethods.UnhookWindowsHookEx(_keyboardHook);
          _keyboardHook = 0;
        }
        if (installedMouse)
        {
          NativeMethods.UnhookWindowsHookEx(_mouseHook);
          _mouseHook = 0;
        }
        return new SurfaceShowResult(false, new NativeError("hookInstallFailed", exception.Message));
      }
    });
  }

  internal Task<SurfaceHideResult> HideSurfaceAsync(string surfaceId)
  {
    return InvokeAsync(() =>
    {
      if (_surface?.Id != surfaceId)
      {
        return new SurfaceHideResult(false);
      }
      ClearSurface();
      return new SurfaceHideResult(true);
    });
  }

  internal Task StopAsync()
  {
    lock (_commandGate)
    {
      if (_stopTask is not null)
      {
        return _stopTask;
      }
      if (_disposed)
      {
        return Task.CompletedTask;
      }

      _acceptingCommands = false;
      _stopTask = EnqueueLocked(() =>
      {
        ClearSurface();
        if (!NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmQuit, 0, 0))
        {
          throw new Win32Exception(
              Marshal.GetLastWin32Error(),
              "Could not stop the Win32 message thread.");
        }
      });
      return _stopTask;
    }
  }

  private static DisplaySnapshot ReadDisplay(nint foregroundWindow, NativeMethods.Point cursor)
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

  private static PhysicalRect ToPhysicalRect(NativeMethods.Rect rect)
  {
    return new PhysicalRect(rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top);
  }

  private Task<T> InvokeAsync<T>(Func<T> action)
  {
    lock (_commandGate)
    {
      if (_disposed)
      {
        return Task.FromException<T>(new ObjectDisposedException(nameof(WindowsMessageThread)));
      }
      if (!_acceptingCommands)
      {
        return Task.FromException<T>(
            new InvalidOperationException("The Win32 message thread is stopping."));
      }
      return EnqueueLocked(action);
    }
  }

  private Task<T> EnqueueLocked<T>(Func<T> action)
  {
    var completion = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
    var command = new QueuedCommand(
        () =>
        {
          if (completion.Task.IsCompleted)
          {
            return;
          }
          try
          {
            completion.TrySetResult(action());
          }
          catch (Exception exception)
          {
            completion.TrySetException(exception);
          }
        },
        exception => completion.TrySetException(exception));
    _commands.Enqueue(command);
    if (!NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmAppCommand, 0, 0))
    {
      command.Fail(new Win32Exception(
          Marshal.GetLastWin32Error(),
          "Could not post a command to the Win32 message thread."));
    }
    return completion.Task;
  }

  private Task EnqueueLocked(Action action)
  {
    return EnqueueLocked(() =>
    {
      action();
      return true;
    });
  }

  private void QueueCallbackCommand(Action action)
  {
    var command = new QueuedCommand(
        action,
        _ =>
        {
          // Hook callbacks cannot surface asynchronous command failures.
        });
    _commands.Enqueue(command);
    if (!NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmAppCommand, 0, 0))
    {
      command.Fail(new Win32Exception(
          Marshal.GetLastWin32Error(),
          "Could not post a hook command to the Win32 message thread."));
    }
  }

  private void FailPendingCommands(Exception exception)
  {
    while (_commands.TryDequeue(out var command))
    {
      command.Fail(exception);
    }
  }

  private Task InvokeAsync(Action action)
  {
    return InvokeAsync(() =>
    {
      action();
      return true;
    });
  }

  private void Run()
  {
    try
    {
      _threadId = NativeMethods.GetCurrentThreadId();
      NativeMethods.PeekMessage(out _, 0, 0, 0, 0);
      _ready.Set();
      while (NativeMethods.GetMessage(out var message, 0, 0, 0) > 0)
      {
        if (message.Value == NativeMethods.WmAppCommand)
        {
          while (_commands.TryDequeue(out var command))
          {
            command.Execute();
          }
          continue;
        }
        NativeMethods.TranslateMessage(in message);
        NativeMethods.DispatchMessage(in message);
      }
    }
    finally
    {
      ClearSurface();
      lock (_commandGate)
      {
        _acceptingCommands = false;
      }
      FailPendingCommands(new InvalidOperationException("The Win32 message thread has stopped."));
    }
  }

  private nint MouseHookCallback(int code, nint wParam, nint lParam)
  {
    if (code >= 0 && _surface is not null && IsPointerButtonDown((uint)wParam))
    {
      var data = Marshal.PtrToStructure<NativeMethods.MouseHookData>(lParam);
      if (!_surface.Bounds.Contains(data.Pt.X, data.Pt.Y))
      {
        QueueDismissal(_surface.Id, "outsidePointerDown");
      }
    }
    return NativeMethods.CallNextHookEx(_mouseHook, code, wParam, lParam);
  }

  private nint KeyboardHookCallback(int code, nint wParam, nint lParam)
  {
    if (code >= 0 && _surface is not null)
    {
      var message = (uint)wParam;
      var data = Marshal.PtrToStructure<NativeMethods.KeyboardHookData>(lParam);
      if (_surface.KeyboardNavigation &&
          TryGetNavigationCommand(data.VirtualKey, out var command))
      {
        if (message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown)
        {
          if (data.VirtualKey == NativeMethods.VkEscape)
          {
            QueueDismissal(_surface.Id, "escape");
          }
          else
          {
            QueueNavigation(_surface.Id, command);
          }
        }
        if (message is NativeMethods.WmKeyDown
            or NativeMethods.WmSysKeyDown
            or NativeMethods.WmKeyUp
            or NativeMethods.WmSysKeyUp)
        {
          return 1;
        }
      }
      else if (
          _surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          !IsModifierKey(data.VirtualKey))
      {
        QueueDismissal(_surface.Id, "otherKeyboardInput");
      }
      else if (
          data.VirtualKey == NativeMethods.VkEscape &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown)
      {
        QueueDismissal(_surface.Id, "escape");
      }
    }
    return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
  }

  private static bool TryGetNavigationCommand(uint virtualKey, out string command)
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
      NativeMethods.VkTab =>
          shift ? "previous" : "next",
      NativeMethods.VkHome => "first",
      NativeMethods.VkEnd => "last",
      NativeMethods.VkReturn => "activate",
      NativeMethods.VkEscape => "dismiss",
      _ => string.Empty,
    };
    return command.Length > 0;
  }

  private static bool IsModifierKey(uint virtualKey)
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

  private void QueueNavigation(string surfaceId, string command)
  {
    QueueCallbackCommand(() =>
        SurfaceNavigationRequested?.Invoke(
            new SurfaceNavigationRequested(surfaceId, command)));
  }

  private void QueueDismissal(string surfaceId, string reason)
  {
    QueueCallbackCommand(() =>
    {
      if (_surface?.Id == surfaceId)
      {
        DismissSurface(reason);
      }
    });
  }

  private static bool IsPointerButtonDown(uint message)
  {
    return message is NativeMethods.WmLButtonDown
        or NativeMethods.WmRButtonDown
        or NativeMethods.WmMButtonDown
        or NativeMethods.WmXButtonDown;
  }

  private void DismissSurface(string reason)
  {
    var surface = _surface;
    if (surface is null)
    {
      return;
    }
    ClearSurface();
    SurfaceDismissed?.Invoke(new SurfaceDismissed(surface.Id, reason));
  }

  private void ClearSurface()
  {
    _surface = null;
    if (_keyboardHook != 0)
    {
      NativeMethods.UnhookWindowsHookEx(_keyboardHook);
      _keyboardHook = 0;
    }
    if (_mouseHook != 0)
    {
      NativeMethods.UnhookWindowsHookEx(_mouseHook);
      _mouseHook = 0;
    }
  }

  public void Dispose()
  {
    lock (_commandGate)
    {
      if (_disposed)
      {
        return;
      }
      _disposed = true;
      _acceptingCommands = false;
    }
    if (_thread.IsAlive)
    {
      NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmQuit, 0, 0);
      _thread.Join(TimeSpan.FromSeconds(1));
    }
    _ready.Dispose();
  }

  private sealed record ActiveSurface(
      string Id,
      PhysicalRect Bounds,
      bool KeyboardNavigation);

  private sealed record QueuedCommand(
      Action Execute,
      Action<Exception> Fail);
}

internal static class PhysicalRectExtensions
{
  internal static bool Contains(this PhysicalRect rect, int x, int y)
  {
    return x >= rect.X &&
           y >= rect.Y &&
           x < rect.X + rect.Width &&
           y < rect.Y + rect.Height;
  }
}
