using System.Windows.Automation;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class ContextCaptureReader
{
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
