using System.Collections.Concurrent;
using System.Diagnostics;
using System.Windows.Automation;
using System.Windows.Automation.Text;

namespace LocalTextAssistant.NativeHelper.Windows;

internal sealed class ContextCaptureWorker : IDisposable
{
  private static readonly AutomationPattern? TextEditPattern =
      AutomationPattern.LookupById(10032);
  private readonly BlockingCollection<WorkItem> _queue = new();
  private readonly Thread _thread;
  private bool _disposed;

  internal ContextCaptureWorker()
  {
    _thread = new Thread(Run)
    {
      IsBackground = true,
      Name = "Native Helper UI Automation Worker",
    };
    _thread.SetApartmentState(ApartmentState.MTA);
    _thread.Start();
  }

  internal Task<ContextSnapshot> CaptureAsync(CaptureWorkRequest request)
  {
    if (_disposed)
    {
      return Task.FromException<ContextSnapshot>(
          new ObjectDisposedException(nameof(ContextCaptureWorker)));
    }
    var completion =
        new TaskCompletionSource<ContextSnapshot>(TaskCreationOptions.RunContinuationsAsynchronously);
    _queue.Add(new WorkItem(request, completion));
    return completion.Task;
  }

  private void Run()
  {
    foreach (var workItem in _queue.GetConsumingEnumerable())
    {
      try
      {
        workItem.Completion.SetResult(Capture(workItem.Request));
      }
      catch (Exception exception)
      {
        workItem.Completion.SetException(exception);
      }
    }
  }

  private static ContextSnapshot Capture(CaptureWorkRequest request)
  {
    if (NativeMethods.GetForegroundWindow() != request.Trigger.ForegroundWindow)
    {
      throw new CaptureException("foregroundChanged", "The foreground window changed before capture started.");
    }

    PrimeTextAutomation(
        request.Trigger.FocusWindow != 0
            ? request.Trigger.FocusWindow
            : request.Trigger.ForegroundWindow);

    AutomationElement focusedElement;
    try
    {
      focusedElement = ReadFocusedElement(request.Trigger);
    }
    catch (CaptureException)
    {
      throw;
    }
    catch (Exception exception)
    {
      throw new CaptureException("automationFailed", "Could not read the focused UI Automation element.", exception);
    }

    var provider = FindTextProvider(focusedElement, request.Trigger);
    var selection = ReadSelection(
        provider?.Pattern,
        request.Options.SelectedTextLimit,
        request.Projection.SelectedText);
    var input = ReadInput(
        focusedElement,
        provider,
        selection.RawRanges,
        request.Options.InputTextLimit,
        request.Options.SurroundingTextLimit,
        request.Projection);

    if (NativeMethods.GetForegroundWindow() != request.Trigger.ForegroundWindow)
    {
      throw new CaptureException("foregroundChanged", "The foreground window changed during capture.");
    }

    return new ContextSnapshot(
        Guid.NewGuid().ToString("D"),
        request.ActivationId,
        DateTimeOffset.UtcNow.ToString("O"),
        request.Trigger.Cursor,
        ReadWindow(request.Trigger.ForegroundWindow),
        ReadFocusedControl(focusedElement, provider?.Element),
        selection.Snapshot,
        input,
        request.Trigger.Display);
  }

