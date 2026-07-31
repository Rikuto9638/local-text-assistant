using System.Windows.Automation;
using System.Windows.Automation.Text;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed record CaptureRequestContext(
    string ActivationId,
    ActiveContext ActiveContext,
    ResolvedContextCaptureOptions Options);

internal sealed record CaptureSession(
    CaptureRequestContext Request,
    AutomationElement FocusedElement,
    TextProvider? TextProvider);

internal sealed record TextProvider(
    AutomationElement Element,
    TextPattern Pattern);

internal sealed record SelectionState(
    string Status,
    bool HasMeaningfulText,
    ContextTextRange[] Ranges,
    string SelectedText,
    bool SelectedTextTruncated);

internal sealed record SelectionReadResult(
    SelectionState State,
    TextPatternRange[] RawRanges);

internal sealed record InputTextReadResult(
    bool Found,
    string Text,
    bool Truncated);

internal sealed record CaptureResult<T>(
    T? Value,
    ContextCaptureError? Error)
    where T : class;

internal sealed class CaptureException(
    string code,
    string message,
    Exception? innerException = null)
    : Exception(message, innerException)
{
  internal string Code { get; } = code;
}
