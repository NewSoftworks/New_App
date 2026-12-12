using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

public static class Sound {
  const string ENUMERATOR = "A95664D2-9614-4F35-A746-DE8DB63617E6", DEVICE = "D666063F-1587-4E43-81F1-B948E807363F",
               VOLUME = "5CDF2C82-841E-4546-9722-0CF74078229A", CLIENT = "1CB9AD4C-DBFA-4C32-B178-C2F568A703B2",
               CAPTURE = "C8ADBD64-E71E-48A0-A4DE-185C395CD317";

  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator { }

  [ComImport, Guid(ENUMERATOR), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnumerator {
    int Skip1();
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
  }

  [ComImport, Guid(DEVICE), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice {
    void Activate(ref Guid id, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object made);
  }

  [ComImport, Guid(VOLUME), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IVolume {
    int Skip1(); int Skip2(); int Skip3(); int Skip4();
    void SetMasterVolumeLevelScalar(float level, ref Guid context);
    int Skip5();
    void GetMasterVolumeLevelScalar(out float level);
  }

  [ComImport, Guid(CLIENT), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IClient {
    void Initialize(int mode, uint flags, long duration, long period, IntPtr format, IntPtr session);
    int Skip1(); int Skip2(); int Skip3(); int Skip4();
    void GetMixFormat(out IntPtr format);
    int Skip5();
    void Start();
    void Stop();
    int Skip6(); int Skip7();
    void GetService(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object service);
  }

  [ComImport, Guid(CAPTURE), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ICapture {
    void GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr position, IntPtr counter);
    void ReleaseBuffer(uint frames);
    void GetNextPacketSize(out uint frames);
  }

  const int RATE = 16000, CHUNK = 1360, CHUNK_MS = 85, ANY_CONTEXT = 23;
  const uint LOOPBACK = 0x20000, SILENT = 2;
  const long BUFFER = 2000000;
  static volatile int recording;

  static T Open<T>() {
    IDevice device;
    if (((IEnumerator)(object)new Enumerator()).GetDefaultAudioEndpoint(0, 1, out device) != 0) throw new Exception("No speakers found");
    object made;
    var id = typeof(T).GUID;
    device.Activate(ref id, ANY_CONTEXT, IntPtr.Zero, out made);
    return (T)made;
  }

  public static int Volume {
    get {
      float level;
      Open<IVolume>().GetMasterVolumeLevelScalar(out level);
      return (int)Math.Round(level * 100);
    }
    set {
      var context = Guid.Empty;
      Open<IVolume>().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, value)) / 100f, ref context);
    }
  }

  public static void Stop() { recording++; }

  public static void Record() {
    int mine = ++recording;
    Exception problem = null;
    var started = new ManualResetEvent(false);
    new Thread(() => {
      try { Capture(() => recording == mine, started); }
      catch (Exception error) { problem = error; started.Set(); }
    }) { IsBackground = true }.Start();
    started.WaitOne();
    if (problem != null) throw problem;
  }

  static void SendChunk(byte[] bytes) { Output.Line("system " + Convert.ToBase64String(bytes)); }

  static void Capture(Func<bool> wanted, ManualResetEvent started) {
    var client = Open<IClient>();
    IntPtr format;
    client.GetMixFormat(out format);
    int channels = Marshal.ReadInt16(format, 2), rate = Marshal.ReadInt32(format, 4), bits = Marshal.ReadInt16(format, 14);
    client.Initialize(0, LOOPBACK, BUFFER, 0, format, IntPtr.Zero);
    object service;
    var id = typeof(ICapture).GUID;
    client.GetService(ref id, out service);
    var capture = (ICapture)service;
    client.Start();
    started.Set();

    double step = (double)rate / RATE, position = 0, sum = 0;
    int count = 0;
    var chunk = new List<short>(CHUNK);
    var quiet = Stopwatch.StartNew();
    while (wanted()) {
      uint frames, flags;
      capture.GetNextPacketSize(out frames);
      if (frames == 0) {
        if (quiet.ElapsedMilliseconds > CHUNK_MS) { SendChunk(new byte[CHUNK * 2]); quiet.Restart(); }
        Thread.Sleep(10);
        continue;
      }
      IntPtr data;
      capture.GetBuffer(out data, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
      var bytes = new byte[frames * channels * bits / 8];
      if ((flags & SILENT) == 0) Marshal.Copy(data, bytes, 0, bytes.Length);
      capture.ReleaseBuffer(frames);
      quiet.Restart();
      for (int frame = 0; frame < frames; frame++) {
        for (int channel = 0; channel < channels; channel++) {
          int at = frame * channels + channel;
          sum += bits == 32 ? BitConverter.ToSingle(bytes, at * 4) : BitConverter.ToInt16(bytes, at * 2) / 32768.0;
        }
        count += channels;
        if (++position < step) continue;
        position -= step;
        chunk.Add((short)(Math.Max(-1, Math.Min(1, sum / count)) * 32767));
        sum = count = 0;
        if (chunk.Count < CHUNK) continue;
        SendChunk(chunk.SelectMany(BitConverter.GetBytes).ToArray());
        chunk.Clear();
      }
    }
    client.Stop();
  }
}
