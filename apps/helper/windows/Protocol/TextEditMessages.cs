namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

internal sealed record TextEditRequest(
    string ContextToken,
    string Operation,
    string Text);

internal sealed record TextEditResult(
    bool Applied,
    NativeError? Error);

internal sealed record ContextTokenRequest(string ContextToken);

internal sealed record ContextRestoreResult(
    bool Restored,
    NativeError? Error);

internal sealed record ContextReleaseResult(bool Released);
