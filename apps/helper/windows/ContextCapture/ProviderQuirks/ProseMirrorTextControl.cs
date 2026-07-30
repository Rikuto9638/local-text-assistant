using System.Windows.Automation;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture.ProviderQuirks;

internal static class ProseMirrorTextControl
{
  internal static bool IsStructurallyEmpty(AutomationElement element)
  {
    try
    {
      var className = element.Current.ClassName;
      if (!className.Contains("ProseMirror", StringComparison.Ordinal))
      {
        return false;
      }

      if (className.Split(
              (char[]?)null,
              StringSplitOptions.RemoveEmptyEntries).Contains(
                  "is-empty",
                  StringComparer.Ordinal))
      {
        return true;
      }

      var trailingBreak = element.FindFirst(
          TreeScope.Descendants,
          new PropertyCondition(
              AutomationElement.ClassNameProperty,
              "ProseMirror-trailingBreak"));
      return trailingBreak is not null;
    }
    catch
    {
      return false;
    }
  }
}
