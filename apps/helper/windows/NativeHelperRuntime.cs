using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows;

internal sealed class NativeHelperRuntime : IAsyncDisposable
{
  private readonly WindowsMessageThread _messageThread;
  private readonly ContextCaptureFeature _contextCapture;
  private readonly TaskCompletionSource _fatalExit =
      new(TaskCreationOptions.RunContinuationsAsynchronously);
  private JsonRpc? _rpc;
  private int _fatal;
  private bool _shuttingDown;

  internal NativeHelperRuntime(
      WindowsMessageThread messageThread,
      ContextCaptureFeature contextCapture)
  {
    _messageThread = messageThread;
    _contextCapture = contextCapture;
    _contextCapture.Fatal += OnFatal;
  }

  internal Task FatalExit => _fatalExit.Task;

  internal void Attach(JsonRpc rpc)
  {
    _rpc = rpc;
  }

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
        ["contextCapture", "surface"]));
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
    await _messageThread.StopAsync().ConfigureAwait(false);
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
      if (_rpc is not null)
      {
        await _rpc.NotifyAsync("lifecycle.fatal", error).ConfigureAwait(false);
      }
      await _messageThread.StopAsync().ConfigureAwait(false);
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
      await _messageThread.StopAsync().ConfigureAwait(false);
    }
    catch (ObjectDisposedException)
    {
    }
  }
}
