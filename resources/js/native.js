const HELPER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class AppWindow {
  const int GWL_EXSTYLE = -20;
  const long WS_EX_TRANSPARENT = 0x20, WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000,
             WS_EX_LAYERED = 0x80000, WS_EX_NOACTIVATE = 0x08000000;
  const uint SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, SWP_SHOWWINDOW = 0x40;
  const int SW_HIDE = 0, DWMWA_WINDOW_CORNER_PREFERENCE = 33, CORNERS_SQUARE = 1, CORNERS_ROUND = 2,
            DWMWA_BORDER_COLOR = 34, NO_BORDER = unchecked((int)0xFFFFFFFE);
  static readonly IntPtr TOPMOST = new IntPtr(-1), NOTOPMOST = new IntPtr(-2);

  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
  delegate bool MonitorProc(IntPtr monitor, IntPtr hdc, IntPtr rect, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT Monitor, Work; public uint Flags; }

  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);
  [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int command);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

  static AppWindow() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }

  public static IntPtr Find(uint pid, string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hwnd, _) => {
      uint owner;
      GetWindowThreadProcessId(hwnd, out owner);
      var text = new StringBuilder(256);
      GetWindowText(hwnd, text, 256);
      if (owner == pid && text.ToString() == title) { found = hwnd; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  static List<MONITORINFO> Monitors() {
    var all = new List<MONITORINFO>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (monitor, hdc, rect, _) => {
      var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
      GetMonitorInfo(monitor, ref info);
      all.Add(info);
      return true;
    }, IntPtr.Zero);
    all.Sort((a, b) => a.Flags != b.Flags ? (a.Flags == 1 ? -1 : 1) : a.Monitor.Left.CompareTo(b.Monitor.Left));
    return all;
  }

  public static int[] Overlay(IntPtr hwnd, int screen) {
    SetExStyle(hwnd, WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, WS_EX_APPWINDOW);
    SetCorners(hwnd, CORNERS_SQUARE);
    var all = Monitors();
    if (screen < 0 || screen >= all.Count) screen = 0;
    RECT m = all[screen].Monitor, w = all[screen].Work;
    for (int i = 0; i < 2; i++)
      SetWindowPos(hwnd, TOPMOST, m.Left, m.Top, m.Right - m.Left, m.Bottom - m.Top,
                   SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    return new int[] { m.Left, m.Top, m.Right, m.Bottom, w.Left, w.Top, w.Right, w.Bottom,
                       (int)GetDpiForWindow(hwnd), screen, all.Count };
  }

  public static void Settings(IntPtr hwnd, int widthDip, int heightDip) {
    SetExStyle(hwnd, WS_EX_APPWINDOW, WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE);
    SetCorners(hwnd, CORNERS_ROUND);
    RECT work = Monitor(hwnd).Work;
    int w = Math.Min(Scale(hwnd, widthDip), work.Right - work.Left);
    int h = Math.Min(Scale(hwnd, heightDip), work.Bottom - work.Top);
    SetWindowPos(hwnd, NOTOPMOST, work.Left + (work.Right - work.Left - w) / 2, work.Top + (work.Bottom - work.Top - h) / 2,
                 w, h, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
  }

  static void SetExStyle(IntPtr hwnd, long add, long remove) {
    long current = GetWindowLongPtr(hwnd, GWL_EXSTYLE).ToInt64(), style = (current | add) & ~remove;
    if (style == current) return;
    ShowWindow(hwnd, SW_HIDE);
    SetWindowLongPtr(hwnd, GWL_EXSTYLE, new IntPtr(style));
  }

  static void SetCorners(IntPtr hwnd, int preference) {
    DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref preference, sizeof(int));
    int border = NO_BORDER;
    DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref border, sizeof(int));
  }

  static MONITORINFO Monitor(IntPtr hwnd) {
    var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
    GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref info);
    return info;
  }

  static int Scale(IntPtr hwnd, int dip) { return (int)(dip * GetDpiForWindow(hwnd) / 96.0); }
}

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

  static ushort VirtualKey(string name) {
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
'@

$hwnd = [IntPtr]::Zero
while ($hwnd -eq [IntPtr]::Zero) { $hwnd = [AppWindow]::Find($AppPid, $Title); if ($hwnd -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 100 } }

function Send($text) { [Console]::Out.WriteLine($text); [Console]::Out.Flush() }
function To-Base64($value) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($value | ConvertTo-Json -Compress -Depth 4))) }
function From-Base64($text) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($text)) | ConvertFrom-Json }

