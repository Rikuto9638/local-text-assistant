using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.Surface;

internal sealed record SurfaceInteractionSession(
    string Id,
    PhysicalRect Bounds,
    bool KeyboardNavigation,
    bool PassThroughEnter,
    IReadOnlyList<SurfaceActionShortcut> ActionShortcuts,
    bool ActionDispatched = false);
