using System;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public static class Output {
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

  public static void Line(string text) { Console.Out.WriteLine(text); Console.Out.Flush(); }

  public static void Event(string name, object value) { Line(name + " " + Encode(value)); }

  static string Encode(object value) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(Json.Serialize(value))); }

  public static void Later(string id, Func<object> work) {
    ThreadPool.QueueUserWorkItem(_ => {
      try { Line("ok " + id + " " + Encode(work())); }
      catch (Exception problem) { Line("err " + id + " " + Encode(problem.Message)); }
    });
  }
}

public sealed class MessageLoop {
  [System.Runtime.InteropServices.DllImport("user32.dll")]
  static extern bool PostThreadMessage(uint thread, uint message, IntPtr w, IntPtr l);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")]
  static extern uint GetCurrentThreadId();
  const uint WM_QUIT = 0x12;

  readonly Thread thread;
  uint id;

  public MessageLoop(Action setUp, Action<Message> onMessage, Action cleanUp) {
    var ready = new ManualResetEvent(false);
    thread = new Thread(() => {
      id = GetCurrentThreadId();
      Application.AddMessageFilter(new Filter(onMessage));
      setUp();
      ready.Set();
      Application.Run();
      cleanUp();
    });
    thread.SetApartmentState(ApartmentState.STA);
    thread.IsBackground = true;
    thread.Start();
    ready.WaitOne();
  }

  public void Stop() {
    PostThreadMessage(id, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
    thread.Join(1000);
  }

  sealed class Filter : IMessageFilter {
    readonly Action<Message> onMessage;
    public Filter(Action<Message> onMessage) { this.onMessage = onMessage; }
    public bool PreFilterMessage(ref Message message) { onMessage(message); return false; }
  }
}
