using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.Input;

internal sealed record InputInterceptionSession(
    string Id,
    IReadOnlyList<InputBinding> Bindings,
    bool DismissOnOtherKeyboardInput,
    bool DismissOnPointerInput,
    bool DismissOnFocusChange,
    bool CommandDispatched = false);
