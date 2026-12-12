using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Forms;

public static class Hotkeys {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd, int id);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);

  const int WM_HOTKEY = 0x312;
  const uint NO_REPEAT = 0x4000;
  static readonly int[] ModifierKeys = { 0x10, 0x11, 0x12, 0x5B, 0x5C };
  static readonly Dictionary<string, uint> Modifiers = new Dictionary<string, uint> {
    { "alt", 1 }, { "ctrl", 2 }, { "shift", 4 }, { "win", 8 },
  };
  static MessageLoop loop;

  public static string[] Set(string[] names, string[] combos) {
    if (loop != null) loop.Stop();
    var refused = new List<string>();
    loop = new MessageLoop(
      () => { for (int i = 0; i < names.Length; i++) if (!Register(i + 1, combos[i])) refused.Add(names[i]); },
      message => { if (message.Msg == WM_HOTKEY) Announce(names[message.WParam.ToInt32() - 1]); },
      () => { for (int i = 0; i < names.Length; i++) UnregisterHotKey(IntPtr.Zero, i + 1); });
    return refused.ToArray();
  }

  static bool Register(int id, string combo) {
    uint modifiers = NO_REPEAT, key = 0;
    foreach (string part in combo.Split('+')) {
      if (Modifiers.ContainsKey(part)) modifiers |= Modifiers[part];
      else key = Input.VirtualKey(part);
    }
    return RegisterHotKey(IntPtr.Zero, id, modifiers, key);
  }

  static void Announce(string name) {
    ThreadPool.QueueUserWorkItem(_ => {
      var until = DateTime.Now.AddSeconds(2);
      while (DateTime.Now < until && ModifierKeys.Any(key => GetAsyncKeyState(key) < 0)) Thread.Sleep(15);
      Output.Event("hotkey", name);
    });
  }
}

public static class Watcher {
  delegate IntPtr HookProc(int code, IntPtr message, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEY { public uint Vk, Scan, Flags, Time; public IntPtr Extra; }

  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int kind, HookProc proc, IntPtr module, uint thread);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern short GetKeyState(int key);
  [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint thread);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern int ToUnicodeEx(uint key, uint scan, byte[] state, StringBuilder text, int size, uint flags, IntPtr layout);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

  const int KEYBOARD_HOOK = 13, MOUSE_HOOK = 14, KEY_DOWN = 0x100, SYSTEM_KEY_DOWN = 0x104, LEFT_DOWN = 0x201, RIGHT_DOWN = 0x204;
  const int SHIFT = 0x10, CTRL = 0x11, ALT = 0x12, CAPS = 0x14, LEFT_WIN = 0x5B, RIGHT_WIN = 0x5C, ALT_GR = 0xA5;
  const uint INJECTED_KEY = 0x10, INJECTED_MOUSE = 0x1, KEEP_STATE = 0x4;

  static HookProc onKey, onMouse;
  static IntPtr keyHook, mouseHook;
  static MessageLoop loop;
  static BlockingCollection<Action> work;
  static bool inPassword;

  public static void Start() {
    Stop();
    var queue = work = new BlockingCollection<Action>();
    new Thread(() => {
      foreach (var job in queue.GetConsumingEnumerable()) try { job(); } catch (Exception) { }
    }) { IsBackground = true }.Start();
    onKey = KeyPressed;
    onMouse = MousePressed;
    loop = new MessageLoop(() => {
      keyHook = SetWindowsHookEx(KEYBOARD_HOOK, onKey, GetModuleHandle(null), 0);
      mouseHook = SetWindowsHookEx(MOUSE_HOOK, onMouse, GetModuleHandle(null), 0);
    }, _ => { }, () => { UnhookWindowsHookEx(keyHook); UnhookWindowsHookEx(mouseHook); });
    work.Add(CheckPassword);
  }

  public static void Stop() {
    if (loop == null) return;
    loop.Stop();
    loop = null;
    work.CompleteAdding();
  }

  static void CheckPassword() {
    try { inPassword = AutomationElement.FocusedElement.Current.IsPassword; } catch (Exception) { inPassword = true; }
  }

