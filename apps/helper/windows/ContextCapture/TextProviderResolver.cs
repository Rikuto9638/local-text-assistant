using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.Win32;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class TextProviderResolver
{
  internal static void Prime(nint foregroundWindow)
  {
    try
    {
      var window = AutomationElement.FromHandle(foregroundWindow);
      var condition = new PropertyCondition(
          AutomationElement.IsTextPatternAvailableProperty,
          true);
      var element = window.FindFirst(TreeScope.Descendants, condition);
      if (element is not null &&
          element.TryGetCurrentPattern(TextPattern.Pattern, out var pattern) &&
          pattern is TextPattern textPattern)
      {
        _ = textPattern.SupportedTextSelection;
      }
    }
    catch
    {
      // Some providers initialize text accessibility only after this query.
      // Normal provider discovery below reports any remaining failure.
    }
  }

  internal static TextProvider? Resolve(
      AutomationElement focusedElement,
      ActiveContext activeContext)
  {
    var focusedProvider = FindTextPatternUp(focusedElement);
    if (HasMeaningfulSelection(focusedProvider?.Pattern))
    {
      return focusedProvider;
    }

    TextProvider? pointProvider = null;
    try
    {
      var pointElement = AutomationElement.FromPoint(
          new System.Windows.Point(
              activeContext.Cursor.X,
              activeContext.Cursor.Y));
      pointProvider = FindTextPatternUp(pointElement);
      if (HasMeaningfulSelection(pointProvider?.Pattern))
      {
        return pointProvider;
      }
    }
    catch
    {
      // UI Automation metadata is best-effort.
    }

    var selectedProvider = FindSelectedTextProvider(activeContext.ForegroundWindow);
    return selectedProvider ?? focusedProvider ?? pointProvider;
  }

  private static TextProvider? FindTextPatternUp(AutomationElement? element)
  {
    var current = element;
    TextProvider? fallback = null;
    while (current is not null)
    {
      try
      {
        if (current.TryGetCurrentPattern(TextPattern.Pattern, out var pattern) &&
            pattern is TextPattern textPattern)
        {
          var provider = new TextProvider(current, textPattern);
          fallback ??= provider;
          if (SupportsTextSelection(textPattern))
          {
            return provider;
          }
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch
      {
        return fallback;
      }
    }
    return fallback;
  }

  private static TextProvider? FindSelectedTextProvider(nint foregroundWindow)
  {
    try
    {
      var window = AutomationElement.FromHandle(foregroundWindow);
      var condition = new PropertyCondition(
          AutomationElement.IsTextPatternAvailableProperty,
          true);
      var candidates = window.FindAll(TreeScope.Descendants, condition);
      foreach (AutomationElement candidate in candidates)
      {
        try
        {
          if (candidate.TryGetCurrentPattern(TextPattern.Pattern, out var pattern) &&
              pattern is TextPattern textPattern &&
              HasMeaningfulSelection(textPattern))
          {
            return new TextProvider(candidate, textPattern);
          }
        }
        catch
        {
          // Continue with the remaining candidates.
        }
      }
    }
    catch
    {
      // The focused and pointer providers remain valid fallbacks.
    }
    return null;
  }

  private static bool HasMeaningfulSelection(TextPattern? pattern)
  {
    if (pattern is null || !SupportsTextSelection(pattern))
    {
      return false;
    }
    try
    {
      return pattern.GetSelection().Any(range =>
          !SelectionReader.IsDegenerate(range) &&
          !string.IsNullOrWhiteSpace(range.GetText(256)));
    }
    catch
    {
      return false;
    }
  }

  private static bool SupportsTextSelection(TextPattern pattern)
  {
    try
    {
      return pattern.SupportedTextSelection != SupportedTextSelection.None;
    }
    catch
    {
      return false;
    }
  }
}
