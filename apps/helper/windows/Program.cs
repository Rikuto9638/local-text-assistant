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
using var automationWorker = new UiAutomationWorker();
var captureCoordinator =
    new CaptureCoordinator(activeContextReader, automationWorker);
var captureReader = new CaptureReader();
var editableContexts = new EditableContextRegistry();
var contextRpc =
    new ContextRpcTarget(
        captureCoordinator,
        captureReader,
        editableContexts);
using var hookHost = new SharedHookHost(dispatcher);
using var surfaceRpc = new SurfaceRpcTarget(hookHost, rpc);
using var inputRpc = new InputRpcTarget(
    hookHost,
    captureCoordinator,
    captureReader,
    editableContexts,
    rpc);
var textEditRpc = new TextEditRpcTarget(
    captureCoordinator,
    captureReader,
    editableContexts);
await using var runtime = new NativeHelperRuntime(
    rpc,
    captureCoordinator,
    hookHost,
    dispatcher);

rpc.AddLocalRpcTarget(runtime);
rpc.AddLocalRpcTarget(contextRpc);
rpc.AddLocalRpcTarget(surfaceRpc);
rpc.AddLocalRpcTarget(inputRpc);
rpc.AddLocalRpcTarget(textEditRpc);
rpc.StartListening();

await Task.WhenAny(rpc.Completion, runtime.FatalExit);
