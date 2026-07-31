using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class SelectionReader
{
  internal static SelectionReadResult Read(
      TextPattern? pattern,
      int limit,
      bool includeText)
  {
    if (pattern is null)
    {
      return new SelectionReadResult(
          new SelectionState("unavailable", false, [], string.Empty, false),
          []);
    }

    TextPatternRange[] rawRanges;
    try
    {
      rawRanges = pattern.GetSelection() ?? [];
    }
    catch
    {
      return new SelectionReadResult(
          new SelectionState("unavailable", false, [], string.Empty, false),
          []);
    }

    var selectedRanges = rawRanges
        .Where(range => !IsDegenerate(range))
        .ToArray();
    if (selectedRanges.Length == 0)
    {
      return new SelectionReadResult(
          new SelectionState("empty", false, [], string.Empty, false),
          rawRanges);
    }

    var ranges = new List<ContextTextRange>(selectedRanges.Length);
    var remaining = limit;
    var totalTruncated = false;
    var hasMeaningfulText = false;
    for (var index = 0; index < selectedRanges.Length; index++)
    {
      if (index > 0 && remaining >= 0)
      {
        remaining -= 1;
      }
      if (remaining == 0)
      {
        totalTruncated = true;
        break;
      }

      var text = ReadText(selectedRanges[index], remaining, out var truncated);
      hasMeaningfulText |= !string.IsNullOrWhiteSpace(text);
      ranges.Add(new ContextTextRange(
          includeText ? text : string.Empty,
          ReadRectangles(selectedRanges[index]),
          includeText && truncated));
      if (remaining >= 0)
      {
        remaining -= text.Length;
      }
      totalTruncated |= includeText && truncated;
    }

    return new SelectionReadResult(
        new SelectionState(
            "present",
            hasMeaningfulText,
            ranges.ToArray(),
            includeText ? string.Join("\n", ranges.Select(range => range.Text)) : string.Empty,
            totalTruncated),
        rawRanges);
  }

  internal static bool IsDegenerate(TextPatternRange range)
  {
    return range.CompareEndpoints(
        TextPatternRangeEndpoint.Start,
        range,
        TextPatternRangeEndpoint.End) == 0;
  }

  internal static string ReadText(
      TextPatternRange range,
      int limit,
      out bool truncated)
  {
    if (limit < 0)
    {
      truncated = false;
      return range.GetText(-1);
    }
    if (limit == 0)
    {
      truncated = true;
      return string.Empty;
    }
    var text = range.GetText(limit + 1);
    truncated = text.Length > limit;
    return truncated ? text[..limit] : text;
  }

  internal static PhysicalRect[] ReadRectangles(TextPatternRange range)
  {
    try
    {
      var values = range.GetBoundingRectangles();
      var rectangles = new List<PhysicalRect>(values.Length);
      foreach (var value in values)
      {
        if (!double.IsFinite(value.X) ||
            !double.IsFinite(value.Y) ||
            !double.IsFinite(value.Width) ||
            !double.IsFinite(value.Height) ||
            value.Width <= 0 ||
            value.Height <= 0)
        {
          continue;
        }
        rectangles.Add(new PhysicalRect(
            (int)Math.Round(value.X),
            (int)Math.Round(value.Y),
            Math.Max(1, (int)Math.Round(value.Width)),
            Math.Max(1, (int)Math.Round(value.Height))));
      }
      return rectangles.ToArray();
    }
    catch
    {
      return [];
    }
  }

  internal static (string Text, bool Truncated) ReadContextBefore(
      TextPatternRange range,
      TextPatternRange? documentRange,
      int limit)
  {
    if (limit == 0)
    {
      return (string.Empty, false);
    }
    try
    {
      var context = range.Clone();
      if (limit < 0)
      {
        if (documentRange is null)
        {
          context.ExpandToEnclosingUnit(TextUnit.Document);
        }
        else
        {
          context = documentRange.Clone();
        }
        context.MoveEndpointByRange(
            TextPatternRangeEndpoint.End,
            range,
            TextPatternRangeEndpoint.Start);
        return (context.GetText(-1), false);
      }
      context.MoveEndpointByRange(
          TextPatternRangeEndpoint.End,
          range,
          TextPatternRangeEndpoint.Start);
      context.MoveEndpointByUnit(
          TextPatternRangeEndpoint.Start,
          TextUnit.Character,
          -(limit + 1));
      if (documentRange is not null &&
          context.CompareEndpoints(
              TextPatternRangeEndpoint.Start,
              documentRange,
              TextPatternRangeEndpoint.Start) < 0)
      {
        context.MoveEndpointByRange(
            TextPatternRangeEndpoint.Start,
            documentRange,
            TextPatternRangeEndpoint.Start);
      }
      var text = context.GetText(limit + 1);
      var truncated = text.Length > limit;
      return (truncated ? text[^limit..] : text, truncated);
    }
    catch
    {
      return (string.Empty, false);
    }
  }

  internal static (string Text, bool Truncated) ReadContextAfter(
      TextPatternRange range,
      TextPatternRange? documentRange,
      int limit)
  {
    if (limit == 0)
    {
      return (string.Empty, false);
    }
    try
    {
      var context = range.Clone();
      if (limit < 0)
      {
        if (documentRange is null)
        {
          context.ExpandToEnclosingUnit(TextUnit.Document);
        }
        else
        {
          context = documentRange.Clone();
        }
        context.MoveEndpointByRange(
            TextPatternRangeEndpoint.Start,
            range,
            TextPatternRangeEndpoint.End);
        return (context.GetText(-1), false);
      }
      context.MoveEndpointByRange(
          TextPatternRangeEndpoint.Start,
          range,
          TextPatternRangeEndpoint.End);
      context.MoveEndpointByUnit(
          TextPatternRangeEndpoint.End,
          TextUnit.Character,
          limit + 1);
      if (documentRange is not null &&
          context.CompareEndpoints(
              TextPatternRangeEndpoint.End,
              documentRange,
              TextPatternRangeEndpoint.End) > 0)
      {
        context.MoveEndpointByRange(
            TextPatternRangeEndpoint.End,
            documentRange,
            TextPatternRangeEndpoint.End);
      }
      var text = context.GetText(limit + 1);
      var truncated = text.Length > limit;
      return (truncated ? text[..limit] : text, truncated);
    }
    catch
    {
      return (string.Empty, false);
    }
  }
}
