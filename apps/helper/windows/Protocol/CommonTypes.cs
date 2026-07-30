namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

internal sealed record PhysicalPoint(int X, int Y);

internal sealed record PhysicalRect(int X, int Y, int Width, int Height);

internal sealed record NativeError(string Code, string DebugMessage);
