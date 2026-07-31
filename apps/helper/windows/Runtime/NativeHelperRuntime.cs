using LocalTextAssistant.NativeHelper.Windows.ContextCapture;
using LocalTextAssistant.NativeHelper.Windows.Interaction;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Surface;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows.Runtime;

internal sealed class NativeHelperRuntime : IAsyncDisposable
{
  private readonly JsonRpc _rpc;
  private readonly ContextCaptureCoordinator _contextCapture;
  private readonly SharedHookHost _hookHost;
  private readonly Win32Dispatcher _dispatcher;
  private readonly TaskCompletionSource _fatalExit =
      new(TaskCreationOptions.RunContinuationsAsynchronously);
  private readonly object _platformStopGate = new();
  private Task? _platformStopTask;
  private int _fatal;
  private bool _shuttingDown;

  internal NativeHelperRuntime(
      JsonRpc rpc,
      ContextCaptureCoordinator contextCapture,
      SharedHookHost hookHost,
      Win32Dispatcher dispatcher)
  {
    _rpc = rpc;
    _contextCapture = contextCapture;
    _hookHost = hookHost;
    _dispatcher = dispatcher;
    _contextCapture.Fatal += OnFatal;
  }

  internal Task FatalExit => _fatalExit.Task;

  [JsonRpcMethod("lifecycle.initialize", UseSingleObjectParameterDeserialization = true)]
  public Task<InitializeResult> InitializeAsync(InitializeRequest request)
  {
    if (request.Client is null ||
        string.IsNullOrWhiteSpace(request.Client.Name) ||
        string.IsNullOrWhiteSpace(request.Client.Version) ||
        request.Features?.ContextCapture is null)
    {
      throw new InvalidOperationException("Client and context capture options are required.");
    }

    _contextCapture.Configure(request.Features.ContextCapture);
    return Task.FromResult(new InitializeResult(
        typeof(NativeHelperRuntime).Assembly.GetName().Version?.ToString() ?? "0.0.0",
        [
          "contextCapture",
          "foregroundInspection",
          "surface",
          "inputObservation",
          "inputInterception",
          "textInsertion",
          "richContextCapture",
          "textEdit",
        ]));
  }

  [JsonRpcMethod("lifecycle.shutdown")]
  public async Task<ShutdownResult> ShutdownAsync()
  {
    if (_shuttingDown)
    {
      return new ShutdownResult(true);
    }
    _shuttingDown = true;
    _contextCapture.Stop();
    await StopPlatformAsync().ConfigureAwait(false);
    return new ShutdownResult(true);
  }

  private void OnFatal(FatalError error)
  {
    _ = ObserveFatalAsync(error);
  }

  private async Task ObserveFatalAsync(FatalError error)
  {
    try
    {
      await FatalAsync(error).ConfigureAwait(false);
    }
    catch (Exception exception)
    {
      Console.Error.WriteLine($"Fatal helper shutdown failed: {exception.Message}");
    }
  }

  private async Task FatalAsync(FatalError error)
  {
    if (Interlocked.Exchange(ref _fatal, 1) != 0)
    {
      return;
    }
    _shuttingDown = true;
    _contextCapture.Stop();
    try
    {
      await _rpc.NotifyAsync("lifecycle.fatal", error).ConfigureAwait(false);
      await StopPlatformAsync().ConfigureAwait(false);
    }
    finally
    {
      _fatalExit.TrySetResult();
    }
  }

  public async ValueTask DisposeAsync()
  {
    _contextCapture.Fatal -= OnFatal;
    _contextCapture.Stop();
    try
    {
      await StopPlatformAsync().ConfigureAwait(false);
    }
    catch (ObjectDisposedException)
    {
    }
  }

  private async Task StopPlatformAsync()
  {
    Task stopTask;
    lock (_platformStopGate)
    {
      _platformStopTask ??= StopPlatformCoreAsync();
      stopTask = _platformStopTask;
    }
    await stopTask.ConfigureAwait(false);
  }

  private async Task StopPlatformCoreAsync()
  {
    await _hookHost.StopAsync().ConfigureAwait(false);
    await _dispatcher.StopAsync().ConfigureAwait(false);
  }
}
