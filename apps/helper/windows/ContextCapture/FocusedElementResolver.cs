using System.Windows.Automation;
using LocalTextAssistant.NativeHelper.Windows.Win32;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class FocusedElementResolver
{
  internal static AutomationElement Resolve(ActiveContext activeContext)
  {
    var globalFocused = AutomationElement.FocusedElement
        ?? throw new CaptureException(
            "automationFailed",
            "UI Automation did not return a focused element.");
    if (activeContext.FocusWindow == 0)
    {
      return globalFocused;
    }

    try
    {
      var root = AutomationElement.FromHandle(activeContext.FocusWindow);
      var condition = new PropertyCondition(
          AutomationElement.HasKeyboardFocusProperty,
          true);
      return root.FindFirst(TreeScope.Descendants, condition) ?? globalFocused;
    }
    catch
    {
      return globalFocused;
    }
  }
}
