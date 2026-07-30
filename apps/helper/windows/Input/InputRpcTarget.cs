using System.ComponentModel;
using System.Runtime.InteropServices;
using LocalTextAssistant.NativeHelper.Windows.ContextCapture;
using LocalTextAssistant.NativeHelper.Windows.Interaction;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;
using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows.Input;

internal sealed class InputRpcTarget : IDisposable
{
  private readonly SharedHookHost _hookHost;
  private readonly ContextCaptureCoordinator _coordinator;
  private readonly ContextCaptureReader _reader;
  private readonly EditableContextRegistry _editableContexts;
  private readonly JsonRpc _rpc;

  internal InputRpcTarget(
      SharedHookHost hookHost,
      ContextCaptureCoordinator coordinator,
      ContextCaptureReader reader,
      EditableContextRegistry editableContexts,
      JsonRpc rpc)
  {
    _hookHost = hookHost;
    _coordinator = coordinator;
    _reader = reader;
    _editableContexts = editableContexts;
    _rpc = rpc;
    _hookHost.InputActivity += OnInputActivity;
    _hookHost.InputCommandRequested += OnInputCommandRequested;
    _hookHost.InputInterceptionDismissed += OnInputInterceptionDismissed;
  }

  [JsonRpcMethod("inputObservation.start", UseSingleObjectParameterDeserialization = true)]
  public Task<InputObservationResult> StartObservationAsync(InputObservationRequest request)
  {
    return _hookHost.StartInputObservationAsync(request.ObserverId);
  }

  [JsonRpcMethod("inputObservation.stop", UseSingleObjectParameterDeserialization = true)]
  public Task<InputObservationResult> StopObservationAsync(InputObservationRequest request)
  {
    return _hookHost.StopInputObservationAsync(request.ObserverId);
  }

  [JsonRpcMethod("inputInterception.activate", UseSingleObjectParameterDeserialization = true)]
  public async Task<InputInterceptionActivateResult> ActivateInterceptionAsync(
      InputInterceptionActivateRequest request)
  {
    if (string.IsNullOrWhiteSpace(request.SessionId) ||
        string.IsNullOrWhiteSpace(request.ContextToken) ||
        request.Bindings is null ||
        request.Bindings.Length == 0 ||
        request.Bindings.Any(binding =>
            binding is null ||
            binding.Shortcut is null ||
            binding.Shortcut.Modifiers is null ||
            string.IsNullOrWhiteSpace(binding.Shortcut.Key) ||
            string.IsNullOrWhiteSpace(binding.Command)))
    {
      throw new ArgumentException("A session, context token, and bindings are required.");
    }
    if (!_editableContexts.TryGet(request.ContextToken, out var expected) ||
        expected is null)
    {
      return new InputInterceptionActivateResult(
          false,
          new NativeError("contextInvalid", "The editable context is no longer valid."));
    }

    var current = await _coordinator
        .CaptureAsync(new ContextRequest(Guid.NewGuid().ToString("D")), _reader.ReadEditable)
        .ConfigureAwait(false);
    if (current.Value is null)
    {
      return new InputInterceptionActivateResult(
          false,
          new NativeError(
              current.Error?.Code ?? "contextUnavailable",
              current.Error?.DebugMessage ??
              "The editable context could not be validated."));
    }
    if (!Matches(expected, current.Value))
    {
      _editableContexts.Invalidate();
      return new InputInterceptionActivateResult(
          false,
          new NativeError(
              "contextChanged",
              "The editable context changed before input interception."));
    }

    return await _hookHost
        .ActivateInputInterceptionAsync(
            request,
            () => _editableContexts.Contains(request.ContextToken))
        .ConfigureAwait(false);
  }

  [JsonRpcMethod("inputInterception.deactivate", UseSingleObjectParameterDeserialization = true)]
  public Task<InputInterceptionDeactivateResult> DeactivateInterceptionAsync(
      InputInterceptionDeactivateRequest request)
  {
    return _hookHost.DeactivateInputInterceptionAsync(request.SessionId);
  }

