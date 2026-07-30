using System.Text.Json.Serialization;

namespace LocalTextAssistant.NativeHelper.Windows.Protocol;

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

internal sealed record DisplaySnapshot(
    string MonitorHandle,
    string DeviceName,
    PhysicalRect Bounds,
    PhysicalRect WorkArea,
    int DpiX,
    int DpiY,
    double ScaleFactor);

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

internal sealed record EditableInputContext(
    string Before,
    string After,
    bool BeforeTruncated,
    bool AfterTruncated,
    string InputMode,
    string CaretPosition,
    PhysicalRect? CaretRect);

internal sealed record EditableSelectionContext(string Status);

internal sealed record EditableControlContext(
    bool IsEditable,
    bool? IsReadOnly,
    bool IsPassword);

internal sealed record EditableContextCapture(
    string ContextToken,
    string CapturedAt,
    ContextTargetSnapshot Target,
    EditableInputContext Input,
    EditableSelectionContext Selection,
    EditableControlContext Control);

internal sealed record EditableContextCaptureResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    EditableContextCapture? Capture,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);
