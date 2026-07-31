using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal sealed class EditableContextRegistry
{
  private readonly object _gate = new();
  private readonly Dictionary<string, EditableContextCapture> _captures = [];
  private readonly Dictionary<string, RichContextCapture> _richCaptures = [];

  internal void Add(EditableContextCapture capture)
  {
    lock (_gate)
    {
      _captures.Clear();
      _richCaptures.Clear();
      _captures[capture.ContextToken] = capture;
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
      _captures[capture.ContextToken] = new EditableContextCapture(
          capture.ContextToken,
          capture.CapturedAt,
          capture.Target,
          capture.Caret,
          new EditableSelectionContext(capture.Selection.Status),
          capture.Control);
      _richCaptures[capture.ContextToken] = capture;
    }
  }

  internal bool TryGet(string contextToken, out EditableContextCapture? capture)
  {
    lock (_gate)
    {
      if (!_captures.TryGetValue(contextToken, out capture))
      {
        capture = null;
        return false;
      }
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
      if (!_richCaptures.TryGetValue(contextToken, out capture))
      {
        capture = null;
        return false;
      }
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
}
