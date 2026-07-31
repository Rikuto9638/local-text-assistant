using System.ComponentModel;
using System.Runtime.InteropServices;
using LocalTextAssistant.NativeHelper.Windows.Input;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Surface;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Interaction;

internal sealed class SharedHookHost : IDisposable
{
  private readonly Win32Dispatcher _dispatcher;
  private readonly NativeMethods.HookProc _mouseHookCallback;
  private readonly NativeMethods.HookProc _keyboardHookCallback;
  private readonly NativeMethods.WinEventProc _winEventCallback;
  private nint _mouseHook;
  private nint _keyboardHook;
  private nint _foregroundHook;
  private nint _focusHook;
  private nint _valueChangeHook;
  private SurfaceInteractionSession? _surface;
  private InputInterceptionSession? _inputInterception;
  private readonly HashSet<string> _inputObservers = [];
  private readonly Dictionary<SuppressedKey, SuppressedInput> _suppressedKeys = [];
  private long _inputSequence;
  private nint _lastForegroundWindow;
  private nint _lastFocusWindow;
  private bool _disposed;

  internal SharedHookHost(Win32Dispatcher dispatcher)
  {
    _dispatcher = dispatcher;
    _mouseHookCallback = MouseHookCallback;
    _keyboardHookCallback = KeyboardHookCallback;
    _winEventCallback = WinEventCallback;
  }

  internal event Action<SurfaceDismissed>? SurfaceDismissed;

  internal event Action<SurfaceNavigationRequested>? SurfaceNavigationRequested;

  internal event Action<InputActivity>? InputActivity;

  internal event Action<InputCommandRequested>? InputCommandRequested;

  internal event Action<InputInterceptionDismissed>? InputInterceptionDismissed;

  internal Task<InputObservationResult> StartInputObservationAsync(string observerId)
  {
    return _dispatcher.InvokeAsync(() =>
    {
      if (string.IsNullOrWhiteSpace(observerId))
      {
        throw new ArgumentException("An observer id is required.");
      }
      EnsureHooks();
      _inputObservers.Add(observerId);
      RefreshFocusSnapshot();
      return new InputObservationResult(true);
    });
  }

  internal Task<InputObservationResult> StopInputObservationAsync(string observerId)
  {
    return _dispatcher.InvokeAsync(() =>
    {
      _inputObservers.Remove(observerId);
      UninstallHooksIfIdle();
      return new InputObservationResult(_inputObservers.Count > 0);
    });
  }

  internal Task<InputInterceptionActivateResult> ActivateInputInterceptionAsync(
      InputInterceptionActivateRequest request,
      Func<bool>? isContextValid = null)
  {
    return _dispatcher.InvokeAsync(() =>
    {
      if (isContextValid is not null && !isContextValid())
      {
        return new InputInterceptionActivateResult(
            false,
            new NativeError(
                "contextInvalid",
                "The input interception context is no longer valid."));
      }
      if (_surface is not null || _inputInterception is not null)
      {
        return new InputInterceptionActivateResult(
            false,
            new NativeError(
                "interactionBusy",
                "Another exclusive native interaction is active."));
      }
      try
      {
        EnsureHooks();
        RefreshFocusSnapshot();
        _inputInterception = new InputInterceptionSession(
            request.SessionId,
            request.Bindings,
            request.DismissOnOtherKeyboardInput,
            request.DismissOnPointerInput,
            request.DismissOnFocusChange);
        return new InputInterceptionActivateResult(true, null);
      }
      catch (Exception exception)
      {
        return new InputInterceptionActivateResult(
            false,
            new NativeError("hookInstallFailed", exception.Message));
      }
    });
  }

  internal Task<InputInterceptionDeactivateResult> DeactivateInputInterceptionAsync(
      string sessionId)
  {
    return _dispatcher.InvokeAsync(() =>
    {
      if (_inputInterception?.Id != sessionId)
      {
        return new InputInterceptionDeactivateResult(false);
      }
      _inputInterception = null;
      UninstallHooksIfIdle();
      return new InputInterceptionDeactivateResult(true);
    });
  }

