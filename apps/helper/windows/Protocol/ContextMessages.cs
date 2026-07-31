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
    PhysicalRect? Bounds,
    PhysicalRect? ClientBounds);

internal sealed record FocusedControlSnapshot(
    string Name,
    string AutomationId,
    string ControlType,
    string LocalizedControlType,
    string ClassName,
    string HelpText,
    string AriaRole,
    string? RuntimeId,
    PhysicalRect? Bounds,
    bool IsEditable,
    bool? IsReadOnly,
    AccessibilityElementReference? LabelledBy);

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

internal sealed record ContextRequest(
    string ActivationId,
    bool IncludeFocusedDocumentBounds = false);

internal sealed record FocusWindowSnapshot(
    string Hwnd,
    PhysicalRect Bounds);

internal sealed record ForegroundEvidence(
    string ActivationId,
    string CapturedAt,
    PhysicalPoint TriggerPoint,
    WindowSnapshot Window,
    FocusWindowSnapshot? FocusWindow,
    PhysicalRect? FocusedDocumentBounds,
    DisplaySnapshot Display);

internal sealed record ForegroundEvidenceResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ForegroundEvidence? Evidence,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);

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
    PhysicalRect? CaretRect,
    string CaretPosition);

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

internal sealed record RichSelectionContent(
    string Status,
    bool HasMeaningfulText,
    ContextTextRange[] Ranges,
    string Text,
    int ActualLength,
    bool Truncated);

internal sealed record RichInputContent(
    string Status,
    string Text,
    int ActualLength,
    bool Truncated);

internal sealed record RichDocumentContent(
    string Status,
    string Text,
    int ActualLength,
    bool Truncated,
    string ParagraphStatus,
    string Paragraph,
    int ParagraphActualLength,
    bool ParagraphTruncated);

internal sealed record AccessibilityAncestorSnapshot(
    string Name,
    string ControlType);

internal sealed record AccessibilityElementReference(
    string Name,
    string ControlType,
    string LocalizedControlType);

internal sealed record AccessibilityTextSnapshot(
    string Status,
    string Text,
    int ActualLength,
    bool Truncated);

internal sealed record AccessibilityNodeSnapshot(
    string Name,
    string ControlType,
    string LocalizedControlType,
    string ItemType,
    string ItemStatus,
    string HelpText,
    string FullDescription,
    string AriaRole,
    int? PositionInSet,
    int? SizeOfSet,
    int? Level,
    bool IsFocused,
    bool IsEnabled,
    bool IsOffscreen,
    bool IsEditable,
    bool? IsReadOnly,
    string? ToggleState,
    bool? IsSelected,
    string? ExpandCollapseState,
    AccessibilityElementReference? LabelledBy,
    AccessibilityTextSnapshot Value,
    AccessibilityNodeSnapshot[] Children,
    bool ChildrenTruncated);

internal sealed record RichAccessibilityTree(
    string Status,
    AccessibilityNodeSnapshot[] Roots,
    int CapturedNodeCount,
    int TextActualLength,
    bool Truncated);

internal sealed record RichSurroundingTextContent(
    string Status,
    string Before,
    int BeforeActualLength,
    string After,
    int AfterActualLength,
    bool BeforeTruncated,
    bool AfterTruncated);

internal sealed record RichAccessibilityAncestors(
    string Status,
    AccessibilityAncestorSnapshot[] Items,
    int ActualCount,
    bool Truncated);

internal sealed record RichContextCapture(
    string? ContextToken,
    string CaptureId,
    string ActivationId,
    string CapturedAt,
    PhysicalPoint TriggerPoint,
    WindowSnapshot Window,
    FocusedControlSnapshot FocusedControl,
    ContextTargetSnapshot Target,
    RichSelectionContent Selection,
    RichInputContent Input,
    RichSurroundingTextContent SurroundingText,
    RichDocumentContent Document,
    RichAccessibilityAncestors AccessibilityAncestors,
    RichAccessibilityTree AccessibilityTree,
    EditableInputContext Caret,
    EditableControlContext Control,
    string[] SafeTextEditOperations,
    [property: JsonIgnore] nint SafeTextEditFocusWindow,
    DisplaySnapshot Display);

internal sealed record RichContextCaptureResult(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    RichContextCapture? Capture,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    ContextCaptureError? Error);
