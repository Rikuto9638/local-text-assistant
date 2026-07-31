using LocalTextAssistant.NativeHelper.Windows.Protocol;
using StreamJsonRpc;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class ContextCaptureRpcTarget(
    ContextCaptureCoordinator coordinator,
    ContextCaptureReader reader,
    EditableContextRegistry editableContexts)
{
  [JsonRpcMethod("context.configure", UseSingleObjectParameterDeserialization = true)]
  public ContextConfigureResult Configure(ContextConfigureRequest request)
  {
    if (request.ContextCapture is null)
    {
      throw new ArgumentException("Context capture options are required.");
    }
    coordinator.Configure(request.ContextCapture);
    editableContexts.Invalidate();
    return new ContextConfigureResult(true);
  }

  [JsonRpcMethod("context.inspect", UseSingleObjectParameterDeserialization = true)]
  public async Task<ContextInspectionResult> InspectAsync(ContextRequest request)
  {
    var result = await coordinator
        .CaptureAsync(request, reader.ReadInspection)
        .ConfigureAwait(false);
    return result.Value is null
        ? new ContextInspectionResult(false, null, result.Error)
        : new ContextInspectionResult(true, result.Value, null);
  }

  [JsonRpcMethod("context.inspectForeground", UseSingleObjectParameterDeserialization = true)]
  public async Task<ForegroundEvidenceResult> InspectForegroundAsync(ContextRequest request)
  {
    var result = await coordinator.InspectForegroundAsync(request).ConfigureAwait(false);
    return result.Value is null
        ? new ForegroundEvidenceResult(false, null, result.Error)
        : new ForegroundEvidenceResult(true, result.Value, null);
  }

  [JsonRpcMethod("context.captureSelection", UseSingleObjectParameterDeserialization = true)]
  public async Task<SelectionCaptureResult> CaptureSelectionAsync(ContextRequest request)
  {
    var result = await coordinator
        .CaptureAsync(request, reader.ReadSelection)
        .ConfigureAwait(false);
    return result.Value is null
        ? new SelectionCaptureResult(false, null, result.Error)
        : new SelectionCaptureResult(true, result.Value, null);
  }

  [JsonRpcMethod("context.captureInput", UseSingleObjectParameterDeserialization = true)]
  public async Task<InputCaptureResult> CaptureInputAsync(ContextRequest request)
  {
    var result = await coordinator
        .CaptureAsync(request, reader.ReadInput)
        .ConfigureAwait(false);
    return result.Value is null
        ? new InputCaptureResult(false, null, result.Error)
        : new InputCaptureResult(true, result.Value, null);
  }

  [JsonRpcMethod("context.captureInsertion", UseSingleObjectParameterDeserialization = true)]
  public async Task<InsertionCaptureResult> CaptureInsertionAsync(ContextRequest request)
  {
    var result = await coordinator
        .CaptureAsync(request, reader.ReadInsertion)
        .ConfigureAwait(false);
    return result.Value is null
        ? new InsertionCaptureResult(false, null, result.Error)
        : new InsertionCaptureResult(true, result.Value, null);
  }

  [JsonRpcMethod("context.captureEditable", UseSingleObjectParameterDeserialization = true)]
  public async Task<EditableContextCaptureResult> CaptureEditableAsync(ContextRequest request)
  {
    var result = await coordinator
        .CaptureAsync(request, reader.ReadEditable)
        .ConfigureAwait(false);
    if (result.Value is null)
    {
      return new EditableContextCaptureResult(false, null, result.Error);
    }
    editableContexts.Add(result.Value);
    return new EditableContextCaptureResult(true, result.Value, null);
  }

  [JsonRpcMethod("context.captureRich", UseSingleObjectParameterDeserialization = true)]
  public async Task<RichContextCaptureResult> CaptureRichAsync(ContextRequest request)
  {
    var result = await coordinator
        .CaptureAsync(request, captureRequest => reader.ReadRich(captureRequest))
        .ConfigureAwait(false);
    if (result.Value is null)
    {
      return new RichContextCaptureResult(false, null, result.Error);
    }
    var capture = result.Value;
    editableContexts.Add(capture);
    return new RichContextCaptureResult(true, capture, null);
  }
}
