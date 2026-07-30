namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

internal sealed record ContextCaptureOptions(
    int SelectedTextLimit,
    int InputTextLimit,
    int SurroundingTextLimit,
    int SoftTimeoutMs,
    int HardTimeoutMs);

internal sealed record ClientOptions(string Name, string Version);

internal sealed record FeatureOptions(ContextCaptureOptions ContextCapture);

internal sealed record InitializeRequest(
    ClientOptions Client,
    FeatureOptions Features);

internal sealed record InitializeResult(
    string HelperVersion,
    string[] Capabilities);

internal sealed record ShutdownResult(bool Accepted);

internal sealed record FatalError(string Code, string DebugMessage);
