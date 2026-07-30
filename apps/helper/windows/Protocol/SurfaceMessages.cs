namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

internal sealed record SurfaceShowRequest(
    string SurfaceId,
    PhysicalRect Bounds,
    bool KeyboardNavigation);

internal sealed record SurfaceShowResult(bool Shown, NativeError? Error);

internal sealed record SurfaceHideRequest(string SurfaceId);

internal sealed record SurfaceHideResult(bool Hidden);

internal sealed record SurfaceDismissed(string SurfaceId, string Reason);

internal sealed record SurfaceNavigationRequested(string SurfaceId, string Command);
