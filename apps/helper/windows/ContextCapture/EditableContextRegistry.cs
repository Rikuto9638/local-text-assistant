using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class EditableContextRegistry
{
  private static readonly TimeSpan ContextLifetime = TimeSpan.FromSeconds(30);

  private readonly object _gate = new();
  private readonly Dictionary<string, RegisteredEditableContext> _captures = [];

  internal void Add(EditableContextCapture capture)
  {
    lock (_gate)
    {
      _captures.Clear();
      _captures[capture.ContextToken] = new RegisteredEditableContext(
          capture,
          DateTimeOffset.UtcNow + ContextLifetime);
    }
  }

  internal bool TryGet(string contextToken, out EditableContextCapture? capture)
  {
    lock (_gate)
    {
      if (!_captures.TryGetValue(contextToken, out var registered) ||
          registered.ExpiresAt <= DateTimeOffset.UtcNow)
      {
        _captures.Remove(contextToken);
        capture = null;
        return false;
      }
      capture = registered.Capture;
      return true;
    }
  }

  internal bool Contains(string contextToken)
  {
    return TryGet(contextToken, out _);
  }

  internal void Invalidate()
  {
    lock (_gate)
    {
      _captures.Clear();
    }
  }

  private sealed record RegisteredEditableContext(
      EditableContextCapture Capture,
      DateTimeOffset ExpiresAt);
}
