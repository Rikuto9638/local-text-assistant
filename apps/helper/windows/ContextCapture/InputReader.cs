using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.ContextCapture.ProviderQuirks;
using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class InputReader
{
  internal static InputInspection ReadInspection(
      AutomationElement focusedElement,
      TextProvider? provider,
      TextPatternRange[] rawRanges,
      int inputTextLimit)
  {
    var inputText = ReadInputText(focusedElement, inputTextLimit);
    return new InputInspection(
        ToContentStatus(inputText),
        ReadCaretRect(provider, rawRanges),
        ReadCaretPosition(provider?.Pattern, rawRanges));
  }

  internal static InputContent ReadContent(
      AutomationElement focusedElement,
      TextProvider? provider,
      TextPatternRange[] rawRanges,
      int inputTextLimit)
  {
    var inputText = ReadInputText(focusedElement, inputTextLimit);
    if (!inputText.Found)
    {
      throw new CaptureException(
          "inputUnavailable",
          "The focused editable control text is unavailable.");
    }
    return new InputContent(
        inputText.Text,
        inputText.Truncated,
        ReadCaretRect(provider, rawRanges));
  }

  internal static InsertionContext ReadInsertion(
      AutomationElement focusedElement,
      TextProvider? provider,
      TextPatternRange[] rawRanges,
      int inputTextLimit)
  {
    var inputText = ReadInputText(focusedElement, inputTextLimit);
    if (!inputText.Found)
    {
      throw new CaptureException(
          "inputUnavailable",
          "The focused insertion context is unavailable.");
    }
    return new InsertionContext(
        ToContentStatus(inputText),
        ReadCaretRect(provider, rawRanges));
  }

  internal static SurroundingTextContent ReadSurroundingText(
      TextPattern? pattern,
      TextPatternRange[] rawRanges,
      int limit)
  {
    if (rawRanges.Length == 0)
    {
      return new SurroundingTextContent(string.Empty, string.Empty, false, false);
    }

    var selectedRanges = rawRanges
        .Where(range => !SelectionReader.IsDegenerate(range))
        .ToArray();
    var first = selectedRanges.FirstOrDefault() ?? rawRanges[0];
    var last = selectedRanges.LastOrDefault() ?? rawRanges[^1];
    TextPatternRange? documentRange = null;
    try
    {
      documentRange = pattern?.DocumentRange;
    }
    catch
    {
      // The range readers retain their existing provider-scoped fallback.
    }
    var (before, beforeTruncated) =
        SelectionReader.ReadContextBefore(first, documentRange, limit);
    var (after, afterTruncated) =
        SelectionReader.ReadContextAfter(last, documentRange, limit);
    return new SurroundingTextContent(
        before,
        after,
        beforeTruncated,
        afterTruncated);
  }

  internal static bool TryReadTextPatternReadOnly(
      TextPattern pattern,
      out bool isReadOnly)
  {
    try
    {
      var value = pattern.DocumentRange.GetAttributeValue(TextPattern.IsReadOnlyAttribute);
      if (value is bool result)
      {
        isReadOnly = result;
        return true;
      }
    }
    catch
    {
      // The caller can continue with other supported editability patterns.
    }

    isReadOnly = false;
    return false;
  }

  internal static InputTextReadResult ReadInputText(
      AutomationElement focusedElement,
      int limit)
  {
    var current = focusedElement;
    while (current is not null)
    {
      try
      {
        var controlType = current.Current.ControlType;
        if (controlType == ControlType.Edit || controlType == ControlType.ComboBox)
        {
          if (ProseMirrorTextControl.IsStructurallyEmpty(current))
          {
            return new InputTextReadResult(true, string.Empty, false);
          }

          if (current.TryGetCurrentPattern(ValuePattern.Pattern, out var value) &&
              value is ValuePattern valuePattern)
          {
            return LimitInputText(valuePattern.Current.Value, limit);
          }
        }
        if (current.Current.IsKeyboardFocusable &&
            current.TryGetCurrentPattern(TextPattern.Pattern, out var text) &&
            text is TextPattern textPattern &&
            TryReadTextPatternReadOnly(textPattern, out var textReadOnly) &&
            !textReadOnly)
        {
          if (ProseMirrorTextControl.IsStructurallyEmpty(current))
          {
            return new InputTextReadResult(true, string.Empty, false);
          }

          var inputText = SelectionReader.ReadText(
              textPattern.DocumentRange,
              limit,
              out var truncated);
          return new InputTextReadResult(true, inputText, truncated);
        }
        if (controlType == ControlType.Document || controlType == ControlType.Window)
        {
          return new InputTextReadResult(false, string.Empty, false);
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch
      {
        return new InputTextReadResult(false, string.Empty, false);
      }
    }

    return new InputTextReadResult(false, string.Empty, false);
  }

  internal static string ToContentStatus(InputTextReadResult inputText)
  {
    return inputText.Found
        ? string.IsNullOrWhiteSpace(inputText.Text) ? "empty" : "nonEmpty"
        : "unknown";
  }

  internal static PhysicalRect? ReadCaretRect(
      TextProvider? provider,
      TextPatternRange[] rawRanges)
  {
    if (provider is null || rawRanges.Length == 0)
    {
      return null;
    }

    var hasSelection = rawRanges.Any(range => !SelectionReader.IsDegenerate(range));
    if (hasSelection)
    {
      return null;
    }

    var caretRect = SelectionReader.ReadRectangles(rawRanges[0]).FirstOrDefault();
    return caretRect ?? ReadAdjacentCaretRect(rawRanges[0]);
  }

  private static string ReadCaretPosition(
      TextPattern? pattern,
      TextPatternRange[] rawRanges)
  {
    if (pattern is null ||
        rawRanges.Length != 1 ||
        !SelectionReader.IsDegenerate(rawRanges[0]))
    {
      return "unknown";
    }
    try
    {
      var caret = rawRanges[0];
      var document = pattern.DocumentRange;
      if (caret.CompareEndpoints(
          TextPatternRangeEndpoint.End,
          document,
          TextPatternRangeEndpoint.End) == 0)
      {
        return "end";
      }
      if (caret.CompareEndpoints(
          TextPatternRangeEndpoint.Start,
          document,
          TextPatternRangeEndpoint.Start) == 0)
      {
        return "start";
      }
      return "middle";
    }
    catch
    {
      return "unknown";
    }
  }

  private static PhysicalRect? ReadAdjacentCaretRect(TextPatternRange caret)
  {
    try
    {
      var before = caret.Clone();
      before.MoveEndpointByRange(
          TextPatternRangeEndpoint.End,
          caret,
          TextPatternRangeEndpoint.Start);
      if (before.MoveEndpointByUnit(
              TextPatternRangeEndpoint.Start,
              TextUnit.Character,
              -1) != 0)
      {
        var rectangle = SelectionReader.ReadRectangles(before).LastOrDefault();
        if (rectangle is not null)
        {
          return rectangle with
          {
            X = rectangle.X + rectangle.Width,
            Width = 1,
          };
        }
      }

      var after = caret.Clone();
      after.MoveEndpointByRange(
          TextPatternRangeEndpoint.Start,
          caret,
          TextPatternRangeEndpoint.End);
      if (after.MoveEndpointByUnit(
              TextPatternRangeEndpoint.End,
              TextUnit.Character,
              1) != 0)
      {
        var rectangle = SelectionReader.ReadRectangles(after).FirstOrDefault();
        if (rectangle is not null)
        {
          return rectangle with { Width = 1 };
        }
      }
    }
    catch
    {
      // The provider does not expose geometry for a neighboring character.
    }
    return null;
  }

  private static InputTextReadResult LimitInputText(string text, int limit)
  {
    if (limit < 0)
    {
      return new InputTextReadResult(true, text, false);
    }
    var truncated = text.Length > limit;
    return new InputTextReadResult(
        true,
        truncated ? text[..limit] : text,
        truncated);
  }
}
