using System.Collections.Concurrent;
using System.ComponentModel;
using System.Runtime.InteropServices;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Win32;

internal sealed class Win32Dispatcher : IDisposable
{
  private readonly ConcurrentQueue<QueuedCommand> _commands = new();
  private readonly object _commandGate = new();
  private readonly ManualResetEventSlim _ready = new();
  private readonly Thread _thread;
  private uint _threadId;
  private Task? _stopTask;
  private bool _acceptingCommands = true;
  private bool _disposed;

  internal Win32Dispatcher()
  {
    _thread = new Thread(Run)
    {
      IsBackground = true,
      Name = "Native Helper Win32 Message Thread",
    };
    _thread.Start();
    _ready.Wait();
  }

  internal Task<T> InvokeAsync<T>(Func<T> action)
  {
    lock (_commandGate)
    {
      if (_disposed)
      {
        return Task.FromException<T>(new ObjectDisposedException(nameof(Win32Dispatcher)));
      }
      if (!_acceptingCommands)
      {
        return Task.FromException<T>(
            new InvalidOperationException("The Win32 message thread is stopping."));
      }
      return EnqueueLocked(action);
    }
  }

  internal Task InvokeAsync(Action action)
  {
    return InvokeAsync(() =>
    {
      action();
      return true;
    });
  }

  internal void Post(Action action)
  {
    var command = new QueuedCommand(
        action,
        _ =>
        {
          // Hook callbacks cannot surface asynchronous command failures.
        });
    _commands.Enqueue(command);
    if (!NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmAppCommand, 0, 0))
    {
      command.Fail(new Win32Exception(
          Marshal.GetLastWin32Error(),
          "Could not post a hook command to the Win32 message thread."));
    }
  }

  internal Task StopAsync()
  {
    lock (_commandGate)
    {
      if (_stopTask is not null)
      {
        return _stopTask;
      }
      if (_disposed)
      {
        return Task.CompletedTask;
      }

      _acceptingCommands = false;
      _stopTask = EnqueueLocked(() =>
      {
        if (!NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmQuit, 0, 0))
        {
          throw new Win32Exception(
              Marshal.GetLastWin32Error(),
              "Could not stop the Win32 message thread.");
        }
      });
      return _stopTask;
    }
  }

  private Task<T> EnqueueLocked<T>(Func<T> action)
  {
    var completion = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
    var command = new QueuedCommand(
        () =>
        {
          if (completion.Task.IsCompleted)
          {
            return;
          }
          try
          {
            completion.TrySetResult(action());
          }
          catch (Exception exception)
          {
            completion.TrySetException(exception);
          }
        },
        exception => completion.TrySetException(exception));
    _commands.Enqueue(command);
    if (!NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmAppCommand, 0, 0))
    {
      command.Fail(new Win32Exception(
          Marshal.GetLastWin32Error(),
          "Could not post a command to the Win32 message thread."));
    }
    return completion.Task;
  }

  private Task EnqueueLocked(Action action)
  {
    return EnqueueLocked(() =>
    {
      action();
      return true;
    });
  }

  private void Run()
  {
    try
    {
      _threadId = NativeMethods.GetCurrentThreadId();
      NativeMethods.PeekMessage(out _, 0, 0, 0, 0);
      _ready.Set();
      while (NativeMethods.GetMessage(out var message, 0, 0, 0) > 0)
      {
        if (message.Value == NativeMethods.WmAppCommand)
        {
          while (_commands.TryDequeue(out var command))
          {
            command.Execute();
          }
          continue;
        }
        NativeMethods.TranslateMessage(in message);
        NativeMethods.DispatchMessage(in message);
      }
    }
    finally
    {
      lock (_commandGate)
      {
        _acceptingCommands = false;
      }
      FailPendingCommands(new InvalidOperationException("The Win32 message thread has stopped."));
    }
  }

  private void FailPendingCommands(Exception exception)
  {
    while (_commands.TryDequeue(out var command))
    {
      command.Fail(exception);
    }
  }

  public void Dispose()
  {
    lock (_commandGate)
    {
      if (_disposed)
      {
        return;
      }
      _disposed = true;
      _acceptingCommands = false;
    }
    if (_thread.IsAlive)
    {
      NativeMethods.PostThreadMessage(_threadId, NativeMethods.WmQuit, 0, 0);
      _thread.Join(TimeSpan.FromSeconds(1));
    }
    _ready.Dispose();
  }

  private sealed record QueuedCommand(
      Action Execute,
      Action<Exception> Fail);
}
