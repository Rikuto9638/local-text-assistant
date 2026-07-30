using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class EditableContextRegistry
{
  private static readonly TimeSpan ContextLifetime = TimeSpan.FromMinutes(10);

  private readonly object _gate = new();
  private readonly Dictionary<string, RegisteredEditableContext> _captures = [];
  private readonly Dictionary<string, RegisteredRichContext> _richCaptures = [];

  internal void Add(EditableContextCapture capture)
  {
    lock (_gate)
    {
      _captures.Clear();
      _richCaptures.Clear();
      _captures[capture.ContextToken] = new RegisteredEditableContext(
          capture,
          DateTimeOffset.UtcNow + ContextLifetime);
    }
  }

  internal void Add(RichContextCapture capture)
  {
    if (capture.ContextToken is null)
    {
      return;
    }
    lock (_gate)
    {
      _captures.Clear();
      _richCaptures.Clear();
      var expiresAt = DateTimeOffset.UtcNow + ContextLifetime;
      _captures[capture.ContextToken] = new RegisteredEditableContext(
          new EditableContextCapture(
              capture.ContextToken,
              capture.CapturedAt,
              capture.Target,
              capture.Caret,
              new EditableSelectionContext(capture.Selection.Status),
              capture.Control),
          expiresAt);
      _richCaptures[capture.ContextToken] = new RegisteredRichContext(capture, expiresAt);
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
        _richCaptures.Remove(contextToken);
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

  internal bool TryGetRich(string contextToken, out RichContextCapture? capture)
  {
    lock (_gate)
    {
      if (!_richCaptures.TryGetValue(contextToken, out var registered) ||
          registered.ExpiresAt <= DateTimeOffset.UtcNow)
      {
        _richCaptures.Remove(contextToken);
        _captures.Remove(contextToken);
        capture = null;
        return false;
      }
      capture = registered.Capture;
      return true;
    }
  }

  internal bool Release(string contextToken)
  {
    lock (_gate)
    {
      var editableRemoved = _captures.Remove(contextToken);
      var richRemoved = _richCaptures.Remove(contextToken);
      return editableRemoved || richRemoved;
    }
  }

  internal void Invalidate()
  {
    lock (_gate)
    {
      _captures.Clear();
      _richCaptures.Clear();
    }
  }

  private sealed record RegisteredEditableContext(
      EditableContextCapture Capture,
      DateTimeOffset ExpiresAt);

  private sealed record RegisteredRichContext(
      RichContextCapture Capture,
      DateTimeOffset ExpiresAt);
}
