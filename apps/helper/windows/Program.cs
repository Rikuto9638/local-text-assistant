using System.Text.Json;
using LocalTextAssistant.NativeHelper.Windows.ContextCapture;
using LocalTextAssistant.NativeHelper.Windows.Input;
using LocalTextAssistant.NativeHelper.Windows.Interaction;
using LocalTextAssistant.NativeHelper.Windows.Runtime;
using LocalTextAssistant.NativeHelper.Windows.Surface;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;
using StreamJsonRpc;

NativeMethods.SetProcessDpiAwarenessContext(
    NativeMethods.DpiAwarenessContextPerMonitorAwareV2);

var formatter = new SystemTextJsonFormatter
{
  JsonSerializerOptions =
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
    },
};

using var handler = new HeaderDelimitedMessageHandler(
    Console.OpenStandardOutput(),
    Console.OpenStandardInput(),
    formatter);
using var rpc = new JsonRpc(handler);
using var dispatcher = new Win32Dispatcher();
var activeContextReader = new ActiveContextReader(dispatcher);
using var uiAutomationWorker = new UiAutomationWorker();
var contextCaptureCoordinator =
    new ContextCaptureCoordinator(activeContextReader, uiAutomationWorker);
var contextCaptureReader = new ContextCaptureReader();
var editableContexts = new EditableContextRegistry();
var contextCaptureRpc =
    new ContextCaptureRpcTarget(
        contextCaptureCoordinator,
        contextCaptureReader,
        editableContexts);
using var hookHost = new SharedHookHost(dispatcher);
using var surfaceRpc = new SurfaceRpcTarget(hookHost, rpc);
using var inputRpc = new InputRpcTarget(
    hookHost,
    contextCaptureCoordinator,
    contextCaptureReader,
    editableContexts,
    rpc);
var textEditRpc = new TextEditRpcTarget(
    contextCaptureCoordinator,
    contextCaptureReader,
    editableContexts);
await using var runtime = new NativeHelperRuntime(
    rpc,
    contextCaptureCoordinator,
    hookHost,
    dispatcher);

rpc.AddLocalRpcTarget(runtime);
rpc.AddLocalRpcTarget(contextCaptureRpc);
rpc.AddLocalRpcTarget(surfaceRpc);
rpc.AddLocalRpcTarget(inputRpc);
rpc.AddLocalRpcTarget(textEditRpc);
rpc.StartListening();

await Task.WhenAny(rpc.Completion, runtime.FatalExit);
