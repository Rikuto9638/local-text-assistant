using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class ContextCaptureCoordinator
{
  private readonly ActiveContextReader _activeContextReader;
  private readonly UiAutomationWorker _worker;
  private ContextCaptureOptions? _options;
  private int _captureGeneration;
  private int _captureInProgress;
  private bool _stopped;

  internal ContextCaptureCoordinator(
      ActiveContextReader activeContextReader,
      UiAutomationWorker worker)
  {
    _activeContextReader = activeContextReader;
    _worker = worker;
  }

  internal event Action<FatalError>? Fatal;

  internal void Configure(ContextCaptureOptions options)
  {
    if (options.SelectedTextLimit is not null and (< 1 or > 262144) ||
        options.InputTextLimit is not null and (< 1 or > 262144) ||
        options.SurroundingTextLimit is not null and (< 0 or > 65536) ||
        options.DocumentTextLimit is not null and (< 0 or > 262144) ||
        options.AccessibilityTreeNodeLimit is not null and (< 0 or > 4096) ||
        options.AccessibilityTreeDepthLimit is not null and (< 0 or > 64) ||
        options.AccessibilityTreeTextLimit is not null and (< 0 or > 262144) ||
        options.SoftTimeoutMs <= 0 ||
        options.HardTimeoutMs <= options.SoftTimeoutMs)
    {
      throw new InvalidOperationException("Context capture limits and timeouts are invalid.");
    }
    _options = options;
  }

  internal ContextCaptureOptions GetOptions()
  {
    return _options ??
        throw new InvalidOperationException("Context capture has not been configured.");
  }

  internal Task<CaptureResult<T>> CaptureAsync<T>(
      ContextRequest request,
      Func<CaptureRequestContext, T> capture)
      where T : class
  {
    return CaptureCoreAsync(request, capture);
  }

  internal async Task<CaptureResult<ForegroundEvidence>> InspectForegroundAsync(
      ContextRequest request)
  {
    if (_stopped)
    {
      throw new InvalidOperationException("Context capture is stopped.");
    }
    if (string.IsNullOrWhiteSpace(request.ActivationId))
    {
      throw new ArgumentException("An activation id is required.");
    }

    ActiveContext activeContext;
    try
    {
      activeContext = await _activeContextReader.ReadAsync().ConfigureAwait(false);
      var window = MetadataReader.ReadWindow(activeContext.ForegroundWindow);
      var focusBounds = activeContext.FocusWindow == 0
          ? null
          : MetadataReader.ReadWindowBounds(activeContext.FocusWindow);
      var focusWindow = focusBounds is null
          ? null
          : new FocusWindowSnapshot(
              $"0x{activeContext.FocusWindow.ToInt64():X}",
              focusBounds);
      var focusedDocumentBounds = request.IncludeFocusedDocumentBounds
          ? await _worker
              .InvokeAsync(() => MetadataReader.ReadFocusedDocumentBounds(activeContext))
              .ConfigureAwait(false)
          : null;
      return new CaptureResult<ForegroundEvidence>(
          new ForegroundEvidence(
              request.ActivationId,
              DateTimeOffset.UtcNow.ToString("O"),
              activeContext.Cursor,
              window,
              focusWindow,
              focusedDocumentBounds,
              activeContext.Display),
          null);
    }
    catch (Exception exception)
    {
      return Failed<ForegroundEvidence>(
          "foregroundInspectionFailed",
          exception.Message,
          new PhysicalPoint(0, 0));
    }
  }

  internal void Stop()
  {
    _stopped = true;
    Interlocked.Increment(ref _captureGeneration);
  }

  private async Task<CaptureResult<T>> CaptureCoreAsync<T>(
      ContextRequest request,
      Func<CaptureRequestContext, T> capture)
      where T : class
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

    ActiveContext activeContext;
    try
    {
      activeContext = await _activeContextReader.ReadAsync().ConfigureAwait(false);
    }
    catch (Exception exception)
    {
      return Failed<T>(
          "automationFailed",
          exception.Message,
          new PhysicalPoint(0, 0));
    }

    if (Interlocked.CompareExchange(ref _captureInProgress, 1, 0) != 0)
    {
      return Failed<T>(
          "captureBusy",
          "A context capture is already in progress.",
          activeContext.Cursor);
    }

    var generation = Volatile.Read(ref _captureGeneration);
    var releaseCapture = true;
    try
    {
      const int unlimited = -1;
      var captureRequest = new CaptureRequestContext(
          request.ActivationId,
          activeContext,
          new ResolvedContextCaptureOptions(
              _options.SelectedTextLimit ?? unlimited,
              _options.InputTextLimit ?? unlimited,
              _options.SurroundingTextLimit ?? unlimited,
              _options.DocumentTextLimit ?? unlimited,
              _options.AccessibilityTreeNodeLimit ?? unlimited,
              _options.AccessibilityTreeDepthLimit ?? unlimited,
              _options.AccessibilityTreeTextLimit ?? unlimited,
              _options.SoftTimeoutMs,
              _options.HardTimeoutMs));
      var captureTask = _worker.InvokeAsync(() => capture(captureRequest));
      if (await Task.WhenAny(captureTask, Task.Delay(_options.SoftTimeoutMs))
              .ConfigureAwait(false) != captureTask)
      {
        if (generation == Volatile.Read(ref _captureGeneration) && !_stopped)
        {
          Interlocked.Increment(ref _captureGeneration);
        }

        var remainingTimeout = Math.Max(
            1,
            _options.HardTimeoutMs - _options.SoftTimeoutMs);
        releaseCapture = false;
        _ = ObserveAfterTimeoutAsync(captureTask, remainingTimeout);
        return Failed<T>(
            "captureTimedOut",
            $"UI Automation did not respond within {_options.SoftTimeoutMs}ms.",
            activeContext.Cursor);
      }

      var value = await captureTask.ConfigureAwait(false);
      if (generation != Volatile.Read(ref _captureGeneration) || _stopped)
      {
        return Failed<T>(
            "captureCancelled",
            "The context capture was cancelled.",
            activeContext.Cursor);
      }
      return new CaptureResult<T>(value, null);
    }
    catch (CaptureException exception)
    {
      return Failed<T>(exception.Code, exception.Message, activeContext.Cursor);
    }
    catch (Exception exception)
    {
      return Failed<T>("automationFailed", exception.Message, activeContext.Cursor);
    }
    finally
    {
      if (releaseCapture)
      {
        Interlocked.Exchange(ref _captureInProgress, 0);
      }
    }
  }

  private async Task ObserveAfterTimeoutAsync<T>(
      Task<T> captureTask,
      int timeoutMs)
  {
    try
    {
      if (await Task.WhenAny(captureTask, Task.Delay(timeoutMs)).ConfigureAwait(false) !=
          captureTask)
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

  private static CaptureResult<T> Failed<T>(
      string code,
      string message,
      PhysicalPoint point)
      where T : class
  {
    return new CaptureResult<T>(
        null,
        new ContextCaptureError(
            code,
            message,
            DateTimeOffset.UtcNow.ToString("O"),
            point));
  }
}
