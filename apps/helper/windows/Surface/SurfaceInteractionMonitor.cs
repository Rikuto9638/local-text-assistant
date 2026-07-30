using System.ComponentModel;
using System.Runtime.InteropServices;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Surface;

internal sealed class SurfaceInteractionMonitor : IDisposable
{
  private readonly Win32Dispatcher _dispatcher;
  private readonly NativeMethods.HookProc _mouseHookCallback;
  private readonly NativeMethods.HookProc _keyboardHookCallback;
  private nint _mouseHook;
  private nint _keyboardHook;
  private ActiveSurface? _surface;
  private readonly Dictionary<SuppressedKey, SuppressedInput> _suppressedKeys = [];
  private bool _disposed;

  internal SurfaceInteractionMonitor(Win32Dispatcher dispatcher)
  {
    _dispatcher = dispatcher;
    _mouseHookCallback = MouseHookCallback;
    _keyboardHookCallback = KeyboardHookCallback;
  }

  internal event Action<SurfaceDismissed>? SurfaceDismissed;

  internal event Action<SurfaceNavigationRequested>? SurfaceNavigationRequested;

  internal Task<SurfaceShowResult> ShowAsync(SurfaceShowRequest request)
  {
    return _dispatcher.InvokeAsync(() =>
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
            throw new Win32Exception(
                Marshal.GetLastWin32Error(),
                "Could not install the mouse hook.");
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
            throw new Win32Exception(
                Marshal.GetLastWin32Error(),
                "Could not install the keyboard hook.");
          }
          installedKeyboard = true;
        }

