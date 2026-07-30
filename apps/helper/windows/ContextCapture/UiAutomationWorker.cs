using System.Collections.Concurrent;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class UiAutomationWorker : IDisposable
{
  private readonly BlockingCollection<Action> _queue = new();
  private readonly Thread _thread;
  private bool _disposed;

  internal UiAutomationWorker()
  {
    _thread = new Thread(Run)
    {
      IsBackground = true,
      Name = "Native Helper UI Automation Worker",
    };
    _thread.SetApartmentState(ApartmentState.MTA);
    _thread.Start();
  }

  internal Task<T> InvokeAsync<T>(Func<T> operation)
  {
    if (_disposed)
    {
      return Task.FromException<T>(
          new ObjectDisposedException(nameof(UiAutomationWorker)));
    }

    var completion =
        new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
    try
    {
      _queue.Add(() =>
      {
        try
        {
          completion.SetResult(operation());
        }
        catch (Exception exception)
        {
          completion.SetException(exception);
        }
      });
    }
    catch (InvalidOperationException)
    {
      completion.SetException(new ObjectDisposedException(nameof(UiAutomationWorker)));
    }
    return completion.Task;
  }

  private void Run()
  {
    foreach (var operation in _queue.GetConsumingEnumerable())
    {
      operation();
    }
  }

  public void Dispose()
  {
    if (_disposed)
    {
      return;
    }
    _disposed = true;
    _queue.CompleteAdding();
    if (_thread.Join(TimeSpan.FromSeconds(1)))
    {
      _queue.Dispose();
    }
  }
}