  private static AutomationElement ReadFocusedElement(CaptureTrigger trigger)
  {
    var globalFocused = AutomationElement.FocusedElement
        ?? throw new CaptureException(
            "automationFailed",
            "UI Automation did not return a focused element.");
    if (trigger.FocusWindow == 0)
    {
      return globalFocused;
    }

    try
    {
      var current = AutomationElement.FromHandle(trigger.FocusWindow);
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

  private static void PrimeTextAutomation(nint foregroundWindow)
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

  private static TextProvider? FindTextProvider(
      AutomationElement focusedElement,
      CaptureTrigger trigger)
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
          new System.Windows.Point(trigger.Cursor.X, trigger.Cursor.Y));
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

    var selectedProvider = FindSelectedTextProvider(trigger.ForegroundWindow);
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
          !IsDegenerate(range) &&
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

  private static SelectionReadResult ReadSelection(
      TextPattern? pattern,
      int limit,
      bool includeText)
  {
    if (pattern is null)
    {
      return new SelectionReadResult(
          new SelectionContext("unavailable", false, [], string.Empty, false),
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
          new SelectionContext("unavailable", false, [], string.Empty, false),
          []);
    }

    var selectedRanges = rawRanges
        .Where(range => !IsDegenerate(range))
        .ToArray();
    if (selectedRanges.Length == 0)
    {
      return new SelectionReadResult(
          new SelectionContext("empty", false, [], string.Empty, false),
          rawRanges);
    }

    var ranges = new List<ContextTextRange>(selectedRanges.Length);
    var remaining = limit;
    var totalTruncated = false;
    var hasMeaningfulText = false;
    for (var index = 0; index < selectedRanges.Length; index++)
    {
      if (index > 0)
      {
        remaining -= 1;
      }
      if (remaining <= 0)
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
      remaining -= text.Length;
      totalTruncated |= includeText && truncated;
    }

    return new SelectionReadResult(
        new SelectionContext(
            "present",
            hasMeaningfulText,
            ranges.ToArray(),
            includeText ? string.Join("\n", ranges.Select(range => range.Text)) : string.Empty,
            totalTruncated),
        rawRanges);
  }

  private static InputContext ReadInput(
      AutomationElement focusedElement,
      TextProvider? provider,
      TextPatternRange[] rawRanges,
      int inputTextLimit,
      int surroundingTextLimit,
      ContextCaptureProjection projection)
  {
    var inputText = ReadInputText(focusedElement, inputTextLimit);
    var contentStatus = inputText.Found
        ? string.IsNullOrWhiteSpace(inputText.Text) ? "empty" : "nonEmpty"
        : "unknown";
    if (provider is null || rawRanges.Length == 0)
    {
      return new InputContext(
          contentStatus,
          projection.InputText ? inputText.Text : string.Empty,
          projection.InputText && inputText.Truncated,
          null,
          string.Empty,
          string.Empty,
          false,
          false);
    }

    var selectedRanges = rawRanges.Where(range => !IsDegenerate(range)).ToArray();
    var first = selectedRanges.FirstOrDefault() ?? rawRanges[0];
    var last = selectedRanges.LastOrDefault() ?? rawRanges[^1];
    var caretRect = selectedRanges.Length == 0 ? ReadRectangles(rawRanges[0]).FirstOrDefault() : null;
    var (before, beforeTruncated) = projection.SurroundingText
        ? ReadContextBefore(first, surroundingTextLimit)
        : (string.Empty, false);
    var (after, afterTruncated) = projection.SurroundingText
        ? ReadContextAfter(last, surroundingTextLimit)
        : (string.Empty, false);
    return new InputContext(
        contentStatus,
        projection.InputText ? inputText.Text : string.Empty,
        projection.InputText && inputText.Truncated,
        caretRect,
        before,
        after,
        beforeTruncated,
        afterTruncated);
  }

  private static InputTextReadResult ReadInputText(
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

          var inputText = ReadText(textPattern.DocumentRange, limit, out var truncated);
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

  private static bool TryReadTextPatternReadOnly(TextPattern pattern, out bool isReadOnly)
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

  private static InputTextReadResult LimitInputText(string text, int limit)
  {
    var truncated = text.Length > limit;
    return new InputTextReadResult(
        true,
        truncated ? text[..limit] : text,
        truncated);
  }

  private static bool IsDegenerate(TextPatternRange range)
  {
    return range.CompareEndpoints(
        TextPatternRangeEndpoint.Start,
        range,
        TextPatternRangeEndpoint.End) == 0;
  }

  private static string ReadText(TextPatternRange range, int limit, out bool truncated)
  {
    if (limit <= 0)
    {
      truncated = true;
      return string.Empty;
    }
    var text = range.GetText(limit + 1);
    truncated = text.Length > limit;
    return truncated ? text[..limit] : text;
  }

  private static PhysicalRect[] ReadRectangles(TextPatternRange range)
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

  private static (string Text, bool Truncated) ReadContextBefore(TextPatternRange range, int limit)
  {
    try
    {
      var context = range.Clone();
      context.MoveEndpointByRange(TextPatternRangeEndpoint.End, range, TextPatternRangeEndpoint.Start);
      context.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, -(limit + 1));
      var text = context.GetText(limit + 1);
      var truncated = text.Length > limit;
      return (truncated ? text[^limit..] : text, truncated);
    }
    catch
    {
      return (string.Empty, false);
    }
  }

  private static (string Text, bool Truncated) ReadContextAfter(TextPatternRange range, int limit)
  {
    try
    {
      var context = range.Clone();
      context.MoveEndpointByRange(TextPatternRangeEndpoint.Start, range, TextPatternRangeEndpoint.End);
      context.MoveEndpointByUnit(TextPatternRangeEndpoint.End, TextUnit.Character, limit + 1);
      var text = context.GetText(limit + 1);
      var truncated = text.Length > limit;
      return (truncated ? text[..limit] : text, truncated);
    }
    catch
    {
      return (string.Empty, false);
    }
  }

  private static WindowSnapshot ReadWindow(nint window)
  {
    NativeMethods.GetWindowThreadProcessId(window, out var rawProcessId);
    var titleLength = NativeMethods.GetWindowTextLength(window);
    var titleBuffer = new System.Text.StringBuilder(titleLength + 1);
    NativeMethods.GetWindowText(window, titleBuffer, titleBuffer.Capacity);

    var processId = checked((int)rawProcessId);
    var appName = string.Empty;
    string? executableName = null;
    try
    {
      using var process = Process.GetProcessById(processId);
      appName = process.ProcessName;
      try
      {
        var path = process.MainModule?.FileName;
        executableName = path is null ? null : Path.GetFileName(path);
        appName = process.MainModule?.FileVersionInfo.FileDescription ?? appName;
      }
      catch
      {
        // Process metadata is best-effort.
      }
    }
    catch
    {
      // Process metadata is best-effort.
    }

    PhysicalRect? bounds = null;
    if (NativeMethods.GetWindowRect(window, out var rect) &&
        rect.Right > rect.Left &&
        rect.Bottom > rect.Top)
    {
      bounds = new PhysicalRect(rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top);
    }
    return new WindowSnapshot(
        $"0x{window.ToInt64():X}",
        processId,
        titleBuffer.ToString(),
        appName,
        executableName,
        bounds);
  }

  private static FocusedControlSnapshot ReadFocusedControl(
      AutomationElement element,
      AutomationElement? textProvider)
  {
    static T Read<T>(Func<T> reader, T fallback)
    {
      try
      {
        return reader();
      }
      catch
      {
        return fallback;
      }
    }

    var (isEditable, isReadOnly) = ReadEditability(element);
    if (!isEditable && textProvider is not null)
    {
      (isEditable, isReadOnly) = ReadEditability(textProvider);
    }
    return new FocusedControlSnapshot(
        Read(() => element.Current.Name, string.Empty),
        Read(() => element.Current.AutomationId, string.Empty),
        Read(() => element.Current.ControlType.ProgrammaticName, string.Empty),
        Read(() => element.Current.ClassName, string.Empty),
        Read(() => element.Current.FrameworkId, string.Empty),
        Read(() => string.Join(".", element.GetRuntimeId()), null),
        Read(() => ToPhysicalRect(element.Current.BoundingRectangle), null),
        Read(() => element.Current.IsEnabled, false),
        Read(() => element.Current.IsKeyboardFocusable, false),
        isEditable,
        isReadOnly);
  }

  private static (bool IsEditable, bool? IsReadOnly) ReadEditability(AutomationElement focused)
  {
    var current = focused;
    while (current is not null)
    {
      try
      {
        if (TextEditPattern is not null &&
            current.TryGetCurrentPattern(TextEditPattern, out _))
        {
          return (true, false);
        }
        if (current.TryGetCurrentPattern(ValuePattern.Pattern, out var value) &&
            value is ValuePattern valuePattern)
        {
          var readOnly = valuePattern.Current.IsReadOnly;
          return (!readOnly, readOnly);
        }
        if (current.Current.IsKeyboardFocusable &&
            current.TryGetCurrentPattern(TextPattern.Pattern, out var text) &&
            text is TextPattern textPattern &&
            TryReadTextPatternReadOnly(textPattern, out var textReadOnly))
        {
          return (!textReadOnly, textReadOnly);
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch (ElementNotAvailableException)
      {
        break;
      }
    }
    return (false, null);
  }

  private static PhysicalRect? ToPhysicalRect(System.Windows.Rect rect)
  {
    if (rect.IsEmpty ||
        !double.IsFinite(rect.X) ||
        !double.IsFinite(rect.Y) ||
        !double.IsFinite(rect.Width) ||
        !double.IsFinite(rect.Height) ||
        rect.Width <= 0 ||
        rect.Height <= 0)
    {
      return null;
    }
    return new PhysicalRect(
        (int)Math.Round(rect.X),
        (int)Math.Round(rect.Y),
        Math.Max(1, (int)Math.Round(rect.Width)),
        Math.Max(1, (int)Math.Round(rect.Height)));
  }

  public void Dispose()
  {
    if (_disposed)
    {
      return;
    }
    _disposed = true;
    _queue.CompleteAdding();
    if (_thread.Join(TimeSpan.FromSeconds(1)))
    {
      _queue.Dispose();
    }
  }

  private sealed record TextProvider(AutomationElement Element, TextPattern Pattern);

  private sealed record InputTextReadResult(bool Found, string Text, bool Truncated);

  private sealed record SelectionReadResult(
      SelectionContext Snapshot,
      TextPatternRange[] RawRanges);

  private sealed record WorkItem(
      CaptureWorkRequest Request,
      TaskCompletionSource<ContextSnapshot> Completion);
}
