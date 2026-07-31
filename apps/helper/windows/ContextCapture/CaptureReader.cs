using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.ContextCapture.ProviderQuirks;
using LocalTextAssistant.NativeHelper.Windows.Input;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class CaptureReader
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
        session.TextProvider?.Pattern,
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
          textProvider?.Pattern.DocumentRange,
          request.Options.SurroundingTextLimit);
      (after, afterTruncated) = SelectionReader.ReadContextAfter(
          selection.RawRanges[0],
          textProvider?.Pattern.DocumentRange,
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
    if (selectionStatus == "empty" &&
        before.Length > 0 &&
        after.Length == 0 &&
        !afterTruncated)
    {
      caretPosition = "end";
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

  internal RichContextCapture ReadRich(
      CaptureRequestContext request,
      bool includeModelContext = true)
  {
    var session = StartSession(request);
    var provider =
        TextProviderResolver.ResolveFocused(
            session.FocusedElement,
            request.ActiveContext.ForegroundWindow) ??
        session.TextProvider;
    var isPassword = ReadIsPassword(session.FocusedElement);
    var selection = SelectionReader.Read(
        provider?.Pattern,
        request.Options.SelectedTextLimit,
        !isPassword);
    var window = MetadataReader.ReadWindow(request.ActiveContext.ForegroundWindow);
    var focusedControl = MetadataReader.ReadFocusedControl(
        session.FocusedElement,
        provider?.Element);
    var input = isPassword
        ? new InputTextReadResult(false, string.Empty, false)
        : InputReader.ReadInputText(
            session.FocusedElement,
            request.Options.InputTextLimit);
    var surrounding = ReadRichSurroundingText(
        provider?.Pattern,
        selection.RawRanges,
        request.Options.SurroundingTextLimit,
        isPassword);
    var document = isPassword
        ? new RichDocumentContent(
            "unavailable",
            string.Empty,
            0,
            false,
            "unavailable",
            string.Empty,
            0,
            false)
        : ReadDocument(
            provider?.Pattern,
            selection.RawRanges,
            request.Options.DocumentTextLimit);
    var ancestors = ReadAncestors(
        session.FocusedElement,
        request.Options.AccessibilityTreeDepthLimit);
    var accessibilityTree = includeModelContext
        ? AccessibilityTreeReader.Read(
            request.ActiveContext.ForegroundWindow,
            session.FocusedElement,
            request.Options)
        : new RichAccessibilityTree("disabled", [], 0, 0, false);
    var caretRect = InputReader.ReadCaretRect(provider, selection.RawRanges) ??
        request.ActiveContext.CaretRect;
    var caretPosition = "unknown";
    if (!isPassword &&
        request.Options.SurroundingTextLimit != 0 &&
        selection.State.Status == "empty" &&
        selection.RawRanges.Length == 1)
    {
      if (ProseMirrorTextControl.TryReadScopedContext(
          session.FocusedElement,
          selection.RawRanges[0],
          request.Options.SurroundingTextLimit,
          out var proseMirrorContext))
      {
        surrounding = new RichSurroundingTextContent(
            "available",
            proseMirrorContext.Before,
            proseMirrorContext.Before.Length,
            proseMirrorContext.After,
            proseMirrorContext.After.Length,
            proseMirrorContext.BeforeTruncated,
            proseMirrorContext.AfterTruncated);
        caretPosition = proseMirrorContext.CaretPosition;
      }
      else if (TryScopeValueContext(
          session.FocusedElement,
          surrounding.Before,
          surrounding.After,
          request.Options.SurroundingTextLimit,
          out var scopedContext))
      {
        surrounding = new RichSurroundingTextContent(
            "available",
            scopedContext.Before,
            scopedContext.Before.Length,
            scopedContext.After,
            scopedContext.After.Length,
            scopedContext.BeforeTruncated,
            scopedContext.AfterTruncated);
        caretPosition = scopedContext.CaretPosition;
      }
      else
      {
        caretPosition = ReadCaretPosition(
            provider?.Pattern,
            selection.RawRanges[0],
            surrounding.Before,
            surrounding.After,
            surrounding.BeforeTruncated,
            surrounding.AfterTruncated);
      }
    }
    else if (!isPassword &&
             request.Options.SurroundingTextLimit != 0 &&
             TryReadValueContext(
                 session.FocusedElement,
                 request.ActiveContext.FocusWindow,
                 request.Options.SurroundingTextLimit,
                 out var valueContext))
    {
      surrounding = new RichSurroundingTextContent(
          "available",
          valueContext.Before,
          valueContext.Before.Length,
          valueContext.After,
          valueContext.After.Length,
          valueContext.BeforeTruncated,
          valueContext.AfterTruncated);
      caretPosition = valueContext.CaretPosition;
    }
    if (selection.State.Status == "empty" &&
        surrounding.Status == "available" &&
        surrounding.Before.Length > 0 &&
        surrounding.After.Length == 0 &&
        !surrounding.AfterTruncated)
    {
      caretPosition = "end";
    }
    var inputMode = ReadInputMode(
        session.FocusedElement,
        provider,
        request.ActiveContext.FocusWindow);
    var canReplaceSelectionWithValue =
        selection.State.Status == "present" &&
        selection.RawRanges.Length == 1 &&
        !selection.State.SelectedTextTruncated &&
        input.Found &&
        !input.Truncated &&
        surrounding.Status == "available" &&
        !surrounding.BeforeTruncated &&
        !surrounding.AfterTruncated &&
        input.Text ==
        surrounding.Before + selection.State.SelectedText + surrounding.After;
    var canInsertAtCaretWithValue =
        selection.State.Status == "empty" &&
        input.Found &&
        !input.Truncated &&
        caretPosition == "end";

    EnsureForegroundUnchanged(request);
    var capturedAt = DateTimeOffset.UtcNow.ToString("O");
    return new RichContextCapture(
        isPassword ? null : Guid.NewGuid().ToString("D"),
        Guid.NewGuid().ToString("D"),
        request.ActivationId,
        capturedAt,
        request.ActiveContext.Cursor,
        window,
        focusedControl,
        MetadataReader.ToTarget(window, focusedControl),
        new RichSelectionContent(
            isPassword ? "unavailable" : selection.State.Status,
            !isPassword && selection.State.HasMeaningfulText,
            isPassword ? [] : selection.State.Ranges,
            isPassword ? string.Empty : selection.State.SelectedText,
            isPassword ? 0 : selection.State.SelectedText.Length,
            !isPassword && selection.State.SelectedTextTruncated),
        new RichInputContent(
            isPassword ? "unavailable" : input.Found ? "available" : "unavailable",
            isPassword ? string.Empty : input.Text,
            isPassword ? 0 : input.Text.Length,
            input.Truncated),
        surrounding,
        document,
        ancestors,
        accessibilityTree,
        new EditableInputContext(
            surrounding.Before,
            surrounding.After,
            surrounding.BeforeTruncated,
            surrounding.AfterTruncated,
            inputMode,
            caretPosition,
            caretRect),
        new EditableControlContext(
            focusedControl.IsEditable,
            focusedControl.IsReadOnly,
            isPassword),
        isPassword
            ? []
            : SafeTextWriter.GetSupportedOperations(
                session.FocusedElement,
                request.ActiveContext.FocusWindow,
                canReplaceSelectionWithValue,
                canInsertAtCaretWithValue),
        request.ActiveContext.FocusWindow,
        request.ActiveContext.Display);
  }

  internal bool ApplyTextEdit(
      CaptureRequestContext request,
      RichContextCapture expected,
      string operation,
      string text)
  {
    var current = ReadRich(request, false);
    if (!MatchesTarget(expected.Target, current.Target))
    {
      throw new CaptureException("contextChanged", "The target control changed.");
    }
    if (expected.SafeTextEditFocusWindow == 0 ||
        request.ActiveContext.FocusWindow != expected.SafeTextEditFocusWindow)
    {
      throw new CaptureException("contextChanged", "The focused control changed.");
    }
    if (!current.Control.IsEditable ||
        current.Control.IsReadOnly == true ||
        current.Control.IsPassword)
    {
      throw new CaptureException("editUnsupported", "The target control is not editable.");
    }

    var session = StartSession(request);
    switch (operation)
    {
      case "replaceSelection":
        if (expected.Selection.Status != "present" ||
            expected.Selection.Ranges.Length != 1 ||
            expected.Selection.Truncated ||
            current.Selection.Status != "present" ||
            current.Selection.Truncated ||
            current.Selection.Text != expected.Selection.Text)
        {
          throw new CaptureException("contextChanged", "The selected text changed.");
        }
        return SafeTextWriter.Apply(
            session.FocusedElement,
            request.ActiveContext.ForegroundWindow,
            request.ActiveContext.FocusWindow,
            operation,
            text,
            expected.Input.Status == "available" &&
            !expected.Input.Truncated &&
            current.Input.Status == "available" &&
            !current.Input.Truncated &&
            current.Input.Text == expected.Input.Text &&
            expected.SurroundingText.Status == "available" &&
            !expected.SurroundingText.BeforeTruncated &&
            !expected.SurroundingText.AfterTruncated &&
            current.SurroundingText.Status == "available" &&
            !current.SurroundingText.BeforeTruncated &&
            !current.SurroundingText.AfterTruncated &&
            current.SurroundingText.Before == expected.SurroundingText.Before &&
            current.SurroundingText.After == expected.SurroundingText.After
                ? current.SurroundingText.Before + text + current.SurroundingText.After
                : null);

      case "replaceInput":
        if (expected.Input.Status != "available" ||
            expected.Input.Truncated ||
            current.Input.Status != "available" ||
            current.Input.Truncated ||
            current.Input.Text != expected.Input.Text)
        {
          throw new CaptureException("contextChanged", "The input text changed.");
        }
        return SafeTextWriter.Apply(
            session.FocusedElement,
            request.ActiveContext.ForegroundWindow,
            request.ActiveContext.FocusWindow,
            operation,
            text,
            text);

      case "insertAtCaret":
        if (expected.Input.Status != current.Input.Status ||
            expected.Input.Text != current.Input.Text ||
            current.Caret.CaretPosition != "end" ||
            current.Selection.Status != "empty")
        {
          throw new CaptureException("contextChanged", "The insertion point changed.");
        }
        return SafeTextWriter.Apply(
            session.FocusedElement,
            request.ActiveContext.ForegroundWindow,
            request.ActiveContext.FocusWindow,
            operation,
            text,
            expected.Input.Status == "available" &&
            !expected.Input.Truncated &&
            current.Input.Status == "available" &&
            !current.Input.Truncated
                ? current.Input.Text + text
                : null);

      default:
        throw new CaptureException("editUnsupported", "The text edit operation is unsupported.");
    }
  }

  private static bool MatchesTarget(
      ContextTargetSnapshot expected,
      ContextTargetSnapshot current)
  {
    if (expected.Window != current.Window)
    {
      return false;
    }
    if (expected.FocusedControl.RuntimeId is not null &&
        current.FocusedControl.RuntimeId is not null)
    {
      return expected.FocusedControl.RuntimeId == current.FocusedControl.RuntimeId;
    }
    return expected.FocusedControl.AutomationId == current.FocusedControl.AutomationId &&
           expected.FocusedControl.ControlType == current.FocusedControl.ControlType &&
           expected.FocusedControl.ClassName == current.FocusedControl.ClassName;
  }

  private static RichDocumentContent ReadDocument(
      TextPattern? pattern,
      TextPatternRange[] ranges,
      int limit)
  {
    if (limit == 0)
    {
      return new RichDocumentContent(
          "disabled",
          string.Empty,
          0,
          false,
          "disabled",
          string.Empty,
          0,
          false);
    }
    if (pattern is null)
    {
      return new RichDocumentContent(
          "unavailable",
          string.Empty,
          0,
          false,
          "unavailable",
          string.Empty,
          0,
          false);
    }
    try
    {
      var text = SelectionReader.ReadText(pattern.DocumentRange, limit, out var truncated);
      var paragraph = string.Empty;
      var paragraphTruncated = false;
      var paragraphStatus = "unavailable";
      var anchor = ranges.FirstOrDefault();
      if (anchor is not null)
      {
        try
        {
          var paragraphRange = anchor.Clone();
          paragraphRange.ExpandToEnclosingUnit(TextUnit.Paragraph);
          paragraph = SelectionReader.ReadText(
              paragraphRange,
              limit,
              out paragraphTruncated);
          paragraphStatus = "available";
        }
        catch
        {
          paragraph = string.Empty;
          paragraphTruncated = false;
        }
      }
      return new RichDocumentContent(
          "available",
          text,
          text.Length,
          truncated,
          paragraphStatus,
          paragraph,
          paragraph.Length,
          paragraphTruncated);
    }
    catch
    {
      return new RichDocumentContent(
          "unavailable",
          string.Empty,
          0,
          false,
          "unavailable",
          string.Empty,
          0,
          false);
    }
  }

  private static RichSurroundingTextContent ReadRichSurroundingText(
      TextPattern? pattern,
      TextPatternRange[] ranges,
      int limit,
      bool isPassword)
  {
    if (limit == 0)
    {
      return new RichSurroundingTextContent(
          "disabled",
          string.Empty,
          0,
          string.Empty,
          0,
          false,
          false);
    }
    if (isPassword || ranges.Length == 0)
    {
      return new RichSurroundingTextContent(
          "unavailable",
          string.Empty,
          0,
          string.Empty,
          0,
          false,
          false);
    }
    var surrounding = InputReader.ReadSurroundingText(pattern, ranges, limit);
    return new RichSurroundingTextContent(
        "available",
        surrounding.Before,
        surrounding.Before.Length,
        surrounding.After,
        surrounding.After.Length,
        surrounding.BeforeTruncated,
        surrounding.AfterTruncated);
  }

  private static RichAccessibilityAncestors ReadAncestors(
      AutomationElement focusedElement,
      int limit)
  {
    if (limit == 0)
    {
      return new RichAccessibilityAncestors("disabled", [], 0, false);
    }
    var ancestors = limit < 0
        ? new List<AccessibilityAncestorSnapshot>()
        : new List<AccessibilityAncestorSnapshot>(limit);
    var current = focusedElement;
    var unavailable = false;
    while (limit < 0 || ancestors.Count < limit)
    {
      try
      {
        current = TreeWalker.ControlViewWalker.GetParent(current);
        if (current is null)
        {
          break;
        }
        var name = current.Current.Name;
        if (string.IsNullOrWhiteSpace(name))
        {
          continue;
        }
        ancestors.Add(new AccessibilityAncestorSnapshot(
            name,
            current.Current.ControlType.ProgrammaticName));
      }
      catch
      {
        unavailable = true;
        break;
      }
    }
    return new RichAccessibilityAncestors(
        unavailable && ancestors.Count == 0 ? "unavailable" : "available",
        ancestors.ToArray(),
        ancestors.Count,
        limit >= 0 && ancestors.Count == limit);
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
          var beforeStart = limit < 0 ? 0 : Math.Max(0, start - limit);
          var afterEnd = limit < 0 ? text.Length : Math.Min(text.Length, end + limit);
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

      var beforeStart = limit < 0 ? 0 : Math.Max(0, matchingSplit - limit);
      var afterEnd = limit < 0
          ? text.Length
          : Math.Min(text.Length, matchingSplit + limit);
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
