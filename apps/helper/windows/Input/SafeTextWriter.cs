using System.ComponentModel;
using System.Text;
using System.Windows.Automation;
using LocalTextAssistant.NativeHelper.Windows.ContextCapture;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.Input;

internal static class SafeTextWriter
{
  internal const string ReplaceSelection = "replaceSelection";
  internal const string ReplaceInput = "replaceInput";
  internal const string InsertAtCaret = "insertAtCaret";

  private const uint MessageTimeoutMilliseconds = 2_000;

  internal static string[] GetSupportedOperations(
      AutomationElement focusedElement,
      nint focusWindow,
      bool canReplaceSelectionWithValue,
      bool canInsertAtCaretWithValue)
  {
    if (focusWindow == 0)
    {
      return [];
    }
    if (IsNativeEditControl(focusWindow))
    {
      return [ReplaceSelection, ReplaceInput, InsertAtCaret];
    }
    if (!TryGetWritableValuePattern(focusedElement, out _))
    {
      return [];
    }
    var operations = new List<string> { ReplaceInput };
    if (canReplaceSelectionWithValue)
    {
      operations.Add(ReplaceSelection);
    }
    if (canInsertAtCaretWithValue)
    {
      operations.Add(InsertAtCaret);
    }
    return [.. operations];
  }

  internal static bool Apply(
      AutomationElement focusedElement,
      nint foregroundWindow,
      nint focusWindow,
      string operation,
      string text,
      string? completeValue)
  {
    if (NativeMethods.GetForegroundWindow() != foregroundWindow)
    {
      throw new CaptureException(
          "foregroundChanged",
          "The foreground window changed before the safe text edit.");
    }
    if (!HasCurrentFocus(foregroundWindow, focusWindow))
    {
      throw new CaptureException(
          "contextChanged",
          "The focused control changed before the safe text edit.");
    }

    if (IsNativeEditControl(focusWindow))
    {
      return ApplyNativeEdit(focusWindow, operation, text);
    }
    if (completeValue is null ||
        !TryGetWritableValuePattern(focusedElement, out var valuePattern) ||
        valuePattern is null)
    {
      throw new CaptureException(
          "editUnsupported",
          "The target does not expose a target-bound text editing interface.");
    }

    try
    {
      valuePattern.SetValue(completeValue);
      return true;
    }
    catch (Exception exception)
    {
      throw new CaptureException(
          "textEditFailed",
          "The target rejected the UI Automation value update.",
          exception);
    }
  }

  private static bool ApplyNativeEdit(nint focusWindow, string operation, string text)
  {
    var message = operation switch
    {
      ReplaceInput => NativeMethods.WmSetText,
      ReplaceSelection or InsertAtCaret => NativeMethods.EmReplaceSel,
      _ => throw new CaptureException(
          "editUnsupported",
          "The text edit operation is unsupported."),
    };
    var delivered = NativeMethods.SendMessageTimeout(
        focusWindow,
        message,
        message == NativeMethods.EmReplaceSel ? 1u : 0u,
        text,
        NativeMethods.SmtoBlock | NativeMethods.SmtoAbortIfHung,
        MessageTimeoutMilliseconds,
        out var result);
    if (delivered == 0)
    {
      throw new CaptureException(
          "textEditFailed",
          new Win32Exception().Message);
    }
    if (message == NativeMethods.WmSetText && result == 0)
    {
      throw new CaptureException(
          "textEditFailed",
          "The native edit control rejected the replacement text.");
    }
    return true;
  }

  private static bool IsNativeEditControl(nint window)
  {
    if (window == 0)
    {
      return false;
    }
    var className = new StringBuilder(256);
    if (NativeMethods.GetClassName(window, className, className.Capacity) == 0)
    {
      return false;
    }
    var value = className.ToString();
    return value.Equals("Edit", StringComparison.OrdinalIgnoreCase) ||
           value.StartsWith("RichEdit", StringComparison.OrdinalIgnoreCase);
  }

  private static bool HasCurrentFocus(nint foregroundWindow, nint expectedFocusWindow)
  {
    if (expectedFocusWindow == 0)
    {
      return false;
    }
    var threadId = NativeMethods.GetWindowThreadProcessId(foregroundWindow, out _);
    if (threadId == 0)
    {
      return false;
    }
    var info = new NativeMethods.GuiThreadInfo
    {
      Size = (uint)System.Runtime.InteropServices.Marshal.SizeOf<NativeMethods.GuiThreadInfo>(),
    };
    return NativeMethods.GetGUIThreadInfo(threadId, ref info) &&
           info.FocusWindow == expectedFocusWindow;
  }

  private static bool TryGetWritableValuePattern(
      AutomationElement element,
      out ValuePattern? pattern)
  {
    var current = element;
    while (current is not null)
    {
      try
      {
        if (current.TryGetCurrentPattern(ValuePattern.Pattern, out var value) &&
            value is ValuePattern candidate &&
            !candidate.Current.IsReadOnly)
        {
          pattern = candidate;
          return true;
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch
      {
        pattern = null;
        return false;
      }
    }
    pattern = null;
    return false;
  }
}
