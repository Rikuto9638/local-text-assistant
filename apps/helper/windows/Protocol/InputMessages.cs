namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

internal sealed record InputObservationRequest(string ObserverId);

internal sealed record InputObservationResult(bool Active);

internal sealed record InputActivity(
    long Sequence,
    string Kind,
    string OccurredAt);

internal sealed record InputBinding(
    KeyboardShortcut Shortcut,
    string Command,
    bool Suppress);

internal sealed record InputInterceptionActivateRequest(
    string SessionId,
    string ContextToken,
    InputBinding[] Bindings,
    bool DismissOnOtherKeyboardInput,
    bool DismissOnPointerInput,
    bool DismissOnFocusChange);

internal sealed record InputInterceptionActivateResult(
    bool Active,
    NativeError? Error);

internal sealed record InputInterceptionDeactivateRequest(string SessionId);

internal sealed record InputInterceptionDeactivateResult(bool Deactivated);

internal sealed record InputCommandRequested(
    string SessionId,
    string Command);

internal sealed record InputInterceptionDismissed(
    string SessionId,
    string Reason);

internal sealed record TextInsertionRequest(
    string ContextToken,
    string Text);

internal sealed record TextInsertionResult(
    bool Inserted,
    NativeError? Error);
