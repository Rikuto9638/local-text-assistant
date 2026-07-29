using System.Text.Json.Serialization;

namespace LocalTextAssistant.NativeHelper.Windows;

internal sealed record PhysicalPoint(int X, int Y);

internal sealed record PhysicalRect(int X, int Y, int Width, int Height);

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

internal sealed record NativeError(string Code, string DebugMessage);

internal sealed record SurfaceShowRequest(
    string SurfaceId,
    PhysicalRect Bounds,
    bool KeyboardNavigation);

internal sealed record SurfaceShowResult(bool Shown, NativeError? Error);

internal sealed record SurfaceHideRequest(string SurfaceId);

internal sealed record SurfaceHideResult(bool Hidden);

internal sealed record ShutdownResult(bool Accepted);

internal sealed record ContextTextRange(
    string Text,
    PhysicalRect[] Rectangles,
    bool TextTruncated);

internal sealed record WindowSnapshot(
    string Hwnd,
    int ProcessId,
    string Title,
    string AppName,
    string? ExecutableName,
    PhysicalRect? Bounds);

internal sealed record FocusedControlSnapshot(
    string Name,
    string AutomationId,
    string ControlType,
    string ClassName,
    string FrameworkId,
    string? RuntimeId,
    PhysicalRect? Bounds,
    bool IsEnabled,
    bool IsKeyboardFocusable,
    bool IsEditable,
    bool? IsReadOnly);

internal sealed record SelectionContext(
    string Status,
    bool HasMeaningfulText,
    ContextTextRange[] Ranges,
    string SelectedText,
    bool SelectedTextTruncated);

internal sealed record InputContext(
    string ContentStatus,
    string Text,
    bool TextTruncated,
    PhysicalRect? CaretRect,
    string ContextBefore,
    string ContextAfter,
    bool ContextBeforeTruncated,
    bool ContextAfterTruncated);

internal sealed record DisplaySnapshot(
    string MonitorHandle,
    string DeviceName,
    PhysicalRect Bounds,
    PhysicalRect WorkArea,
    int DpiX,
    int DpiY,
    double ScaleFactor);

internal sealed record ContextSnapshot(
    string SnapshotId,
    string ActivationId,
    string CapturedAt,
    PhysicalPoint TriggerPoint,
    WindowSnapshot Window,
    FocusedControlSnapshot FocusedControl,
    SelectionContext Selection,
    InputContext Input,
    DisplaySnapshot Display);

internal sealed record ContextCaptureError(
    string Code,
    string DebugMessage,
    string CapturedAt,
    PhysicalPoint TriggerPoint);

internal sealed record ContextRequest(string ActivationId);

internal sealed record ContextTargetSnapshot(
    WindowTargetSnapshot Window,
    FocusedControlTargetSnapshot FocusedControl);

internal sealed record WindowTargetSnapshot(string Hwnd, int ProcessId);

internal sealed record FocusedControlTargetSnapshot(
    string AutomationId,
    string ControlType,
    string ClassName,
    string? RuntimeId,
    PhysicalRect? Bounds,
    bool IsEditable);

internal sealed record SelectionInspection(
    string Status,
    bool HasMeaningfulText,
    PhysicalRect[] Rectangles);

internal sealed record InputInspection(
    string ContentStatus,
    PhysicalRect? CaretRect);

internal sealed record ContextInspection(
    string InspectionId,
    string ActivationId,
    string CapturedAt,
    PhysicalPoint TriggerPoint,
    WindowSnapshot Window,
    FocusedControlSnapshot FocusedControl,
    SelectionInspection Selection,
    InputInspection Input,
    DisplaySnapshot Display);

internal sealed record ContextInspectionResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextInspection? Inspection,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);

internal sealed record SelectionContent(
    ContextTextRange[] Ranges,
    string SelectedText,
    bool SelectedTextTruncated);

internal sealed record SurroundingTextContent(
    string Before,
    string After,
    bool BeforeTruncated,
    bool AfterTruncated);

internal sealed record SelectionContentCapture(
    string Kind,
    string CaptureId,
    string ActivationId,
    string CapturedAt,
    ContextTargetSnapshot Target,
    SelectionContent Selection,
    SurroundingTextContent SurroundingText);

internal sealed record SelectionCaptureResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    SelectionContentCapture? Capture,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);

internal sealed record InputContent(
    string Text,
    bool TextTruncated,
    PhysicalRect? CaretRect);

internal sealed record InputContentCapture(
    string Kind,
    string CaptureId,
    string ActivationId,
    string CapturedAt,
    ContextTargetSnapshot Target,
    InputContent Input);

internal sealed record InputCaptureResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    InputContentCapture? Capture,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);

internal sealed record InsertionContext(
    string ContentStatus,
    PhysicalRect? CaretRect);

internal sealed record InsertionContextCapture(
    string Kind,
    string CaptureId,
    string ActivationId,
    string CapturedAt,
    ContextTargetSnapshot Target,
    InsertionContext Input);

internal sealed record InsertionCaptureResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    InsertionContextCapture? Capture,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);

internal sealed record ContextCaptureProjection(
    bool SelectedText,
    bool InputText,
    bool SurroundingText);

internal sealed record ContextSnapshotCaptureResult(
    ContextSnapshot? Snapshot,
    ContextCaptureError? Error);

internal sealed record SurfaceDismissed(string SurfaceId, string Reason);

internal sealed record SurfaceNavigationRequested(string SurfaceId, string Command);

internal sealed record FatalError(string Code, string DebugMessage);

internal sealed record CaptureTrigger(
    nint ForegroundWindow,
    nint FocusWindow,
    PhysicalPoint Cursor,
    DisplaySnapshot Display);

internal sealed record CaptureWorkRequest(
    string ActivationId,
    CaptureTrigger Trigger,
    ContextCaptureOptions Options,
    ContextCaptureProjection Projection);

internal sealed class CaptureException(string code, string message, Exception? innerException = null)
    : Exception(message, innerException)
{
  public string Code { get; } = code;
}
