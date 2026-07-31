using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Text;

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

      var placeholder = element.FindFirst(
          TreeScope.Descendants,
          new PropertyCondition(
              AutomationElement.ClassNameProperty,
              "placeholder"));
      if (placeholder is not null && IsVisible(placeholder))
      {
        return true;
      }

      var trailingBreak = element.FindFirst(
          TreeScope.Descendants,
          new PropertyCondition(
              AutomationElement.ClassNameProperty,
              "ProseMirror-trailingBreak"));
      if (trailingBreak is null)
      {
        return false;
      }
      if (element.TryGetCurrentPattern(TextPattern.Pattern, out var pattern) &&
          pattern is TextPattern textPattern)
      {
        return string.IsNullOrWhiteSpace(textPattern.DocumentRange.GetText(4096));
      }
      return true;
    }
    catch
    {
      return false;
    }
  }

  internal static bool TryReadScopedContext(
      AutomationElement element,
      TextPatternRange caret,
      int limit,
      out ProseMirrorEditableContext context)
  {
    context = new ProseMirrorEditableContext(
        string.Empty,
        string.Empty,
        false,
        false,
        "unknown");
    if (!IsProseMirror(element) || !SelectionReader.IsDegenerate(caret))
    {
      return false;
    }
    if (IsStructurallyEmpty(element))
    {
      context = new ProseMirrorEditableContext(
          string.Empty,
          string.Empty,
          false,
          false,
          "end");
      return true;
    }

    try
    {
      if (limit < 0)
      {
        return false;
      }
      var bounds = element.Current.BoundingRectangle;
      if (bounds.IsEmpty ||
          !double.IsFinite(bounds.X) ||
          !double.IsFinite(bounds.Y) ||
          !double.IsFinite(bounds.Width) ||
          !double.IsFinite(bounds.Height) ||
          bounds.Width <= 0 ||
          bounds.Height <= 0)
      {
        return false;
      }

      var beforeRange = FindContainedRange(caret, bounds, limit + 1, true);
      var afterRange = FindContainedRange(caret, bounds, limit + 1, false);
      var before = beforeRange.Range.GetText(limit + 1);
      var after = afterRange.Range.GetText(limit + 1);
      var beforeTruncated = beforeRange.Units > limit || before.Length > limit;
      var afterTruncated = afterRange.Units > limit || after.Length > limit;
      if (before.Length > limit)
      {
        before = before[^limit..];
      }
      if (after.Length > limit)
      {
        after = after[..limit];
      }
      if (!afterTruncated && after.EndsWith('\n'))
      {
        after = after[..^1];
      }

      context = new ProseMirrorEditableContext(
          before,
          after,
          beforeTruncated,
          afterTruncated,
          after.Length == 0 && !afterTruncated
              ? "end"
              : before.Length == 0 && !beforeTruncated
                  ? "start"
                  : "middle");
      return true;
    }
    catch
    {
      return false;
    }
  }

  private static ScopedTextRange FindContainedRange(
      TextPatternRange caret,
      Rect bounds,
      int maximumUnits,
      bool beforeCaret)
  {
    var low = 0;
    var high = maximumUnits;
    while (low < high)
    {
      var candidate = low + ((high - low + 1) / 2);
      var scoped = CreateRange(caret, candidate, beforeCaret);
      if (scoped.Units == candidate && IsWithinBounds(scoped.Range, bounds))
      {
        low = candidate;
      }
      else
      {
        high = candidate - 1;
      }
    }
    return CreateRange(caret, low, beforeCaret);
  }

  private static ScopedTextRange CreateRange(
      TextPatternRange caret,
      int units,
      bool beforeCaret)
  {
    var range = caret.Clone();
    if (beforeCaret)
    {
      range.MoveEndpointByRange(
          TextPatternRangeEndpoint.End,
          caret,
          TextPatternRangeEndpoint.Start);
      var moved = range.MoveEndpointByUnit(
          TextPatternRangeEndpoint.Start,
          TextUnit.Character,
          -units);
      return new ScopedTextRange(range, Math.Abs(moved));
    }

    range.MoveEndpointByRange(
        TextPatternRangeEndpoint.Start,
        caret,
        TextPatternRangeEndpoint.End);
    var forward = range.MoveEndpointByUnit(
        TextPatternRangeEndpoint.End,
        TextUnit.Character,
        units);
    return new ScopedTextRange(range, Math.Abs(forward));
  }

  private static bool IsWithinBounds(
      TextPatternRange range,
      Rect bounds)
  {
    var rectangles = range.GetBoundingRectangles();
    foreach (var rectangle in rectangles)
    {
      if (!double.IsFinite(rectangle.X) ||
          !double.IsFinite(rectangle.Y) ||
          !double.IsFinite(rectangle.Width) ||
          !double.IsFinite(rectangle.Height) ||
          rectangle.Width <= 0 ||
          rectangle.Height <= 0)
      {
        continue;
      }

      var centerX = rectangle.X + (rectangle.Width / 2);
      var centerY = rectangle.Y + (rectangle.Height / 2);
      if (centerX < bounds.Left - 2 ||
          centerX > bounds.Right + 2 ||
          centerY < bounds.Top - 2 ||
          centerY > bounds.Bottom + 2)
      {
        return false;
      }
    }
    return true;
  }

  private static bool IsProseMirror(AutomationElement element)
  {
    try
    {
      return element.Current.ClassName.Contains(
          "ProseMirror",
          StringComparison.Ordinal);
    }
    catch
    {
      return false;
    }
  }

  private static bool IsVisible(AutomationElement element)
  {
    try
    {
      var bounds = element.Current.BoundingRectangle;
      return !element.Current.IsOffscreen &&
             !bounds.IsEmpty &&
             bounds.Width > 0 &&
             bounds.Height > 0;
    }
    catch
    {
      return false;
    }
  }

  private sealed record ScopedTextRange(TextPatternRange Range, int Units);
}

internal sealed record ProseMirrorEditableContext(
    string Before,
    string After,
    bool BeforeTruncated,
    bool AfterTruncated,
    string CaretPosition);