  static string FrontApp() {
    uint pid;
    GetWindowThreadProcessId(Input.GetForegroundWindow(), out pid);
    try {
      var file = Process.GetProcessById((int)pid).MainModule.FileVersionInfo;
      return string.IsNullOrEmpty(file.FileDescription) ? Path.GetFileNameWithoutExtension(file.FileName) : file.FileDescription;
    } catch (Exception) { return ""; }
  }

  static IntPtr MousePressed(int code, IntPtr message, IntPtr data) {
    int kind = message.ToInt32();
    var info = (MOUSE)Marshal.PtrToStructure(data, typeof(MOUSE));
    if (code >= 0 && (kind == LEFT_DOWN || kind == RIGHT_DOWN) && (info.Flags & INJECTED_MOUSE) == 0)
      work.Add(() => ReportClick(info.X, info.Y, kind == RIGHT_DOWN));
    return CallNextHookEx(IntPtr.Zero, code, message, data);
  }

  static void ReportClick(int x, int y, bool right) {
    string name = "", type = "";
    try {
      var element = AutomationElement.FromPoint(new System.Windows.Point(x, y));
      for (int i = 0; i < 4 && element != null && element.Current.Name == ""; i++) element = TreeWalker.ControlViewWalker.GetParent(element);
      if (element != null) { name = element.Current.Name; type = element.Current.ControlType.ProgrammaticName.Substring(12); }
    } catch (Exception) { }
    inPassword = true;
    Thread.Sleep(120);
    Output.Event("action", new { kind = right ? "right_click" : "click", name = name, type = type, app = FrontApp() });
    CheckPassword();
  }

  static bool Held(int key) { return GetAsyncKeyState(key) < 0; }

  static IntPtr KeyPressed(int code, IntPtr message, IntPtr data) {
    int kind = message.ToInt32();
    var info = (KEY)Marshal.PtrToStructure(data, typeof(KEY));
    if (code >= 0 && (kind == KEY_DOWN || kind == SYSTEM_KEY_DOWN) && (info.Flags & INJECTED_KEY) == 0) {
      bool ctrl = Held(CTRL), alt = Held(ALT), shift = Held(SHIFT), win = Held(LEFT_WIN) || Held(RIGHT_WIN), altGr = Held(ALT_GR);
      bool shortcut = win || ((ctrl || alt) && !altGr);
      string typed = shortcut ? "" : Typed(info, shift, altGr);
      var held = new List<string>();
      if (shortcut && ctrl) held.Add("ctrl");
      if (shortcut && alt) held.Add("alt");
      if (win) held.Add("win");
      if (shift && typed == "") held.Add("shift");
      work.Add(() => ReportKey(typed, ((Keys)info.Vk).ToString().ToLowerInvariant(), held.ToArray()));
    }
    return CallNextHookEx(IntPtr.Zero, code, message, data);
  }

  static string Typed(KEY key, bool shift, bool altGr) {
    var state = new byte[256];
    if (shift) state[SHIFT] = 0x80;
    if (altGr) state[CTRL] = state[ALT] = 0x80;
    if ((GetKeyState(CAPS) & 1) == 1) state[CAPS] = 1;
    uint pid, thread = GetWindowThreadProcessId(Input.GetForegroundWindow(), out pid);
    var text = new StringBuilder(8);
    int length = ToUnicodeEx(key.Vk, key.Scan, state, text, 8, KEEP_STATE, GetKeyboardLayout(thread));
    return length > 0 && text[0] >= ' ' ? text.ToString(0, length) : "";
  }

  static void ReportKey(string typed, string key, string[] held) {
    if (typed != "") CheckPassword();
    if (typed != "" && inPassword) Output.Event("action", new { kind = "secret", app = FrontApp() });
    else if (typed != "") Output.Event("action", new { kind = "type", text = typed, app = FrontApp() });
    else Output.Event("action", new { kind = "keys", text = key, held = held, app = FrontApp() });
  }
}
