using System.Windows.Automation;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class FocusedElementResolver
{
  internal static AutomationElement Resolve(ActiveContext activeContext)
  {
    var globalFocused = AutomationElement.FocusedElement
        ?? throw new CaptureException(
            "automationFailed",
            "UI Automation did not return a focused element.");
    var foregroundProcessId = GetProcessId(activeContext.ForegroundWindow);
    if (foregroundProcessId == 0)
    {
      throw new CaptureException(
          "focusUnavailable",
          "The foreground process could not be identified.");
    }
    if (TryGetProcessId(globalFocused) == foregroundProcessId)
    {
      return globalFocused;
    }

    var candidateHandles = activeContext.FocusWindow == 0 ||
        activeContext.FocusWindow == activeContext.ForegroundWindow
        ? new[] { activeContext.ForegroundWindow }
        : new[] { activeContext.FocusWindow, activeContext.ForegroundWindow };
    foreach (var handle in candidateHandles)
    {
      var candidate = FindFocusedElement(handle);
      if (candidate is not null &&
          TryGetProcessId(candidate) == foregroundProcessId)
      {
        return candidate;
      }
    }

    throw new CaptureException(
        "focusUnavailable",
        "UI Automation did not expose a focused element in the foreground process.");
  }

  private static AutomationElement? FindFocusedElement(nint window)
  {
    try
    {
      var root = AutomationElement.FromHandle(window);
      var condition = new PropertyCondition(
          AutomationElement.HasKeyboardFocusProperty,
          true);
      return root.FindFirst(TreeScope.Subtree, condition);
    }
    catch
    {
      return null;
    }
  }

  private static int GetProcessId(nint window)
  {
    return NativeMethods.GetWindowThreadProcessId(window, out var processId) == 0
        ? 0
        : checked((int)processId);
  }

  private static int TryGetProcessId(AutomationElement element)
  {
    try
    {
      return element.Current.ProcessId;
    }
    catch
    {
      return 0;
    }
  }
}
