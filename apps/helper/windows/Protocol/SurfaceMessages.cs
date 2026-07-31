using System.Text.Json.Serialization;

namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

internal sealed record SurfaceShowRequest(
    string SurfaceId,
    PhysicalRect Bounds,
    bool KeyboardNavigation,
    string KeyboardMode,
    bool AllowInputInterception,
    bool PassThroughEnter,
    SurfaceActionShortcut[] ActionShortcuts);

internal sealed record SurfaceActionShortcut(
    string Action,
    KeyboardShortcut Shortcut);

internal sealed record KeyboardShortcut(
    string[] Modifiers,
    string Key);

internal sealed record SurfaceShowResult(bool Shown, NativeError? Error);

internal sealed record SurfaceHideRequest(string SurfaceId);

internal sealed record SurfaceHideResult(bool Hidden);

internal sealed record SurfaceDismissed(string SurfaceId, string Reason);

internal sealed record SurfaceNavigationRequested(
    string SurfaceId,
    string Command,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string? Action = null);
