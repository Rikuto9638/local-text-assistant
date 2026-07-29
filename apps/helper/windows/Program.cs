using System.Text.Json;
using LocalTextAssistant.NativeHelper.Windows;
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
using var messageThread = new WindowsMessageThread();
using var contextCapture = new ContextCaptureFeature(messageThread);
using var surface = new SurfaceFeature(messageThread);
await using var runtime = new NativeHelperRuntime(messageThread, contextCapture);
runtime.Attach(rpc);
surface.Attach(rpc);
rpc.AddLocalRpcTarget(runtime);
rpc.AddLocalRpcTarget(contextCapture);
rpc.AddLocalRpcTarget(surface);
rpc.StartListening();

await Task.WhenAny(rpc.Completion, runtime.FatalExit);
