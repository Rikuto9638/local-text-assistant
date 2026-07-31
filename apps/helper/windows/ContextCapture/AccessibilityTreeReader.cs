using System.Windows.Automation;
using LocalTextAssistant.NativeHelper.Windows.Protocol;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class AccessibilityTreeReader
{
  private static readonly AutomationProperty? AriaRoleProperty =
      AutomationProperty.LookupById(30101);
  private static readonly AutomationProperty? PositionInSetProperty =
      AutomationProperty.LookupById(30152);
  private static readonly AutomationProperty? SizeOfSetProperty =
      AutomationProperty.LookupById(30153);
  private static readonly AutomationProperty? LevelProperty =
      AutomationProperty.LookupById(30154);
  private static readonly AutomationProperty? FullDescriptionProperty =
      AutomationProperty.LookupById(30159);

  internal static RichAccessibilityTree Read(
      nint foregroundWindow,
      AutomationElement focusedElement,
      ResolvedContextCaptureOptions options)
  {
    if (options.AccessibilityTreeNodeLimit == 0 ||
        options.AccessibilityTreeDepthLimit == 0 ||
        options.AccessibilityTreeTextLimit == 0)
    {
      return new RichAccessibilityTree("disabled", [], 0, 0, false);
    }

    try
    {
      var root = AutomationElement.FromHandle(foregroundWindow);
      if (root is null)
      {
        return new RichAccessibilityTree("unavailable", [], 0, 0, false);
      }

      var state = new CaptureState(
          focusedElement,
          options.AccessibilityTreeNodeLimit,
          options.AccessibilityTreeDepthLimit,
          options.AccessibilityTreeTextLimit);
      var snapshot = state.ReadNode(root, 0, false);
      return snapshot is null
          ? new RichAccessibilityTree("unavailable", [], 0, state.TextActualLength, false)
          : new RichAccessibilityTree(
              "available",
              [snapshot],
              state.CapturedNodeCount,
              state.TextActualLength,
              state.Truncated);
    }
    catch
    {
      return new RichAccessibilityTree("unavailable", [], 0, 0, false);
    }
  }

  private sealed class CaptureState(
      AutomationElement focusedElement,
      int nodeLimit,
      int depthLimit,
      int textLimit)
  {
    private int _remainingText = textLimit;

    internal int CapturedNodeCount { get; private set; }
    internal int TextActualLength { get; private set; }
    internal bool Truncated { get; private set; }

    internal AccessibilityNodeSnapshot? ReadNode(
        AutomationElement element,
        int depth,
        bool ancestorIsPassword)
    {
      if (nodeLimit >= 0 && CapturedNodeCount >= nodeLimit)
      {
        Truncated = true;
        return null;
      }
      CapturedNodeCount++;

      var isPassword = ancestorIsPassword ||
          Read(() => element.Current.IsPassword, false);
      var name = TakeText(Read(() => element.Current.Name, string.Empty));
      var localizedControlType = TakeText(
          Read(() => element.Current.LocalizedControlType, string.Empty));
      var itemType = TakeText(Read(() => element.Current.ItemType, string.Empty));
      var itemStatus = TakeText(Read(() => element.Current.ItemStatus, string.Empty));
      var helpText = TakeText(Read(() => element.Current.HelpText, string.Empty));
      var fullDescription = TakeText(ReadAutomationString(
          element,
          FullDescriptionProperty));
      var ariaRole = TakeText(ReadAutomationString(element, AriaRoleProperty));
      var labelledBy = ReadLabelledBy(element);
      var directValue = ReadValue(element, isPassword);
      var children = new List<AccessibilityNodeSnapshot>();
      var childrenTruncated = false;

      AutomationElement? child = null;
      try
      {
        child = TreeWalker.ContentViewWalker.GetFirstChild(element);
      }
      catch
      {
        childrenTruncated = true;
        Truncated = true;
      }

      if (child is not null && depthLimit >= 0 && depth + 1 >= depthLimit)
      {
        childrenTruncated = true;
        Truncated = true;
      }
      else
      {
        while (child is not null)
        {
          var childSnapshot = ReadNode(child, depth + 1, isPassword);
          if (childSnapshot is null)
          {
            childrenTruncated = true;
            break;
          }
          children.Add(childSnapshot);
          try
          {
            child = TreeWalker.ContentViewWalker.GetNextSibling(child);
          }
          catch
          {
            childrenTruncated = true;
            Truncated = true;
            break;
          }
        }
      }

      var (isEditable, isReadOnly) = ReadDirectEditability(element);
      return new AccessibilityNodeSnapshot(
          name,
          Read(() => element.Current.ControlType.ProgrammaticName, string.Empty),
          localizedControlType,
          itemType,
          itemStatus,
          helpText,
          fullDescription,
          ariaRole,
          ReadAutomationInt(element, PositionInSetProperty),
          ReadAutomationInt(element, SizeOfSetProperty),
          ReadAutomationInt(element, LevelProperty),
          IsFocused(element),
          Read(() => element.Current.IsEnabled, false),
          Read(() => element.Current.IsOffscreen, false),
          isEditable,
          isReadOnly,
          ReadToggleState(element),
          ReadSelectionState(element),
          ReadExpandCollapseState(element),
          labelledBy,
          directValue,
          children.ToArray(),
          childrenTruncated);
    }

    private AccessibilityElementReference? ReadLabelledBy(AutomationElement element)
    {
      try
      {
        var label = element.Current.LabeledBy;
        return label is null
            ? null
            : new AccessibilityElementReference(
                TakeText(label.Current.Name),
                label.Current.ControlType.ProgrammaticName,
                TakeText(label.Current.LocalizedControlType));
      }
      catch
      {
        return null;
      }
    }

    private AccessibilityTextSnapshot ReadValue(
        AutomationElement element,
        bool isPassword)
    {
      if (isPassword)
      {
        return new AccessibilityTextSnapshot("redacted", string.Empty, 0, false);
      }
      try
      {
        if (!element.TryGetCurrentPattern(ValuePattern.Pattern, out var rawValue) ||
            rawValue is not ValuePattern valuePattern)
        {
          return new AccessibilityTextSnapshot("unavailable", string.Empty, 0, false);
        }
        var value = valuePattern.Current.Value ?? string.Empty;
        var captured = TakeText(value);
        return new AccessibilityTextSnapshot(
            "available",
            captured,
            value.Length,
            captured.Length < value.Length);
      }
      catch
      {
        return new AccessibilityTextSnapshot("unavailable", string.Empty, 0, false);
      }
    }

    private string TakeText(string value)
    {
      TextActualLength = (int)Math.Min(
          int.MaxValue,
          (long)TextActualLength + value.Length);
      if (_remainingText < 0)
      {
        return value;
      }
      if (value.Length <= _remainingText)
      {
        _remainingText -= value.Length;
        return value;
      }
      Truncated = true;
      var captured = _remainingText == 0 ? string.Empty : value[.._remainingText];
      _remainingText = 0;
      return captured;
    }

    private static string ReadAutomationString(
        AutomationElement element,
        AutomationProperty? property)
    {
      if (property is null)
      {
        return string.Empty;
      }
      try
      {
        var value = element.GetCurrentPropertyValue(property, true);
        return value == AutomationElement.NotSupported
            ? string.Empty
            : value as string ?? string.Empty;
      }
      catch
      {
        return string.Empty;
      }
    }

    private static int? ReadAutomationInt(
        AutomationElement element,
        AutomationProperty? property)
    {
      if (property is null)
      {
        return null;
      }
      try
      {
        var value = element.GetCurrentPropertyValue(property, true);
        return value == AutomationElement.NotSupported || value is not int result
            ? null
            : result;
      }
      catch
      {
        return null;
      }
    }

    private bool IsFocused(AutomationElement element)
    {
      try
      {
        return Automation.Compare(element, focusedElement);
      }
      catch
      {
        return false;
      }
    }

    private static (bool IsEditable, bool? IsReadOnly) ReadDirectEditability(
        AutomationElement element)
    {
      try
      {
        if (element.TryGetCurrentPattern(ValuePattern.Pattern, out var rawValue) &&
            rawValue is ValuePattern valuePattern)
        {
          var isReadOnly = valuePattern.Current.IsReadOnly;
          return (!isReadOnly, isReadOnly);
        }
        if (element.TryGetCurrentPattern(TextPattern.Pattern, out _))
        {
          return (element.Current.IsKeyboardFocusable, null);
        }
      }
      catch
      {
      }
      return (false, null);
    }

    private static string? ReadToggleState(AutomationElement element)
    {
      try
      {
        return element.TryGetCurrentPattern(TogglePattern.Pattern, out var value) &&
               value is TogglePattern pattern
            ? pattern.Current.ToggleState.ToString()
            : null;
      }
      catch
      {
        return null;
      }
    }

    private static bool? ReadSelectionState(AutomationElement element)
    {
      try
      {
        return element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out var value) &&
               value is SelectionItemPattern pattern
            ? pattern.Current.IsSelected
            : null;
      }
      catch
      {
        return null;
      }
    }

    private static string? ReadExpandCollapseState(AutomationElement element)
    {
      try
      {
        return element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out var value) &&
               value is ExpandCollapsePattern pattern
            ? pattern.Current.ExpandCollapseState.ToString()
            : null;
      }
      catch
      {
        return null;
      }
    }

    private static T Read<T>(Func<T> read, T fallback)
    {
      try
      {
        return read();
      }
      catch
      {
        return fallback;
      }
    }
  }
}
