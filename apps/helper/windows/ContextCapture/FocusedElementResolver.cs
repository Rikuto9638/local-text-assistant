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
      var current = AutomationElement.FromHandle(activeContext.FocusWindow);
      var foundFocusedDescendant = false;
      var condition = new PropertyCondition(
          AutomationElement.HasKeyboardFocusProperty,
          true);
      while (true)
      {
        var child = current.FindFirst(TreeScope.Children, condition);
        if (child is null)
        {
          break;
        }
        current = child;
        foundFocusedDescendant = true;
      }

      return foundFocusedDescendant ? current : globalFocused;
    }
    catch
    {
      return globalFocused;
    }
  }
}
