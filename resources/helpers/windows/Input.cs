using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class Input {
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int Dx, Dy; public uint Data, Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort Vk, Scan; public uint Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT Mouse; [FieldOffset(0)] public KEYBDINPUT Key; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint Type; public UNION U; }

  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();

  const uint MOUSE = 0, KEYBOARD = 1;
  const uint LEFT_DOWN = 0x2, LEFT_UP = 0x4, RIGHT_DOWN = 0x8, RIGHT_UP = 0x10, WHEEL = 0x800;
  const uint KEY_EXTENDED = 0x1, KEY_UP = 0x2, KEY_UNICODE = 0x4;

  public static int[] Cursor() { POINT p; GetCursorPos(out p); return new int[] { p.X, p.Y }; }

  public static void Move(int x, int y, int ms) {
    POINT from; GetCursorPos(out from);
    int steps = Math.Max(1, ms / 10);
    for (int i = 1; i <= steps; i++) {
      double t = (double)i / steps, ease = t < 0.5 ? 2 * t * t : 1 - Math.Pow(-2 * t + 2, 2) / 2;
      SetCursorPos(from.X + (int)((x - from.X) * ease), from.Y + (int)((y - from.Y) * ease));
      Thread.Sleep(10);
    }
  }

  public static void Click(string button, int count) {
    bool right = button == "right";
    for (int i = 0; i < count; i++) {
      Send(MouseInput(right ? RIGHT_DOWN : LEFT_DOWN, 0), MouseInput(right ? RIGHT_UP : LEFT_UP, 0));
      Thread.Sleep(60);
    }
  }

  public static void Scroll(int notches) { Send(MouseInput(WHEEL, notches * 120)); }

  public static void Type(string text, int msPerKey) {
    foreach (char c in text) {
      if (c == '\r') continue;
      if (c == '\n') { Tap(0x0D); Thread.Sleep(msPerKey); continue; }
      Send(KeyInput(0, c, KEY_UNICODE), KeyInput(0, c, KEY_UNICODE | KEY_UP));
      Thread.Sleep(msPerKey);
    }
  }

  public static void Keys(string combo) {
    string[] names = combo.ToLowerInvariant().Replace(" ", "").Split('+');
    var codes = new ushort[names.Length];
    for (int i = 0; i < names.Length; i++) codes[i] = VirtualKey(names[i]);
    foreach (ushort vk in codes) Send(KeyInput(vk, 0, Extended(vk)));
    for (int i = codes.Length - 1; i >= 0; i--) Send(KeyInput(codes[i], 0, Extended(codes[i]) | KEY_UP));
  }

  static void Tap(ushort vk) { Send(KeyInput(vk, 0, 0), KeyInput(vk, 0, KEY_UP)); }

  public static ushort VirtualKey(string name) {
    switch (name) {
      case "ctrl": case "control": return 0x11;
      case "shift": return 0x10;
      case "alt": return 0x12;
      case "win": case "windows": case "meta": return 0x5B;
      case "enter": case "return": return 0x0D;
      case "tab": return 0x09;
      case "esc": case "escape": return 0x1B;
      case "space": return 0x20;
      case "backspace": return 0x08;
      case "delete": case "del": return 0x2E;
      case "insert": return 0x2D;
      case "up": return 0x26;
      case "down": return 0x28;
      case "left": return 0x25;
      case "right": return 0x27;
      case "home": return 0x24;
      case "end": return 0x23;
      case "pageup": return 0x21;
      case "pagedown": return 0x22;
      case "printscreen": return 0x2C;
      case "volumeup": return 0xAF;
      case "volumedown": return 0xAE;
      case "mute": return 0xAD;
      case "playpause": return 0xB3;
      case "nexttrack": return 0xB0;
      case "prevtrack": return 0xB1;
    }
    if (name.Length > 1 && name[0] == 'f') {
      int n;
      if (int.TryParse(name.Substring(1), out n) && n >= 1 && n <= 24) return (ushort)(0x6F + n);
    }
    if (name.Length == 1 && char.IsLetterOrDigit(name[0])) return (ushort)char.ToUpperInvariant(name[0]);
    throw new ArgumentException("Unknown key: " + name);
  }

  static uint Extended(ushort vk) {
    return (vk >= 0x21 && vk <= 0x2E) || vk == 0x5B ? KEY_EXTENDED : 0;
  }

  static INPUT MouseInput(uint flags, int data) {
    var input = new INPUT { Type = MOUSE };
    input.U.Mouse = new MOUSEINPUT { Flags = flags, Data = unchecked((uint)data) };
    return input;
  }

  static INPUT KeyInput(ushort vk, int scan, uint flags) {
    var input = new INPUT { Type = KEYBOARD };
    input.U.Key = new KEYBDINPUT { Vk = vk, Scan = (ushort)scan, Flags = flags };
    return input;
  }

  static void Send(params INPUT[] inputs) { SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))); }
}
