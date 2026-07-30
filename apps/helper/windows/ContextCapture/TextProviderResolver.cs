using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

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
    if (!BelongsToForegroundProcess(focusedProvider, activeContext.ForegroundWindow))
    {
      focusedProvider = null;
    }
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
      if (!BelongsToForegroundProcess(pointProvider, activeContext.ForegroundWindow))
      {
        pointProvider = null;
      }
      if (HasMeaningfulSelection(pointProvider?.Pattern))
      {
        return pointProvider;
      }
    }
    catch
    {
      // UI Automation metadata is best-effort.
    }

    var selectedProvider = FindSelectedTextProvider(focusedElement);
    if (!BelongsToForegroundProcess(selectedProvider, activeContext.ForegroundWindow))
    {
      selectedProvider = null;
    }
    return selectedProvider ?? focusedProvider ?? pointProvider;
  }

  internal static TextProvider? ResolveFocused(
      AutomationElement focusedElement,
      nint foregroundWindow)
  {
    try
    {
      if (focusedElement.TryGetCurrentPattern(TextPattern.Pattern, out var pattern) &&
          pattern is TextPattern textPattern)
      {
        var provider = new TextProvider(focusedElement, textPattern);
        return BelongsToForegroundProcess(provider, foregroundWindow)
            ? provider
            : null;
      }
    }
    catch
    {
      // Fall through to the nearest ancestor provider.
    }
    var fallback = FindTextPatternUp(focusedElement);
    return BelongsToForegroundProcess(fallback, foregroundWindow)
        ? fallback
        : null;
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

  private static bool BelongsToForegroundProcess(
      TextProvider? provider,
      nint foregroundWindow)
  {
    if (provider is null ||
        NativeMethods.GetWindowThreadProcessId(foregroundWindow, out var processId) == 0)
    {
      return false;
    }
    try
    {
      return provider.Element.Current.ProcessId == checked((int)processId);
    }
    catch
    {
      return false;
    }
  }

  private static TextProvider? FindSelectedTextProvider(
      AutomationElement focusedElement)
  {
    try
    {
      var condition = new PropertyCondition(
          AutomationElement.IsTextPatternAvailableProperty,
          true);
      var candidates = focusedElement.FindAll(TreeScope.Descendants, condition);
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
