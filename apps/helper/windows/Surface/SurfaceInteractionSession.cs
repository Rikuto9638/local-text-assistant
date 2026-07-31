using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.Surface;

internal sealed record SurfaceInteractionSession(
    string Id,
    PhysicalRect Bounds,
    bool KeyboardNavigation,
    string KeyboardMode,
    bool PassThroughEnter,
    IReadOnlyList<SurfaceActionShortcut> ActionShortcuts,
    bool ActionDispatched = false);
