using LocalTextAssistant.NativeHelper.Windows.ContextCapture;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;
using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows.Input;

internal sealed class TextEditRpcTarget(
    ContextCaptureCoordinator coordinator,
    ContextCaptureReader reader,
    EditableContextRegistry contexts)
{
  [JsonRpcMethod("context.restoreTarget", UseSingleObjectParameterDeserialization = true)]
  public ContextRestoreResult RestoreTarget(ContextTokenRequest request)
  {
    if (!contexts.TryGetRich(request.ContextToken, out var capture) || capture is null)
    {
      return FailedRestore("contextInvalid", "The captured context is no longer valid.");
    }
    var window = ParseWindow(capture.Target.Window.Hwnd);
    return NativeMethods.SetForegroundWindow(window)
        ? new ContextRestoreResult(true, null)
        : FailedRestore("focusRestoreFailed", "Windows could not restore the target application.");
  }

  [JsonRpcMethod("context.release", UseSingleObjectParameterDeserialization = true)]
  public ContextReleaseResult Release(ContextTokenRequest request)
  {
    return new ContextReleaseResult(contexts.Release(request.ContextToken));
  }

  [JsonRpcMethod("textEdit.apply", UseSingleObjectParameterDeserialization = true)]
  public async Task<TextEditResult> ApplyAsync(TextEditRequest request)
  {
    if (string.IsNullOrWhiteSpace(request.ContextToken) ||
        string.IsNullOrEmpty(request.Text))
    {
      throw new ArgumentException("A context token and replacement text are required.");
    }
    if (!contexts.TryGetRich(request.ContextToken, out var expected) || expected is null)
    {
      return FailedEdit("contextInvalid", "The captured context is no longer valid.");
    }
    if (!NativeMethods.SetForegroundWindow(ParseWindow(expected.Target.Window.Hwnd)))
    {
      return FailedEdit("focusRestoreFailed", "Windows could not restore the target application.");
    }
    await Task.Delay(25).ConfigureAwait(false);
    var result = await coordinator
        .CaptureAsync(
            new ContextRequest(Guid.NewGuid().ToString("D")),
            context => new TextEditApplication(
                reader.ApplyTextEdit(context, expected, request.Operation, request.Text)))
        .ConfigureAwait(false);
    if (result.Value is null)
    {
      return FailedEdit(
          result.Error?.Code ?? "textEditFailed",
          result.Error?.DebugMessage ?? "The text edit failed.");
    }
    contexts.Invalidate();
    return result.Value.Applied
        ? new TextEditResult(true, null)
        : FailedEdit("inputInjectionFailed", "Windows did not insert all replacement text.");
  }

  private static nint ParseWindow(string value)
  {
    return new nint(Convert.ToInt64(value[2..], 16));
  }

  private static ContextRestoreResult FailedRestore(string code, string message)
  {
    return new ContextRestoreResult(false, new NativeError(code, message));
  }

  private static TextEditResult FailedEdit(string code, string message)
  {
    return new TextEditResult(false, new NativeError(code, message));
  }

  private sealed record TextEditApplication(bool Applied);
}
