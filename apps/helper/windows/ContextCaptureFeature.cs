using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows;

internal sealed class ContextCaptureFeature : IDisposable
{
  private static readonly ContextCaptureProjection InspectionProjection = new(false, false, false);
  private static readonly ContextCaptureProjection SelectionProjection = new(true, false, true);
  private static readonly ContextCaptureProjection InputProjection = new(false, true, false);

  private readonly WindowsMessageThread _messageThread;
  private readonly ContextCaptureWorker _worker = new();
  private ContextCaptureOptions? _options;
  private int _captureGeneration;
  private int _captureInProgress;
  private bool _stopped;

  internal ContextCaptureFeature(WindowsMessageThread messageThread)
  {
    _messageThread = messageThread;
  }

  internal event Action<FatalError>? Fatal;

  internal void Configure(ContextCaptureOptions options)
  {
    if (options.SelectedTextLimit <= 0 ||
        options.InputTextLimit <= 0 ||
        options.SurroundingTextLimit <= 0 ||
        options.SoftTimeoutMs <= 0 ||
        options.HardTimeoutMs <= options.SoftTimeoutMs)
    {
      throw new InvalidOperationException("Context capture limits and timeouts are invalid.");
    }
    _options = options;
  }

  [JsonRpcMethod("context.inspect", UseSingleObjectParameterDeserialization = true)]
  public async Task<ContextInspectionResult> InspectAsync(ContextRequest request)
  {
    var result = await CaptureSnapshotAsync(request, InspectionProjection).ConfigureAwait(false);
    return result.Snapshot is null
        ? new ContextInspectionResult(false, null, result.Error)
        : new ContextInspectionResult(true, ToInspection(result.Snapshot), null);
  }

  [JsonRpcMethod("context.captureSelection", UseSingleObjectParameterDeserialization = true)]
  public async Task<SelectionCaptureResult> CaptureSelectionAsync(ContextRequest request)
  {
    var result = await CaptureSnapshotAsync(request, SelectionProjection).ConfigureAwait(false);
    if (result.Snapshot is null)
    {
      return new SelectionCaptureResult(false, null, result.Error);
    }

    var snapshot = result.Snapshot;
    if (snapshot.Selection.Status != "present" ||
        !snapshot.Selection.HasMeaningfulText ||
        string.IsNullOrWhiteSpace(snapshot.Selection.SelectedText))
    {
      return new SelectionCaptureResult(
          false,
          null,
          Error("selectionEmpty", "The focused control does not have a meaningful selection.", snapshot));
    }

    return new SelectionCaptureResult(
        true,
        new SelectionContentCapture(
            "selection",
            snapshot.SnapshotId,
            snapshot.ActivationId,
            snapshot.CapturedAt,
            ToTarget(snapshot),
            new SelectionContent(
                snapshot.Selection.Ranges,
                snapshot.Selection.SelectedText,
                snapshot.Selection.SelectedTextTruncated),
            new SurroundingTextContent(
                snapshot.Input.ContextBefore,
                snapshot.Input.ContextAfter,
                snapshot.Input.ContextBeforeTruncated,
                snapshot.Input.ContextAfterTruncated)),
        null);
  }

  [JsonRpcMethod("context.captureInput", UseSingleObjectParameterDeserialization = true)]
  public async Task<InputCaptureResult> CaptureInputAsync(ContextRequest request)
  {
    var result = await CaptureSnapshotAsync(request, InputProjection).ConfigureAwait(false);
    if (result.Snapshot is null)
    {
      return new InputCaptureResult(false, null, result.Error);
    }

    var snapshot = result.Snapshot;
    if (!snapshot.FocusedControl.IsEditable || snapshot.Input.ContentStatus == "unknown")
    {
      return new InputCaptureResult(
          false,
          null,
          Error("inputUnavailable", "The focused editable control text is unavailable.", snapshot));
    }

    return new InputCaptureResult(
        true,
        new InputContentCapture(
            "input",
            snapshot.SnapshotId,
            snapshot.ActivationId,
            snapshot.CapturedAt,
            ToTarget(snapshot),
            new InputContent(
                snapshot.Input.Text,
                snapshot.Input.TextTruncated,
                snapshot.Input.CaretRect)),
        null);
  }

  [JsonRpcMethod("context.captureInsertion", UseSingleObjectParameterDeserialization = true)]
  public async Task<InsertionCaptureResult> CaptureInsertionAsync(ContextRequest request)
  {
    var result = await CaptureSnapshotAsync(request, InspectionProjection).ConfigureAwait(false);
    if (result.Snapshot is null)
    {
      return new InsertionCaptureResult(false, null, result.Error);
    }

    var snapshot = result.Snapshot;
    if (!snapshot.FocusedControl.IsEditable || snapshot.Input.ContentStatus == "unknown")
    {
      return new InsertionCaptureResult(
          false,
          null,
          Error("inputUnavailable", "The focused insertion context is unavailable.", snapshot));
    }

    return new InsertionCaptureResult(
        true,
        new InsertionContextCapture(
            "insertion",
            snapshot.SnapshotId,
            snapshot.ActivationId,
            snapshot.CapturedAt,
            ToTarget(snapshot),
            new InsertionContext(snapshot.Input.ContentStatus, snapshot.Input.CaretRect)),
        null);
  }