        _surface = new ActiveSurface(
            request.SurfaceId,
            request.Bounds,
            request.KeyboardNavigation,
            request.ActionShortcuts);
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
        return new SurfaceShowResult(
            false,
            new NativeError("hookInstallFailed", exception.Message));
      }
    });
  }

  internal Task<SurfaceHideResult> HideAsync(string surfaceId)
  {
    return _dispatcher.InvokeAsync(() =>
    {
      if (_surface?.Id != surfaceId)
      {
        return new SurfaceHideResult(false);
      }
      ClearSurface(false);
      return new SurfaceHideResult(true);
    });
  }

  internal Task StopAsync()
  {
    return _dispatcher.InvokeAsync(() => ClearSurface(true));
  }

  private nint MouseHookCallback(int code, nint wParam, nint lParam)
  {
    if (code >= 0 && _surface is not null && IsPointerButtonDown((uint)wParam))
    {
      var data = Marshal.PtrToStructure<NativeMethods.MouseHookData>(lParam);
      if (!Contains(_surface.Bounds, data.Pt.X, data.Pt.Y))
      {
        QueueDismissal(_surface.Id, "outsidePointerDown");
      }
    }
    return NativeMethods.CallNextHookEx(_mouseHook, code, wParam, lParam);
  }

  private nint KeyboardHookCallback(int code, nint wParam, nint lParam)
  {
    if (code >= 0)
    {
      var message = (uint)wParam;
      var data = Marshal.PtrToStructure<NativeMethods.KeyboardHookData>(lParam);
      var key = SuppressedKey.From(data);
      if (_suppressedKeys.TryGetValue(key, out var suppressed))
      {
        if (message is NativeMethods.WmKeyUp or NativeMethods.WmSysKeyUp)
        {
          _suppressedKeys.Remove(key);
          if (_surface is null)
          {
            UninstallKeyboardHookIfIdle();
          }
          return 1;
        }
        if (message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown)
        {
          if (suppressed.NavigationCommand is not null &&
              _surface?.Id == suppressed.SurfaceId)
          {
            DispatchNavigation(_surface.Id, data.VirtualKey, suppressed.NavigationCommand);
          }
          return 1;
        }
      }

      if (_surface is null)
      {
        return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
      }

      if (_surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          SurfaceKeyboardPolicy.TryGetNavigationCommand(data.VirtualKey, out var command))
      {
        _suppressedKeys[key] = new SuppressedInput(_surface.Id, command);
        DispatchNavigation(_surface.Id, data.VirtualKey, command);
        return 1;
      }
      else if (
          _surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          SurfaceKeyboardPolicy.TryGetAction(data, _surface.ActionShortcuts, out var action))
      {
        _suppressedKeys[key] = new SuppressedInput(_surface.Id, null);
        if (!_surface.ActionDispatched)
        {
          _surface = _surface with { ActionDispatched = true };
          QueueAction(_surface.Id, action);
        }
        return 1;
      }
      else if (
          _surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          !SurfaceKeyboardPolicy.IsModifierKey(data.VirtualKey))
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

  private void QueueAction(string surfaceId, string action)
  {
    _dispatcher.Post(() =>
        SurfaceNavigationRequested?.Invoke(
            new SurfaceNavigationRequested(surfaceId, "action", action)));
  }

  private void DispatchNavigation(string surfaceId, uint virtualKey, string command)
  {
    if (virtualKey == NativeMethods.VkEscape)
    {
      QueueDismissal(surfaceId, "escape");
    }
    else
    {
      QueueNavigation(surfaceId, command);
    }
  }

  private void QueueNavigation(string surfaceId, string command)
  {
    _dispatcher.Post(() =>
        SurfaceNavigationRequested?.Invoke(
            new SurfaceNavigationRequested(surfaceId, command)));
  }

  private void QueueDismissal(string surfaceId, string reason)
  {
    _dispatcher.Post(() =>
    {
      if (_surface?.Id == surfaceId)
      {
        DismissSurface(reason);
      }
    });
  }

  private void DismissSurface(string reason)
  {
    var surface = _surface;
    if (surface is null)
    {
      return;
    }
    ClearSurface(false);
    SurfaceDismissed?.Invoke(new SurfaceDismissed(surface.Id, reason));
  }

  private void ClearSurface(bool forceKeyboardUnhook)
  {
    _surface = null;
    if (forceKeyboardUnhook)
    {
      _suppressedKeys.Clear();
    }
    UninstallKeyboardHookIfIdle();
    if (_mouseHook != 0)
    {
      NativeMethods.UnhookWindowsHookEx(_mouseHook);
      _mouseHook = 0;
    }
  }

  private void UninstallKeyboardHook()
  {
    NativeMethods.UnhookWindowsHookEx(_keyboardHook);
    _keyboardHook = 0;
  }

  private void UninstallKeyboardHookIfIdle()
  {
    if (_keyboardHook != 0 && _suppressedKeys.Count == 0)
    {
      UninstallKeyboardHook();
    }
  }

  private static bool IsPointerButtonDown(uint message)
  {
    return message is NativeMethods.WmLButtonDown
        or NativeMethods.WmRButtonDown
        or NativeMethods.WmMButtonDown
        or NativeMethods.WmXButtonDown;
  }

  private static bool Contains(PhysicalRect rect, int x, int y)
  {
    return x >= rect.X &&
           y >= rect.Y &&
           x < rect.X + rect.Width &&
           y < rect.Y + rect.Height;
  }

  public void Dispose()
  {
    if (_disposed)
    {
      return;
    }
    _disposed = true;
    if (_mouseHook != 0 || _keyboardHook != 0)
    {
      try
      {
        StopAsync().GetAwaiter().GetResult();
      }
      catch (InvalidOperationException)
      {
        // The dispatcher already cleared the hooks during shutdown.
      }
    }
  }

  private sealed record ActiveSurface(
      string Id,
      PhysicalRect Bounds,
      bool KeyboardNavigation,
      IReadOnlyList<SurfaceActionShortcut> ActionShortcuts,
      bool ActionDispatched = false);

  private sealed record SuppressedKey(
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

  private sealed record SuppressedInput(
      string SurfaceId,
      string? NavigationCommand);
}
