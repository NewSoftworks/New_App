using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

public static class AppWindow {
  const int GWL_EXSTYLE = -20;
  const long WS_EX_TRANSPARENT = 0x20, WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000,
             WS_EX_LAYERED = 0x80000, WS_EX_NOACTIVATE = 0x08000000;
  const uint SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, SWP_SHOWWINDOW = 0x40;
  const int BOTTOM_GAP = 28, SW_HIDE = 0, DWMWA_WINDOW_CORNER_PREFERENCE = 33, CORNERS_SQUARE = 1, CORNERS_ROUND = 2,
            DWMWA_BORDER_COLOR = 34, NO_BORDER = unchecked((int)0xFFFFFFFE);
  static readonly IntPtr TOPMOST = new IntPtr(-1), NOTOPMOST = new IntPtr(-2);

  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
  delegate bool MonitorProc(IntPtr monitor, IntPtr hdc, IntPtr rect, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int Size; public RECT Monitor, Work; public uint Flags; }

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
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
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

  public static void Settings(IntPtr hwnd, int widthDip, int heightDip, bool atBottom) {
    SetExStyle(hwnd, WS_EX_APPWINDOW, WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE);
    SetCorners(hwnd, CORNERS_ROUND);
    RECT work = Monitor(hwnd).Work;
    int w = Math.Min(Scale(hwnd, widthDip), work.Right - work.Left);
    int h = Math.Min(Scale(hwnd, heightDip), work.Bottom - work.Top);
    int top = atBottom ? work.Bottom - h - Scale(hwnd, BOTTOM_GAP) : work.Top + (work.Bottom - work.Top - h) / 2;
    SetWindowPos(hwnd, atBottom ? TOPMOST : NOTOPMOST, work.Left + (work.Right - work.Left - w) / 2, top, w, h,
                 SWP_FRAMECHANGED | SWP_SHOWWINDOW);
  }

  public static bool IsFullScreen(IntPtr hwnd) {
    var name = new StringBuilder(64);
    GetClassName(hwnd, name, 64);
    if (hwnd == IntPtr.Zero || name.ToString() == "Progman" || name.ToString() == "WorkerW") return false;
    RECT window, screen = Monitor(hwnd).Monitor;
    GetWindowRect(hwnd, out window);
    return window.Left <= screen.Left && window.Top <= screen.Top && window.Right >= screen.Right && window.Bottom >= screen.Bottom;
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

  public static MONITORINFO Monitor(IntPtr hwnd) {
    var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
    GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref info);
    return info;
  }

  static int Scale(IntPtr hwnd, int dip) { return (int)(dip * GetDpiForWindow(hwnd) / 96.0); }
}

public static class Screenshot {
  const long QUALITY = 75;

  public static object Take(IntPtr hwnd, int maxWidth) {
    var area = AppWindow.Monitor(hwnd).Monitor;
    int width = area.Right - area.Left, height = area.Bottom - area.Top;
    double scale = Math.Min(1, (double)maxWidth / width);
    using (var full = new Bitmap(width, height))
    using (var small = new Bitmap((int)(width * scale), (int)(height * scale)))
    using (var memory = new MemoryStream())
    using (var options = new EncoderParameters(1)) {
      using (var draw = Graphics.FromImage(full)) draw.CopyFromScreen(area.Left, area.Top, 0, 0, full.Size);
      using (var draw = Graphics.FromImage(small)) {
        draw.InterpolationMode = InterpolationMode.HighQualityBicubic;
        draw.DrawImage(full, 0, 0, small.Width, small.Height);
      }
      options.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, QUALITY);
      small.Save(memory, ImageCodecInfo.GetImageEncoders().First(codec => codec.MimeType == "image/jpeg"), options);
      return new { image = Convert.ToBase64String(memory.ToArray()), x = area.Left, y = area.Top, width = width, height = height };
    }
  }
}
