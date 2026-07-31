using System.Runtime.InteropServices;
using System.Text;

namespace LocalTextAssistant.NativeHelper.Windows.Win32.Interop;

internal static partial class NativeMethods
{
  internal const uint WmQuit = 0x0012;
  internal const uint WmAppCommand = 0x8001;
  internal const uint WmKeyDown = 0x0100;
  internal const uint WmKeyUp = 0x0101;
  internal const uint WmSysKeyDown = 0x0104;
  internal const uint WmSysKeyUp = 0x0105;
  internal const uint WmLButtonDown = 0x0201;
  internal const uint WmRButtonDown = 0x0204;
  internal const uint WmMButtonDown = 0x0207;
  internal const uint WmXButtonDown = 0x020B;

  internal const int WhKeyboardLl = 13;
  internal const int WhMouseLl = 14;
  internal const int VkEscape = 0x1B;
  internal const int VkTab = 0x09;
  internal const int VkReturn = 0x0D;
  internal const int VkShift = 0x10;
  internal const int VkControl = 0x11;
  internal const int VkMenu = 0x12;
  internal const int VkEnd = 0x23;
  internal const int VkHome = 0x24;
  internal const int VkUp = 0x26;
  internal const int VkDown = 0x28;
  internal const int VkLeftWindows = 0x5B;
  internal const int VkRightWindows = 0x5C;
  internal const int VkLeftShift = 0xA0;
  internal const int VkRightShift = 0xA1;
  internal const int VkLeftControl = 0xA2;
  internal const int VkRightControl = 0xA3;
  internal const int VkLeftMenu = 0xA4;
  internal const int VkRightMenu = 0xA5;
  internal const uint LlkhfInjected = 0x10;
  internal const uint InputKeyboard = 1;
  internal const uint KeyeventfKeyup = 0x0002;
  internal const uint KeyeventfUnicode = 0x0004;
  internal const uint EmGetSel = 0x00B0;
  internal const uint EmReplaceSel = 0x00C2;
  internal const uint WmSetText = 0x000C;
  internal const uint SmtoBlock = 0x0001;
  internal const uint SmtoAbortIfHung = 0x0002;
  internal const int GwlStyle = -16;
  internal const long EsMultiline = 0x0004;
  internal const uint EventSystemForeground = 0x0003;
  internal const uint EventObjectFocus = 0x8005;
  internal const uint EventObjectValueChange = 0x800E;
  internal const uint WineventOutofcontext = 0x0000;

  internal const uint MonitorDefaultToNearest = 0x00000002;

  internal static readonly nint DpiAwarenessContextPerMonitorAwareV2 = new(-4);

  internal delegate nint HookProc(int code, nint wParam, nint lParam);
  internal delegate void WinEventProc(
      nint hook,
      uint eventType,
      nint window,
      int objectId,
      int childId,
      uint eventThread,
      uint eventTime);

