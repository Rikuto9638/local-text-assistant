using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Input;
using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows.Surface;

internal sealed class SurfaceRpcTarget : IDisposable
{
  private readonly NativeInteractionMonitor _monitor;
  private readonly JsonRpc _rpc;

  internal SurfaceRpcTarget(
      NativeInteractionMonitor monitor,
      JsonRpc rpc)
  {
    _monitor = monitor;
    _rpc = rpc;
    _monitor.SurfaceDismissed += OnSurfaceDismissed;
    _monitor.SurfaceNavigationRequested += OnSurfaceNavigationRequested;
  }

  [JsonRpcMethod("surface.show", UseSingleObjectParameterDeserialization = true)]
  public Task<SurfaceShowResult> ShowAsync(SurfaceShowRequest request)
  {
    if (string.IsNullOrWhiteSpace(request.SurfaceId) ||
        request.Bounds.Width <= 0 ||
        request.Bounds.Height <= 0 ||
        request.ActionShortcuts is null ||
        request.ActionShortcuts.Any(shortcut =>
            shortcut is null ||
            string.IsNullOrWhiteSpace(shortcut.Action) ||
            shortcut.Shortcut is null ||
            string.IsNullOrWhiteSpace(shortcut.Shortcut.Key) ||
            shortcut.Shortcut.Modifiers is null))
    {
      throw new ArgumentException("Surface id and bounds are required.");
    }
    return _monitor.ShowAsync(request);
  }

  [JsonRpcMethod("surface.hide", UseSingleObjectParameterDeserialization = true)]
  public Task<SurfaceHideResult> HideAsync(SurfaceHideRequest request)
  {
    return _monitor.HideAsync(request.SurfaceId);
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
    try
    {
      await _rpc.NotifyAsync(method, argument).ConfigureAwait(false);
    }
    catch (Exception exception)
    {
      Console.Error.WriteLine(
          $"Could not send the {method} notification: {exception.Message}");
    }
  }

  public void Dispose()
  {
    _monitor.SurfaceDismissed -= OnSurfaceDismissed;
    _monitor.SurfaceNavigationRequested -= OnSurfaceNavigationRequested;
  }
}
