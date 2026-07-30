using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.ContextCapture.ProviderQuirks;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class ContextCaptureReader
{
  private static readonly AutomationProperty? AriaPropertiesProperty =
      AutomationProperty.LookupById(30102);

  internal ContextInspection ReadInspection(CaptureRequestContext request)
  {
    var session = StartSession(request);
    var selection = SelectionReader.Read(
        session.TextProvider?.Pattern,
        request.Options.SelectedTextLimit,
        false);
    var input = InputReader.ReadInspection(
        session.FocusedElement,
        session.TextProvider,
        selection.RawRanges,
        request.Options.InputTextLimit);
    EnsureForegroundUnchanged(request);

    return new ContextInspection(
        Guid.NewGuid().ToString("D"),
        request.ActivationId,
        DateTimeOffset.UtcNow.ToString("O"),
        request.ActiveContext.Cursor,
        MetadataReader.ReadWindow(request.ActiveContext.ForegroundWindow),
        MetadataReader.ReadFocusedControl(
            session.FocusedElement,
            session.TextProvider?.Element),
        new SelectionInspection(
            selection.State.Status,
            selection.State.HasMeaningfulText,
            selection.State.Ranges.SelectMany(range => range.Rectangles).ToArray()),
        input,
        request.ActiveContext.Display);
  }

  internal SelectionContentCapture ReadSelection(CaptureRequestContext request)
  {
    var session = StartSession(request);
    var selection = SelectionReader.Read(
        session.TextProvider?.Pattern,
        request.Options.SelectedTextLimit,
        true);
    if (selection.State.Status != "present" ||
        !selection.State.HasMeaningfulText ||
        string.IsNullOrWhiteSpace(selection.State.SelectedText))
    {
      throw new CaptureException(
          "selectionEmpty",
          "The focused control does not have a meaningful selection.");
    }

    var surroundingText = InputReader.ReadSurroundingText(
        selection.RawRanges,
        request.Options.SurroundingTextLimit);
    EnsureForegroundUnchanged(request);
    var captureId = Guid.NewGuid().ToString("D");
    var capturedAt = DateTimeOffset.UtcNow.ToString("O");
    var window = MetadataReader.ReadWindow(request.ActiveContext.ForegroundWindow);
    var focusedControl = MetadataReader.ReadFocusedControl(
        session.FocusedElement,
        session.TextProvider?.Element);
    return new SelectionContentCapture(
        "selection",
        captureId,
        request.ActivationId,
        capturedAt,
        MetadataReader.ToTarget(window, focusedControl),
        new SelectionContent(
            selection.State.Ranges,
            selection.State.SelectedText,
            selection.State.SelectedTextTruncated),
        surroundingText);
  }

  internal InputContentCapture ReadInput(CaptureRequestContext request)
  {
    var session = StartSession(request);
    var selection = SelectionReader.Read(
        session.TextProvider?.Pattern,
        request.Options.SelectedTextLimit,
        false);
    var input = InputReader.ReadContent(
        session.FocusedElement,
        session.TextProvider,
        selection.RawRanges,
        request.Options.InputTextLimit);
    EnsureForegroundUnchanged(request);
    var captureId = Guid.NewGuid().ToString("D");
    var capturedAt = DateTimeOffset.UtcNow.ToString("O");
    var window = MetadataReader.ReadWindow(request.ActiveContext.ForegroundWindow);
    var focusedControl = MetadataReader.ReadFocusedControl(
        session.FocusedElement,
        session.TextProvider?.Element);
    if (!focusedControl.IsEditable)
    {
      throw new CaptureException(
          "inputUnavailable",
          "The focused editable control text is unavailable.");
    }

    return new InputContentCapture(
        "input",
        captureId,
        request.ActivationId,
        capturedAt,
        MetadataReader.ToTarget(window, focusedControl),
        input);
  }

  internal InsertionContextCapture ReadInsertion(CaptureRequestContext request)
  {
    var session = StartSession(request);
    var selection = SelectionReader.Read(
        session.TextProvider?.Pattern,
        request.Options.SelectedTextLimit,
        false);
    var input = InputReader.ReadInsertion(
        session.FocusedElement,
        session.TextProvider,
        selection.RawRanges,
        request.Options.InputTextLimit);
    EnsureForegroundUnchanged(request);
    var captureId = Guid.NewGuid().ToString("D");
    var capturedAt = DateTimeOffset.UtcNow.ToString("O");
    var window = MetadataReader.ReadWindow(request.ActiveContext.ForegroundWindow);
    var focusedControl = MetadataReader.ReadFocusedControl(
        session.FocusedElement,
        session.TextProvider?.Element);
    if (!focusedControl.IsEditable)
    {
      throw new CaptureException(
          "inputUnavailable",
          "The focused insertion context is unavailable.");
    }

    return new InsertionContextCapture(
        "insertion",
        captureId,
        request.ActivationId,
        capturedAt,
        MetadataReader.ToTarget(window, focusedControl),
        input);
  }

  internal EditableContextCapture ReadEditable(CaptureRequestContext request)
  {
    var session = StartSession(request);
    var textProvider =
        TextProviderResolver.ResolveFocused(
            session.FocusedElement,
            request.ActiveContext.ForegroundWindow) ??
        session.TextProvider;
    var selection = SelectionReader.Read(
        textProvider?.Pattern,
        request.Options.SelectedTextLimit,
        false);
    var window = MetadataReader.ReadWindow(request.ActiveContext.ForegroundWindow);
    var focusedControl = MetadataReader.ReadFocusedControl(
        session.FocusedElement,
        session.TextProvider?.Element);
    var isPassword = ReadIsPassword(session.FocusedElement);
    var caretRect = InputReader.ReadCaretRect(
        textProvider,
        selection.RawRanges) ?? request.ActiveContext.CaretRect;

    var before = string.Empty;
    var after = string.Empty;
    var beforeTruncated = false;
    var afterTruncated = false;
    var caretPosition = "unknown";
    var selectionStatus = selection.State.Status;
    if (selection.State.Status == "empty" && selection.RawRanges.Length == 1)
    {
      (before, beforeTruncated) = SelectionReader.ReadContextBefore(
          selection.RawRanges[0],
          request.Options.SurroundingTextLimit);
      (after, afterTruncated) = SelectionReader.ReadContextAfter(
          selection.RawRanges[0],
          request.Options.SurroundingTextLimit);
      if (ProseMirrorTextControl.TryReadScopedContext(
          session.FocusedElement,
          selection.RawRanges[0],
          request.Options.SurroundingTextLimit,
          out var proseMirrorContext))
      {
        before = proseMirrorContext.Before;
        after = proseMirrorContext.After;
        beforeTruncated = proseMirrorContext.BeforeTruncated;
        afterTruncated = proseMirrorContext.AfterTruncated;
        caretPosition = proseMirrorContext.CaretPosition;
        selectionStatus = "empty";
      }
      else if (TryScopeValueContext(
          session.FocusedElement,
          before,
          after,
          request.Options.SurroundingTextLimit,
          out var scopedContext))
      {
        before = scopedContext.Before;
        after = scopedContext.After;
        beforeTruncated = scopedContext.BeforeTruncated;
        afterTruncated = scopedContext.AfterTruncated;
        caretPosition = scopedContext.CaretPosition;
        selectionStatus = scopedContext.SelectionStatus;
      }
      else
      {
        caretPosition = ReadCaretPosition(
            textProvider?.Pattern,
            selection.RawRanges[0],
            before,
            after,
            beforeTruncated,
            afterTruncated);
      }
    }
    else if (TryReadValueContext(
        session.FocusedElement,
        request.ActiveContext.FocusWindow,
        request.Options.SurroundingTextLimit,
        out var valueContext))
    {
      before = valueContext.Before;
      after = valueContext.After;
      beforeTruncated = valueContext.BeforeTruncated;
      afterTruncated = valueContext.AfterTruncated;
      caretPosition = valueContext.CaretPosition;
      selectionStatus = valueContext.SelectionStatus;
    }

    EnsureForegroundUnchanged(request);
    return new EditableContextCapture(
        Guid.NewGuid().ToString("D"),
        DateTimeOffset.UtcNow.ToString("O"),
        MetadataReader.ToTarget(window, focusedControl),
        new EditableInputContext(
            before,
            after,
            beforeTruncated,
            afterTruncated,
            ReadInputMode(
                session.FocusedElement,
                textProvider,
                request.ActiveContext.FocusWindow),
            caretPosition,
            caretRect),
        new EditableSelectionContext(selectionStatus),
        new EditableControlContext(
            focusedControl.IsEditable,
            focusedControl.IsReadOnly,
            isPassword));
  }

  private static CaptureSession StartSession(CaptureRequestContext request)
  {
    EnsureForegroundUnchanged(request, "before capture started");
    TextProviderResolver.Prime(
        request.ActiveContext.FocusWindow != 0
            ? request.ActiveContext.FocusWindow
            : request.ActiveContext.ForegroundWindow);

    AutomationElement focusedElement;
    try
    {
      focusedElement = FocusedElementResolver.Resolve(request.ActiveContext);
    }
    catch (CaptureException)
    {
      throw;
    }
    catch (Exception exception)
    {
      throw new CaptureException(
          "automationFailed",
          "Could not read the focused UI Automation element.",
          exception);
    }

    return new CaptureSession(
        request,
        focusedElement,
        TextProviderResolver.Resolve(focusedElement, request.ActiveContext));
  }

  private static bool ReadIsPassword(AutomationElement element)
  {
    var current = element;
    while (current is not null)
    {
      try
      {
        if (current.Current.IsPassword)
        {
          return true;
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch
      {
        return false;
      }
    }
    return false;
  }

  private static string ReadCaretPosition(
      TextPattern? pattern,
      TextPatternRange caret,
      string before,
      string after,
      bool beforeTruncated,
      bool afterTruncated)
  {
    if (pattern is not null)
    {
      try
      {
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
      }
    }
    return after.Length == 0 && !afterTruncated
        ? "end"
        : before.Length == 0 && !beforeTruncated
            ? "start"
            : "middle";
  }

  private static string ReadInputMode(
      AutomationElement focusedElement,
      TextProvider? provider,
      nint focusWindow)
  {
    var current = focusedElement;
    while (current is not null)
    {
      try
      {
        var ariaProperties = AriaPropertiesProperty is null
            ? string.Empty
            : current.GetCurrentPropertyValue(AriaPropertiesProperty) as string ??
              string.Empty;
        if (ariaProperties.Contains("multiline=true", StringComparison.OrdinalIgnoreCase))
        {
          return "multiLine";
        }
        if (ariaProperties.Contains("multiline=false", StringComparison.OrdinalIgnoreCase))
        {
          return "singleLine";
        }
        if (current.TryGetCurrentPattern(ValuePattern.Pattern, out _))
        {
          var className = current.Current.ClassName;
          if (focusWindow != 0 &&
              (className.Contains("Edit", StringComparison.OrdinalIgnoreCase) ||
               className.Contains("Rich", StringComparison.OrdinalIgnoreCase)))
          {
            var style = NativeMethods.GetWindowLongPtr(
                focusWindow,
                NativeMethods.GwlStyle).ToInt64();
            return (style & NativeMethods.EsMultiline) != 0
                ? "multiLine"
                : "singleLine";
          }
          return "singleLine";
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch
      {
        break;
      }
    }
    return provider is null ? "unknown" : "multiLine";
  }

  private static bool TryReadValueContext(
      AutomationElement focusedElement,
      nint focusWindow,
      int limit,
      out ValueEditableContext context)
  {
    context = new ValueEditableContext(
        string.Empty,
        string.Empty,
        false,
        false,
        "unknown",
        "unavailable");
    if (focusWindow == 0)
    {
      return false;
    }

    var current = focusedElement;
    while (current is not null)
    {
      try
      {
        if (current.TryGetCurrentPattern(ValuePattern.Pattern, out var value) &&
            value is ValuePattern valuePattern)
        {
          var text = valuePattern.Current.Value;
          NativeMethods.SendMessage(
              focusWindow,
              NativeMethods.EmGetSel,
              out var selectionStart,
              out var selectionEnd);
          if (selectionStart > text.Length || selectionEnd > text.Length)
          {
            return false;
          }
          var start = checked((int)selectionStart);
          var end = checked((int)selectionEnd);
          var beforeStart = Math.Max(0, start - limit);
          var afterEnd = Math.Min(text.Length, end + limit);
          context = new ValueEditableContext(
              text[beforeStart..start],
              text[end..afterEnd],
              beforeStart > 0,
              afterEnd < text.Length,
              end == text.Length ? "end" : start == 0 ? "start" : "middle",
              start == end ? "empty" : "present");
          return true;
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch
      {
        return false;
      }
    }
    return false;
  }

  private static bool TryScopeValueContext(
      AutomationElement focusedElement,
      string providerBefore,
      string providerAfter,
      int limit,
      out ValueEditableContext context)
  {
    context = new ValueEditableContext(
        string.Empty,
        string.Empty,
        false,
        false,
        "unknown",
        "unavailable");
    try
    {
      if (!focusedElement.TryGetCurrentPattern(ValuePattern.Pattern, out var value) ||
          value is not ValuePattern valuePattern)
      {
        return false;
      }

      var text = valuePattern.Current.Value;
      var matchingSplit = -1;
      for (var split = 0; split <= text.Length; split++)
      {
        var beforeLength = Math.Min(split, providerBefore.Length);
        var afterLength = Math.Min(text.Length - split, providerAfter.Length);
        if (!providerBefore.EndsWith(
                text.AsSpan(split - beforeLength, beforeLength),
                StringComparison.Ordinal) ||
            !providerAfter.StartsWith(
                text.AsSpan(split, afterLength),
                StringComparison.Ordinal))
        {
          continue;
        }
        if (matchingSplit >= 0)
        {
          return false;
        }
        matchingSplit = split;
      }
      if (matchingSplit < 0)
      {
        return false;
      }

      var beforeStart = Math.Max(0, matchingSplit - limit);
      var afterEnd = Math.Min(text.Length, matchingSplit + limit);
      context = new ValueEditableContext(
          text[beforeStart..matchingSplit],
          text[matchingSplit..afterEnd],
          beforeStart > 0,
          afterEnd < text.Length,
          matchingSplit == text.Length
              ? "end"
              : matchingSplit == 0
                  ? "start"
                  : "middle",
          "empty");
      return true;
    }
    catch
    {
      return false;
    }
  }

  private static void EnsureForegroundUnchanged(
      CaptureRequestContext request,
      string phase = "during capture")
  {
    if (NativeMethods.GetForegroundWindow() != request.ActiveContext.ForegroundWindow)
    {
      throw new CaptureException(
          "foregroundChanged",
          $"The foreground window changed {phase}.");
    }
  }
}

internal sealed record ValueEditableContext(
    string Before,
    string After,
    bool BeforeTruncated,
    bool AfterTruncated,
    string CaretPosition,
    string SelectionStatus);