  [JsonRpcMethod("textInsertion.insert", UseSingleObjectParameterDeserialization = true)]
  public async Task<TextInsertionResult> InsertTextAsync(TextInsertionRequest request)
  {
    if (string.IsNullOrWhiteSpace(request.ContextToken) || request.Text.Length == 0)
    {
      throw new ArgumentException("A context token and text are required.");
    }
    if (!_editableContexts.TryGet(request.ContextToken, out var expected) ||
        expected is null)
    {
      return FailedInsertion("contextInvalid", "The editable context is no longer valid.");
    }

    var current = await _coordinator
        .CaptureAsync(new ContextRequest(Guid.NewGuid().ToString("D")), _reader.ReadEditable)
        .ConfigureAwait(false);
    if (current.Value is null)
    {
      return FailedInsertion(
          current.Error?.Code ?? "contextUnavailable",
          current.Error?.DebugMessage ?? "The editable context could not be validated.");
    }
    if (!Matches(expected, current.Value))
    {
      _editableContexts.Invalidate();
      return FailedInsertion("contextChanged", "The editable context changed before insertion.");
    }

    var inputs = CreateUnicodeInputs(request.Text);
    var inserted = NativeMethods.SendInput(
        checked((uint)inputs.Length),
        inputs,
        Marshal.SizeOf<NativeMethods.Input>());
    _editableContexts.Invalidate();
    if (inserted != inputs.Length)
    {
      var error = new Win32Exception(Marshal.GetLastWin32Error());
      return FailedInsertion(
          "inputInjectionFailed",
          $"SendInput inserted {inserted} of {inputs.Length} events: {error.Message}");
    }
    return new TextInsertionResult(true, null);
  }

  private void OnInputActivity(InputActivity activity)
  {
    _editableContexts.Invalidate();
    _ = SendNotificationAsync("inputObservation.activity", activity);
  }

  private void OnInputCommandRequested(InputCommandRequested requested)
  {
    _ = SendNotificationAsync("inputInterception.commandRequested", requested);
  }

  private void OnInputInterceptionDismissed(InputInterceptionDismissed dismissed)
  {
    _ = SendNotificationAsync("inputInterception.dismissed", dismissed);
  }

  private async Task SendNotificationAsync(string method, object argument)
  {
    try
    {
      await _rpc.NotifyAsync(method, argument).ConfigureAwait(false);
    }
    catch (Exception exception)
    {
      Console.Error.WriteLine($"Could not send {method}: {exception.Message}");
    }
  }

  private static bool Matches(
      EditableContextCapture expected,
      EditableContextCapture current)
  {
    return expected.Target == current.Target &&
           expected.Input.Before == current.Input.Before &&
           expected.Input.After == current.Input.After &&
           expected.Selection.Status == current.Selection.Status &&
           current.Control.IsEditable &&
           current.Control.IsReadOnly != true &&
           !current.Control.IsPassword;
  }

  private static NativeMethods.Input[] CreateUnicodeInputs(string text)
  {
    var inputs = new NativeMethods.Input[text.Length * 2];
    for (var index = 0; index < text.Length; index++)
    {
      inputs[index * 2] = CreateKeyboardInput(text[index], false);
      inputs[index * 2 + 1] = CreateKeyboardInput(text[index], true);
    }
    return inputs;
  }

  private static NativeMethods.Input CreateKeyboardInput(char character, bool keyUp)
  {
    return new NativeMethods.Input
    {
      Type = NativeMethods.InputKeyboard,
      Data = new NativeMethods.InputUnion
      {
        Keyboard = new NativeMethods.KeyboardInput
        {
          ScanCode = character,
          Flags = NativeMethods.KeyeventfUnicode |
                  (keyUp ? NativeMethods.KeyeventfKeyup : 0),
        },
      },
    };
  }

  private static TextInsertionResult FailedInsertion(string code, string message)
  {
    return new TextInsertionResult(false, new NativeError(code, message));
  }

  public void Dispose()
  {
    _hookHost.InputActivity -= OnInputActivity;
    _hookHost.InputCommandRequested -= OnInputCommandRequested;
    _hookHost.InputInterceptionDismissed -= OnInputInterceptionDismissed;
  }
}