  internal Task<SurfaceShowResult> ShowAsync(SurfaceShowRequest request)
  {
    return _dispatcher.InvokeAsync(() =>
    {
      if (!SurfaceKeyboardPolicy.IsKnownMode(request.KeyboardMode))
      {
        return new SurfaceShowResult(
            false,
            new NativeError(
                "invalidRequest",
                $"Unknown surface keyboard mode '{request.KeyboardMode}'."));
      }
      if (_inputInterception is not null && !request.AllowInputInterception)
      {
        return new SurfaceShowResult(
            false,
            new NativeError(
                "interactionBusy",
                "Another exclusive native interaction is active."));
      }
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

        _surface = new SurfaceInteractionSession(
            request.SurfaceId,
            request.Bounds,
            request.KeyboardNavigation,
            request.KeyboardMode,
            request.PassThroughEnter,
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
    return _dispatcher.InvokeAsync(() =>
    {
      _inputObservers.Clear();
      _inputInterception = null;
      ClearSurface(true);
    });
  }

  private nint MouseHookCallback(int code, nint wParam, nint lParam)
  {
    if (code >= 0 && IsPointerButtonDown((uint)wParam))
    {
      var data = Marshal.PtrToStructure<NativeMethods.MouseHookData>(lParam);
      var outsideSurface = _surface is null ||
          !Contains(_surface.Bounds, data.Pt.X, data.Pt.Y);
      if (_surface is not null &&
          outsideSurface)
      {
        QueueDismissal(_surface.Id, "outsidePointerDown");
      }
      if (_inputInterception?.DismissOnPointerInput == true &&
          outsideSurface)
      {
        QueueInputInterceptionDismissal(_inputInterception.Id, "pointerInput");
      }
      QueueInputActivity("pointer");
    }
    return NativeMethods.CallNextHookEx(_mouseHook, code, wParam, lParam);
  }

  private nint KeyboardHookCallback(int code, nint wParam, nint lParam)
  {
    if (code >= 0)
    {
      var message = (uint)wParam;
      var data = Marshal.PtrToStructure<NativeMethods.KeyboardHookData>(lParam);
      if ((data.Flags & NativeMethods.LlkhfInjected) != 0)
      {
        return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
      }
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
        var focusChanged = ForegroundWindowChanged();
        if (_inputInterception is not null &&
            message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown)
        {
          if (_inputInterception.DismissOnFocusChange &&
              focusChanged)
          {
            QueueInputInterceptionDismissal(_inputInterception.Id, "focusChanged");
          }
          else if (
              SurfaceKeyboardPolicy.TryGetBinding(
                  data,
                  _inputInterception.Bindings,
                  out var binding) &&
              binding is not null)
          {
            if (binding.Suppress)
            {
              _suppressedKeys[key] = new SuppressedInput(_inputInterception.Id, null);
            }
            if (!_inputInterception.CommandDispatched)
            {
              _inputInterception = _inputInterception with { CommandDispatched = true };
              QueueInputCommand(_inputInterception.Id, binding.Command);
            }
            return binding.Suppress
                ? 1
                : NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
          }
          else if (
              _inputInterception.DismissOnOtherKeyboardInput &&
              !SurfaceKeyboardPolicy.IsModifierKey(data.VirtualKey))
          {
            QueueInputInterceptionDismissal(_inputInterception.Id, "otherKeyboardInput");
            var reverseTab =
                data.VirtualKey == NativeMethods.VkTab &&
                NativeMethods.GetAsyncKeyState(NativeMethods.VkShift) < 0;
            if (!reverseTab)
            {
              return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
            }
          }
        }

        if (message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
            (focusChanged || SurfaceKeyboardPolicy.IsPotentialTextEdit(data.VirtualKey)))
        {
          QueueInputActivity(
              focusChanged ? "focusChanged" : "potentialTextEdit");
        }
        return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
      }

      if (data.VirtualKey == NativeMethods.VkEscape &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown)
      {
        _suppressedKeys[key] = new SuppressedInput(_surface.Id, null);
        QueueDismissal(_surface.Id, "escape");
        return 1;
      }
      else if (_surface.KeyboardNavigation &&
          _surface.PassThroughEnter &&
          data.VirtualKey == NativeMethods.VkReturn &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown)
      {
        QueueDismissal(_surface.Id, "otherKeyboardInput");
        return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
      }
      else if (_surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          SurfaceKeyboardPolicy.TryGetNavigationCommand(
              data.VirtualKey,
              _surface.KeyboardMode,
              out var command))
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
          SurfaceKeyboardPolicy.IsNonDismissingUtilityKey(data.VirtualKey))
      {
        return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
      }
      else if (
          _surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          _surface.KeyboardMode == SurfaceKeyboardPolicy.ReadOnlyResultMode &&
          SurfaceKeyboardPolicy.IsBrowsingKey(data.VirtualKey))
      {
        return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
      }
      else if (
          _surface.KeyboardNavigation &&
          message is NativeMethods.WmKeyDown or NativeMethods.WmSysKeyDown &&
          !SurfaceKeyboardPolicy.IsModifierKey(data.VirtualKey))
      {
        QueueDismissal(_surface.Id, "otherKeyboardInput");
      }
    }
    return NativeMethods.CallNextHookEx(_keyboardHook, code, wParam, lParam);
  }

  private void WinEventCallback(
      nint hook,
      uint eventType,
      nint window,
      int objectId,
      int childId,
      uint eventThread,
      uint eventTime)
  {
    if (window == 0)
    {
      return;
    }
    if (eventType == NativeMethods.EventObjectValueChange)
    {
      var valueForegroundWindow = NativeMethods.GetForegroundWindow();
      NativeMethods.GetWindowThreadProcessId(
          valueForegroundWindow,
          out var foregroundProcessId);
      NativeMethods.GetWindowThreadProcessId(window, out var eventProcessId);
      if (foregroundProcessId == 0 ||
          eventProcessId != foregroundProcessId)
      {
        return;
      }
      if (_inputInterception is not null)
      {
        QueueInputInterceptionDismissal(_inputInterception.Id, "textChanged");
      }
      QueueInputActivity("textChanged");
      return;
    }
    if (eventType is not NativeMethods.EventSystemForeground and
        not NativeMethods.EventObjectFocus)
    {
      return;
    }
    var foregroundWindow = NativeMethods.GetForegroundWindow();
    var focusWindow = ReadFocusWindow(foregroundWindow);
    var foregroundChanged = foregroundWindow != _lastForegroundWindow;
    var focusChanged = focusWindow != 0 && focusWindow != _lastFocusWindow;
    if (!foregroundChanged && !focusChanged)
    {
      return;
    }
    _lastForegroundWindow = foregroundWindow;
    _lastFocusWindow = focusWindow;
    if (_inputInterception?.DismissOnFocusChange == true)
    {
      QueueInputInterceptionDismissal(_inputInterception.Id, "focusChanged");
    }
    QueueInputActivity("focusChanged");
  }

  private bool ForegroundWindowChanged()
  {
    var foregroundWindow = NativeMethods.GetForegroundWindow();
    if (foregroundWindow == _lastForegroundWindow)
    {
      return false;
    }
    _lastForegroundWindow = foregroundWindow;
    _lastFocusWindow = ReadFocusWindow(foregroundWindow);
    return true;
  }

  private void RefreshFocusSnapshot()
  {
    _lastForegroundWindow = NativeMethods.GetForegroundWindow();
    _lastFocusWindow = ReadFocusWindow(_lastForegroundWindow);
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
    return NativeMethods.GetGUIThreadInfo(threadId, ref info)
        ? info.FocusWindow
        : 0;
  }

  private void QueueInputActivity(string kind)
  {
    if (_inputObservers.Count == 0)
    {
      return;
    }
    var activity = new InputActivity(
        Interlocked.Increment(ref _inputSequence),
        kind,
        DateTimeOffset.UtcNow.ToString("O"));
    _dispatcher.Post(() => InputActivity?.Invoke(activity));
  }

  private void QueueInputCommand(string sessionId, string command)
  {
    _dispatcher.Post(() =>
        InputCommandRequested?.Invoke(
            new InputCommandRequested(sessionId, command)));
  }

  private void QueueInputInterceptionDismissal(string sessionId, string reason)
  {
    _dispatcher.Post(() =>
    {
      if (_inputInterception?.Id != sessionId)
      {
        return;
      }
      _inputInterception = null;
      UninstallHooksIfIdle();
      InputInterceptionDismissed?.Invoke(
          new InputInterceptionDismissed(sessionId, reason));
    });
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
    UninstallHooksIfIdle();
  }

  private void UninstallKeyboardHook()
  {
    NativeMethods.UnhookWindowsHookEx(_keyboardHook);
    _keyboardHook = 0;
  }

  private void UninstallKeyboardHookIfIdle()
  {
    UninstallHooksIfIdle();
  }

  private void EnsureHooks()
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
        NativeMethods.UnhookWindowsHookEx(_mouseHook);
        _mouseHook = 0;
        throw new Win32Exception(
            Marshal.GetLastWin32Error(),
            "Could not install the keyboard hook.");
      }
    }
    if (_foregroundHook == 0)
    {
      _foregroundHook = InstallWinEventHook(NativeMethods.EventSystemForeground);
    }
    if (_focusHook == 0)
    {
      _focusHook = InstallWinEventHook(NativeMethods.EventObjectFocus);
    }
    if (_valueChangeHook == 0)
    {
      _valueChangeHook = InstallWinEventHook(NativeMethods.EventObjectValueChange);
    }
  }

  private nint InstallWinEventHook(uint eventType)
  {
    var hook = NativeMethods.SetWinEventHook(
        eventType,
        eventType,
        0,
        _winEventCallback,
        0,
        0,
        NativeMethods.WineventOutofcontext);
    if (hook != 0)
    {
      return hook;
    }
    UninstallHooks();
    throw new Win32Exception(
        Marshal.GetLastWin32Error(),
        "Could not install the focus event hook.");
  }

  private void UninstallHooksIfIdle()
  {
    if (_surface is not null ||
        _inputInterception is not null ||
        _inputObservers.Count > 0 ||
        _suppressedKeys.Count > 0)
    {
      return;
    }
    UninstallHooks();
  }

  private void UninstallHooks()
  {
    if (_keyboardHook != 0)
    {
      UninstallKeyboardHook();
    }
    if (_mouseHook != 0)
    {
      NativeMethods.UnhookWindowsHookEx(_mouseHook);
      _mouseHook = 0;
    }
    if (_foregroundHook != 0)
    {
      NativeMethods.UnhookWinEvent(_foregroundHook);
      _foregroundHook = 0;
    }
    if (_focusHook != 0)
    {
      NativeMethods.UnhookWinEvent(_focusHook);
      _focusHook = 0;
    }
    if (_valueChangeHook != 0)
    {
      NativeMethods.UnhookWinEvent(_valueChangeHook);
      _valueChangeHook = 0;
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
    if (_mouseHook != 0 ||
        _keyboardHook != 0 ||
        _foregroundHook != 0 ||
        _focusHook != 0 ||
        _valueChangeHook != 0)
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

}
