using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows;

internal sealed class SurfaceFeature : IDisposable
{
  private readonly WindowsMessageThread _messageThread;
  private JsonRpc? _rpc;

  internal SurfaceFeature(WindowsMessageThread messageThread)
  {
    _messageThread = messageThread;
    _messageThread.SurfaceDismissed += OnSurfaceDismissed;
    _messageThread.SurfaceNavigationRequested += OnSurfaceNavigationRequested;
  }

  internal void Attach(JsonRpc rpc)
  {
    _rpc = rpc;
  }

  [JsonRpcMethod("surface.show", UseSingleObjectParameterDeserialization = true)]
  public Task<SurfaceShowResult> ShowAsync(SurfaceShowRequest request)
  {
    if (string.IsNullOrWhiteSpace(request.SurfaceId) ||
        request.Bounds.Width <= 0 ||
        request.Bounds.Height <= 0)
    {
      throw new ArgumentException("Surface id and bounds are required.");
    }
    return _messageThread.ShowSurfaceAsync(request);
  }

  [JsonRpcMethod("surface.hide", UseSingleObjectParameterDeserialization = true)]
  public Task<SurfaceHideResult> HideAsync(SurfaceHideRequest request)
  {
    return _messageThread.HideSurfaceAsync(request.SurfaceId);
  }

  private void OnSurfaceDismissed(SurfaceDismissed dismissed)
  {
    _ = SendNotificationAsync("surface.dismissRequested", dismissed);
  }

  private void OnSurfaceNavigationRequested(SurfaceNavigationRequested requested)
  {
    _ = SendNotificationAsync("surface.navigationRequested", requested);
  }

  private async Task SendNotificationAsync(string method, object argument)
  {
    var rpc = _rpc;
    if (rpc is null)
    {
      return;
    }
    try
    {
      await rpc.NotifyAsync(method, argument).ConfigureAwait(false);
    }
    catch (Exception exception)
    {
      Console.Error.WriteLine(
          $"Could not send the {method} notification: {exception.Message}");
    }
  }

  public void Dispose()
  {
    _messageThread.SurfaceDismissed -= OnSurfaceDismissed;
    _messageThread.SurfaceNavigationRequested -= OnSurfaceNavigationRequested;
  }
}