$UIA = [Windows.Automation.AutomationElement]
$clickable = 'Button','Edit','Hyperlink','MenuItem','ListItem','TabItem','CheckBox','RadioButton','ComboBox','TreeItem','SplitButton','Document'
function New-ElementFilter($types) {
  $byType = foreach ($type in $types) {
    New-Object Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, [Windows.Automation.ControlType]::$type)
  }
  $visible = New-Object Windows.Automation.PropertyCondition($UIA::IsOffscreenProperty, $false)
  New-Object Windows.Automation.AndCondition($visible, (New-Object Windows.Automation.OrCondition([Windows.Automation.Condition[]]$byType)))
}
$clickableFilter = New-ElementFilter $clickable
$textFilter = New-ElementFilter ($clickable + 'Text')
$cache = New-Object Windows.Automation.CacheRequest
$cache.AutomationElementMode = [Windows.Automation.AutomationElementMode]::None
foreach ($property in $UIA::NameProperty, $UIA::ControlTypeProperty, $UIA::BoundingRectangleProperty) { $cache.Add($property) }

function Get-ScreenElements($withText) {
  $front = $UIA::FromHandle([Input]::GetForegroundWindow())
  $window = $front.Current
  $filter = if ($withText) { $textFilter } else { $clickableFilter }
  $using = $cache.Activate()
  try { $all = $front.FindAll([Windows.Automation.TreeScope]::Descendants, $filter) } finally { $using.Dispose() }

  $found = New-Object Collections.ArrayList
  foreach ($el in $all) {
    $info = $el.Cached
    $type = $info.ControlType.ProgrammaticName.Substring(12)
    if (-not $info.Name -and $type -ne 'Edit') { continue }
    $box = $info.BoundingRectangle
    if ($box.IsEmpty -or $box.Width -lt 2 -or $box.Height -lt 2) { continue }
    $x = [int]($box.X + $box.Width / 2); $y = [int]($box.Y + $box.Height / 2)
    if (-not $window.BoundingRectangle.Contains($x, $y)) { continue }
    [void]$found.Add([ordered]@{ name = $info.Name; type = $type; x = $x; y = $y })
    if ($found.Count -ge 400) { break }
  }
  [ordered]@{ window = $window.Name; elements = $found.ToArray() }
}

function Invoke-Request($command, $options) {
  switch ($command) {
    'overlay'  { $r = [AppWindow]::Overlay($hwnd, $options.screen)
                 return [ordered]@{ monitor = $r[0..3]; work = $r[4..7]; dpi = $r[8]; number = $r[9]; count = $r[10] } }
    'settings' { [AppWindow]::Settings($hwnd, $SettingsWidth, $SettingsHeight); return $true }
    'cursor'   { $p = [Input]::Cursor(); return [ordered]@{ x = $p[0]; y = $p[1] } }
    'move'     { [Input]::Move($options.x, $options.y, $options.ms); return $true }
    'click'    { [Input]::Click($options.button, $options.count); return $true }
    'scroll'   { [Input]::Scroll($options.notches); return $true }
    'type'     { [Input]::Type($options.text, $options.msPerKey); return $true }
    'keys'     { [Input]::Keys($options.keys); return $true }
    'elements' { return Get-ScreenElements $options.withText }
    default    { throw "Unknown command: $command" }
  }
}

