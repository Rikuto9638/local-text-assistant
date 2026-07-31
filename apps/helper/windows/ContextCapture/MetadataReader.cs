using System.Diagnostics;
using System.Windows.Automation;
using LocalTextAssistant.NativeHelper.Windows.Protocol;
using LocalTextAssistant.NativeHelper.Windows.Win32;
using LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

namespace LocalTextAssistant.NativeHelper.Windows.ContextCapture;

internal static class MetadataReader
{
  private static readonly AutomationPattern? TextEditPattern =
      AutomationPattern.LookupById(10032);
  private static readonly AutomationProperty? AriaRoleProperty =
      AutomationProperty.LookupById(30101);

  internal static WindowSnapshot ReadWindow(nint window)
  {
    NativeMethods.GetWindowThreadProcessId(window, out var rawProcessId);
    var titleLength = NativeMethods.GetWindowTextLength(window);
    var titleBuffer = new System.Text.StringBuilder(titleLength + 1);
    NativeMethods.GetWindowText(window, titleBuffer, titleBuffer.Capacity);

    var processId = checked((int)rawProcessId);
    var appName = string.Empty;
    string? executableName = null;
    try
    {
      using var process = Process.GetProcessById(processId);
      appName = process.ProcessName;
      try
      {
        var path = process.MainModule?.FileName;
        executableName = path is null ? null : Path.GetFileName(path);
        appName = process.MainModule?.FileVersionInfo.FileDescription ?? appName;
      }
      catch
      {
        // Process metadata is best-effort.
      }
    }
    catch
    {
      // Process metadata is best-effort.
    }

    var bounds = ReadWindowBounds(window);

    PhysicalRect? clientBounds = null;
    if (NativeMethods.GetClientRect(window, out var clientRect) &&
        clientRect.Right > clientRect.Left &&
        clientRect.Bottom > clientRect.Top)
    {
      var topLeft = new NativeMethods.Point
      {
        X = clientRect.Left,
        Y = clientRect.Top,
      };
      var bottomRight = new NativeMethods.Point
      {
        X = clientRect.Right,
        Y = clientRect.Bottom,
      };
      if (NativeMethods.ClientToScreen(window, ref topLeft) &&
          NativeMethods.ClientToScreen(window, ref bottomRight))
      {
        clientBounds = new PhysicalRect(
            topLeft.X,
            topLeft.Y,
            bottomRight.X - topLeft.X,
            bottomRight.Y - topLeft.Y);
      }
    }

    return new WindowSnapshot(
        $"0x{window.ToInt64():X}",
        processId,
        titleBuffer.ToString(),
        appName,
        executableName,
        bounds,
        clientBounds);
  }

  internal static PhysicalRect? ReadWindowBounds(nint window)
  {
    if (!NativeMethods.GetWindowRect(window, out var rect) ||
        rect.Right <= rect.Left ||
        rect.Bottom <= rect.Top)
    {
      return null;
    }
    return new PhysicalRect(
        rect.Left,
        rect.Top,
        rect.Right - rect.Left,
        rect.Bottom - rect.Top);
  }

  internal static PhysicalRect? ReadFocusedDocumentBounds(ActiveContext activeContext)
  {
    var current = FocusedElementResolver.Resolve(activeContext);
    PhysicalRect? documentBounds = null;
    while (current is not null)
    {
      try
      {
        if (current.Current.ControlType == ControlType.Document)
        {
          documentBounds = ToPhysicalRect(current.Current.BoundingRectangle);
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch (ElementNotAvailableException)
      {
        return null;
      }
    }
    return documentBounds;
  }

  internal static FocusedControlSnapshot ReadFocusedControl(
      AutomationElement element,
      AutomationElement? textProvider)
  {
    static T Read<T>(Func<T> reader, T fallback)
    {
      try
      {
        return reader();
      }
      catch
      {
        return fallback;
      }
    }

    var (isEditable, isReadOnly) = ReadEditability(element);
    if (!isEditable && textProvider is not null)
    {
      (isEditable, isReadOnly) = ReadEditability(textProvider);
    }
    return new FocusedControlSnapshot(
        Read(() => element.Current.Name, string.Empty),
        Read(() => element.Current.AutomationId, string.Empty),
        Read(() => element.Current.ControlType.ProgrammaticName, string.Empty),
        Read(() => element.Current.LocalizedControlType, string.Empty),
        Read(() => element.Current.ClassName, string.Empty),
        Read(() => element.Current.HelpText, string.Empty),
        Read(
            () => AriaRoleProperty is null
                ? string.Empty
                : element.GetCurrentPropertyValue(AriaRoleProperty) as string ?? string.Empty,
            string.Empty),
        Read(() => string.Join(".", element.GetRuntimeId()), null),
        Read(() => ToPhysicalRect(element.Current.BoundingRectangle), null),
        isEditable,
        isReadOnly,
        ReadLabelledBy(element));
  }

  internal static AccessibilityElementReference? ReadLabelledBy(AutomationElement element)
  {
    try
    {
      var label = element.Current.LabeledBy;
      return label is null
          ? null
          : new AccessibilityElementReference(
              label.Current.Name,
              label.Current.ControlType.ProgrammaticName,
              label.Current.LocalizedControlType);
    }
    catch
    {
      return null;
    }
  }

  internal static ContextTargetSnapshot ToTarget(
      WindowSnapshot window,
      FocusedControlSnapshot focusedControl)
  {
    return new ContextTargetSnapshot(
        new WindowTargetSnapshot(window.Hwnd, window.ProcessId),
        new FocusedControlTargetSnapshot(
            focusedControl.AutomationId,
            focusedControl.ControlType,
            focusedControl.ClassName,
            focusedControl.RuntimeId,
            focusedControl.Bounds,
            focusedControl.IsEditable));
  }

  private static (bool IsEditable, bool? IsReadOnly) ReadEditability(
      AutomationElement focused)
  {
    var current = focused;
    while (current is not null)
    {
      try
      {
        if (TextEditPattern is not null &&
            current.TryGetCurrentPattern(TextEditPattern, out _))
        {
          return (true, false);
        }
        if (current.TryGetCurrentPattern(ValuePattern.Pattern, out var value) &&
            value is ValuePattern valuePattern)
        {
          var readOnly = valuePattern.Current.IsReadOnly;
          return (!readOnly, readOnly);
        }
        if (current.Current.IsKeyboardFocusable &&
            current.TryGetCurrentPattern(TextPattern.Pattern, out var text) &&
            text is TextPattern textPattern &&
            InputReader.TryReadTextPatternReadOnly(textPattern, out var textReadOnly))
        {
          return (!textReadOnly, textReadOnly);
        }
        current = TreeWalker.ControlViewWalker.GetParent(current);
      }
      catch (ElementNotAvailableException)
      {
        break;
      }
    }
    return (false, null);
  }

  private static PhysicalRect? ToPhysicalRect(System.Windows.Rect rect)
  {
    if (rect.IsEmpty ||
        !double.IsFinite(rect.X) ||
        !double.IsFinite(rect.Y) ||
        !double.IsFinite(rect.Width) ||
        !double.IsFinite(rect.Height) ||
        rect.Width <= 0 ||
        rect.Height <= 0)
    {
      return null;
    }
    return new PhysicalRect(
        (int)Math.Round(rect.X),
        (int)Math.Round(rect.Y),
        Math.Max(1, (int)Math.Round(rect.Width)),
        Math.Max(1, (int)Math.Round(rect.Height)));
  }
}