  internal void Stop()
  {
    _stopped = true;
    Interlocked.Increment(ref _captureGeneration);
  }

  private async Task<ContextSnapshotCaptureResult> CaptureSnapshotAsync(
      ContextRequest request,
      ContextCaptureProjection projection)
  {
    if (_stopped)
    {
      throw new InvalidOperationException("Context capture is stopped.");
    }
    if (_options is null)
    {
      throw new InvalidOperationException("Context capture has not been configured.");
    }
    if (string.IsNullOrWhiteSpace(request.ActivationId))
    {
      throw new ArgumentException("An activation id is required.");
    }

    CaptureTrigger trigger;
    try
    {
      trigger = await _messageThread.CaptureTriggerAsync().ConfigureAwait(false);
    }
    catch (Exception exception)
    {
      return Failed("automationFailed", exception.Message, new PhysicalPoint(0, 0));
    }

    if (Interlocked.CompareExchange(ref _captureInProgress, 1, 0) != 0)
    {
      return Failed("captureBusy", "A context capture is already in progress.", trigger.Cursor);
    }

    var generation = Volatile.Read(ref _captureGeneration);
    var releaseCapture = true;
    try
    {
      var captureTask = _worker.CaptureAsync(
          new CaptureWorkRequest(request.ActivationId, trigger, _options, projection));
      if (await Task.WhenAny(captureTask, Task.Delay(_options.SoftTimeoutMs)).ConfigureAwait(false) !=
          captureTask)
      {
        if (generation == Volatile.Read(ref _captureGeneration) && !_stopped)
        {
          Interlocked.Increment(ref _captureGeneration);
        }

        var remainingTimeout = Math.Max(1, _options.HardTimeoutMs - _options.SoftTimeoutMs);
        releaseCapture = false;
        _ = ObserveAfterTimeoutAsync(captureTask, remainingTimeout);
        return Failed(
            "captureTimedOut",
            $"UI Automation did not respond within {_options.SoftTimeoutMs}ms.",
            trigger.Cursor);
      }

      var snapshot = await captureTask.ConfigureAwait(false);
      if (generation != Volatile.Read(ref _captureGeneration) || _stopped)
      {
        return Failed("captureCancelled", "The context capture was cancelled.", trigger.Cursor);
      }
      return new ContextSnapshotCaptureResult(snapshot, null);
    }
    catch (CaptureException exception)
    {
      return Failed(exception.Code, exception.Message, trigger.Cursor);
    }
    catch (Exception exception)
    {
      return Failed("automationFailed", exception.Message, trigger.Cursor);
    }
    finally
    {
      if (releaseCapture)
      {
        Interlocked.Exchange(ref _captureInProgress, 0);
      }
    }
  }

  private async Task ObserveAfterTimeoutAsync(Task<ContextSnapshot> captureTask, int timeoutMs)
  {
    try
    {
      if (await Task.WhenAny(captureTask, Task.Delay(timeoutMs)).ConfigureAwait(false) != captureTask)
      {
        Fatal?.Invoke(new FatalError(
            "captureWorkerUnresponsive",
            $"UI Automation remained blocked for {_options?.HardTimeoutMs ?? timeoutMs}ms."));
        return;
      }
      _ = captureTask.Exception;
    }
    finally
    {
      Interlocked.Exchange(ref _captureInProgress, 0);
    }
  }

  private static ContextInspection ToInspection(ContextSnapshot snapshot)
  {
    return new ContextInspection(
        snapshot.SnapshotId,
        snapshot.ActivationId,
        snapshot.CapturedAt,
        snapshot.TriggerPoint,
        snapshot.Window,
        snapshot.FocusedControl,
        new SelectionInspection(
            snapshot.Selection.Status,
            snapshot.Selection.HasMeaningfulText,
            snapshot.Selection.Ranges.SelectMany(range => range.Rectangles).ToArray()),
        new InputInspection(snapshot.Input.ContentStatus, snapshot.Input.CaretRect),
        snapshot.Display);
  }

  private static ContextTargetSnapshot ToTarget(ContextSnapshot snapshot)
  {
    return new ContextTargetSnapshot(
        new WindowTargetSnapshot(snapshot.Window.Hwnd, snapshot.Window.ProcessId),
        new FocusedControlTargetSnapshot(
            snapshot.FocusedControl.AutomationId,
            snapshot.FocusedControl.ControlType,
            snapshot.FocusedControl.ClassName,
            snapshot.FocusedControl.RuntimeId,
            snapshot.FocusedControl.Bounds,
            snapshot.FocusedControl.IsEditable));
  }

  private static ContextCaptureError Error(string code, string message, ContextSnapshot snapshot)
  {
    return new ContextCaptureError(code, message, snapshot.CapturedAt, snapshot.TriggerPoint);
  }

  private static ContextSnapshotCaptureResult Failed(
      string code,
      string message,
      PhysicalPoint point)
  {
    return new ContextSnapshotCaptureResult(
        null,
        new ContextCaptureError(code, message, DateTimeOffset.UtcNow.ToString("O"), point));
  }

  public void Dispose()
  {
    Stop();
    _worker.Dispose();
  }
}