$app = Get-Process -Id $AppPid
function Close-NewerCopies {
  $copies = Get-Process -Name $app.ProcessName -ErrorAction SilentlyContinue |
    Where-Object { $_.Id -ne $AppPid -and $_.Path -eq $app.Path -and $_.StartTime -gt $app.StartTime }
  if ($copies) { $copies | Stop-Process -Force; Send 'reopen' }
}

$stdin = New-Object IO.StreamReader([Console]::OpenStandardInput())
$read = $stdin.ReadLineAsync()
$nextCheck = Get-Date
while ($true) {
  if ($read.Wait(1000)) {
    $line = $read.Result
    if ($line -eq $null) { break }
    $id, $command, $payload = $line -split ' ', 3
    try { Send "ok $id $(To-Base64 (Invoke-Request $command (From-Base64 $payload)))" }
    catch { Send "err $id $(To-Base64 $_.Exception.Message)" }
    $read = $stdin.ReadLineAsync()
  }
  if ((Get-Date) -ge $nextCheck) { Close-NewerCopies; $nextCheck = (Get-Date).AddSeconds(3) }
}
`;

const SETTINGS_SIZE = { width: 560, height: 760 };

let helper = null;
const pending = new Map();
let nextId = 1;
let reopenHandler = () => {};

export function onReopen(handler) {
  reopenHandler = handler;
}

function startHelper() {
  helper ??= (async () => {
    const path = `${await Neutralino.os.getPath('temp')}\\hey-new-window.ps1`;
    await Neutralino.filesystem.writeFile(path, HELPER);

    const vars = {
      AppPid: NL_PID,
      Title: `'${await Neutralino.window.getTitle()}'`,
      SettingsWidth: SETTINGS_SIZE.width,
      SettingsHeight: SETTINGS_SIZE.height,
    };
    const setVars = Object.entries(vars).map(([name, value]) => `$${name}=${value}; `).join('');
    const process = await Neutralino.os.spawnProcess(
      `powershell -NoProfile -NonInteractive -Command "${setVars}iex ([IO.File]::ReadAllText('${path}'))"`,
    );

    let partial = '';
    Neutralino.events.on('spawnedProcess', ({ detail }) => {
      if (detail.id !== process.id) return;
      if (detail.action === 'stdErr') console.error('[helper]', detail.data);
      if (detail.action !== 'stdOut') return;

      const lines = (partial + detail.data).split(/\r?\n/);
      partial = lines.pop();
      for (const line of lines) handleLine(line);
    });
    return process.id;
  })();
  return helper;
}

function handleLine(line) {
  if (line === 'reopen') return reopenHandler();
  const [status, id, payload] = line.split(' ');
  const request = pending.get(Number(id));
  if (!request) return;
  pending.delete(Number(id));
  const value = fromBase64(payload ?? '');
  if (status === 'ok') request.resolve(value);
  else request.reject(new Error(value));
}

const ANSWER_TIMEOUT_MS = 20000;

async function call(command, args = {}, extraMs = 0) {
  const processId = await startHelper();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    if (id > 1) setTimeout(() => {
      if (pending.delete(id)) reject(new Error('The app in front is not responding.'));
    }, ANSWER_TIMEOUT_MS + extraMs);
    Neutralino.os.updateSpawnedProcess(processId, 'stdIn', `${id} ${command} ${toBase64(args)}\n`);
  });
}

let screen = null;

export async function setWindowMode(mode, onScreen = 0) {
  const result = await call(mode, { screen: onScreen });
  if (mode === 'overlay') screen = result;
}

export const getScreen = () => screen;

export const cursorPosition = () => call('cursor');
export const moveMouse = (x, y, ms = 350) => call('move', { x, y, ms });
export const click = (button = 'left', count = 1) => call('click', { button, count });
export const scroll = (notches) => call('scroll', { notches });
export const typeText = (text, msPerKey = 12) => call('type', { text, msPerKey }, text.length * (msPerKey + 16));
export const pressKeys = (keys) => call('keys', { keys });
export const screenElements = (withText = false) => call('elements', { withText });

function toBase64(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text) {
  const json = new TextDecoder().decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
  return json ? JSON.parse(json) : null;
}