  [StructLayout(LayoutKind.Sequential)]
  internal struct Point
  {
    internal int X;
    internal int Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct Message
  {
    internal nint HWnd;
    internal uint Value;
    internal nuint WParam;
    internal nint LParam;
    internal uint Time;
    internal Point Pt;
    internal uint Private;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct MouseHookData
  {
    internal Point Pt;
    internal uint MouseData;
    internal uint Flags;
    internal uint Time;
    internal nuint ExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct KeyboardHookData
  {
    internal uint VirtualKey;
    internal uint ScanCode;
    internal uint Flags;
    internal uint Time;
    internal nuint ExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct Input
  {
    internal uint Type;
    internal InputUnion Data;
  }

  [StructLayout(LayoutKind.Explicit)]
  internal struct InputUnion
  {
    [FieldOffset(0)]
    internal MouseInput Mouse;

    [FieldOffset(0)]
    internal KeyboardInput Keyboard;

    [FieldOffset(0)]
    internal HardwareInput Hardware;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct MouseInput
  {
    internal int X;
    internal int Y;
    internal uint MouseData;
    internal uint Flags;
    internal uint Time;
    internal nuint ExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct KeyboardInput
  {
    internal ushort VirtualKey;
    internal ushort ScanCode;
    internal uint Flags;
    internal uint Time;
    internal nuint ExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct HardwareInput
  {
    internal uint Message;
    internal ushort ParameterLow;
    internal ushort ParameterHigh;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct Rect
  {
    internal int Left;
    internal int Top;
    internal int Right;
    internal int Bottom;
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct GuiThreadInfo
  {
    internal uint Size;
    internal uint Flags;
    internal nint ActiveWindow;
    internal nint FocusWindow;
    internal nint CaptureWindow;
    internal nint MenuOwnerWindow;
    internal nint MoveSizeWindow;
    internal nint CaretWindow;
    internal Rect CaretRect;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  internal struct MonitorInfo
  {
    internal uint Size;
    internal Rect Monitor;
    internal Rect Work;
    internal uint Flags;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    internal string DeviceName;
  }

  [LibraryImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool SetProcessDpiAwarenessContext(nint value);

  [LibraryImport("kernel32.dll")]
  internal static partial uint GetCurrentThreadId();

  [LibraryImport("kernel32.dll", EntryPoint = "GetModuleHandleW", SetLastError = true, StringMarshalling = StringMarshalling.Utf16)]
  internal static partial nint GetModuleHandle(string? moduleName);

  [LibraryImport("user32.dll")]
  internal static partial nint GetForegroundWindow();

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool SetForegroundWindow(nint window);

  [LibraryImport("user32.dll")]
  internal static partial short GetAsyncKeyState(int virtualKey);

  [DllImport("user32.dll", SetLastError = true)]
  internal static extern uint SendInput(
      uint inputCount,
      [In] Input[] inputs,
      int inputSize);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool GetCursorPos(out Point point);

  [LibraryImport("user32.dll", EntryPoint = "SetWindowsHookExW", SetLastError = true)]
  internal static partial nint SetWindowsHookEx(int hookId, HookProc callback, nint module, uint threadId);

  [LibraryImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool UnhookWindowsHookEx(nint hook);

  [LibraryImport("user32.dll", SetLastError = true)]
  internal static partial nint SetWinEventHook(
      uint eventMinimum,
      uint eventMaximum,
      nint module,
      WinEventProc callback,
      uint processId,
      uint threadId,
      uint flags);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool UnhookWinEvent(nint hook);

  [LibraryImport("user32.dll")]
  internal static partial nint CallNextHookEx(nint hook, int code, nint wParam, nint lParam);

  [LibraryImport("user32.dll", EntryPoint = "PostThreadMessageW", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool PostThreadMessage(uint threadId, uint message, nuint wParam, nint lParam);

  [LibraryImport("user32.dll", EntryPoint = "GetMessageW")]
  internal static partial int GetMessage(out Message message, nint window, uint minimum, uint maximum);

  [LibraryImport("user32.dll", EntryPoint = "PeekMessageW")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool PeekMessage(out Message message, nint window, uint minimum, uint maximum, uint remove);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool TranslateMessage(in Message message);

  [LibraryImport("user32.dll", EntryPoint = "DispatchMessageW")]
  internal static partial nint DispatchMessage(in Message message);

  [LibraryImport("user32.dll", EntryPoint = "GetWindowTextLengthW")]
  internal static partial int GetWindowTextLength(nint window);

  [DllImport("user32.dll", EntryPoint = "GetWindowTextW", CharSet = CharSet.Unicode)]
  internal static extern int GetWindowText(nint window, StringBuilder text, int count);

  [DllImport("user32.dll", EntryPoint = "GetClassNameW", CharSet = CharSet.Unicode)]
  internal static extern int GetClassName(nint window, StringBuilder className, int count);

  [LibraryImport("user32.dll")]
  internal static partial uint GetWindowThreadProcessId(nint window, out uint processId);

  [LibraryImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool GetGUIThreadInfo(uint threadId, ref GuiThreadInfo info);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool ClientToScreen(nint window, ref Point point);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool GetClientRect(nint window, out Rect rect);

  [DllImport("user32.dll", EntryPoint = "SendMessageW")]
  internal static extern nint SendMessage(
      nint window,
      uint message,
      out uint start,
      out uint end);

  [DllImport(
      "user32.dll",
      EntryPoint = "SendMessageTimeoutW",
      CharSet = CharSet.Unicode,
      SetLastError = true)]
  internal static extern nint SendMessageTimeout(
      nint window,
      uint message,
      nuint wParam,
      string lParam,
      uint flags,
      uint timeout,
      out nuint result);

  [LibraryImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
  internal static partial nint GetWindowLongPtr(nint window, int index);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool IsChild(nint parent, nint window);

  [LibraryImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static partial bool GetWindowRect(nint window, out Rect rect);

  [LibraryImport("user32.dll")]
  internal static partial nint MonitorFromPoint(Point point, uint flags);

  [LibraryImport("user32.dll")]
  internal static partial nint MonitorFromWindow(nint window, uint flags);

  [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW", CharSet = CharSet.Unicode)]
  [return: MarshalAs(UnmanagedType.Bool)]
  internal static extern bool GetMonitorInfo(nint monitor, ref MonitorInfo info);

  [LibraryImport("user32.dll")]
  internal static partial uint GetDpiForWindow(nint window);
}
