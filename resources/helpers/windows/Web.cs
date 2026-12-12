using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;

public static class Jobs {
  public static void Send(string id, string method, string url, Dictionary<string, object> headers, string body) {
    Output.Later(id, () => Web.Send(method, url, headers, body));
  }

  public static void Picture(string id, IntPtr hwnd, int maxWidth) { Output.Later(id, () => Screenshot.Take(hwnd, maxWidth)); }
}

public static class Web {
  sealed class Pending {
    public readonly ManualResetEvent Ready = new ManualResetEvent(false);
    public int Status = 504;
    public string Type = "text/plain";
    public byte[] Body = new byte[0];
  }

  const int MAX_HEAD = 16000, MAX_BODY = 100000, WAIT_MS = 30000, PATIENCE_MS = 5000, REQUEST_MS = 15000;
  static readonly ConcurrentDictionary<int, Pending> Waiting = new ConcurrentDictionary<int, Pending>();
  static TcpListener server;
  static int lastId;

  public static object Send(string method, string url, Dictionary<string, object> headers, string body) {
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    var request = (HttpWebRequest)WebRequest.Create(url);
    request.Method = method;
    request.Timeout = REQUEST_MS;
    foreach (var header in headers) {
      string value = Convert.ToString(header.Value);
      switch (header.Key.ToLowerInvariant()) {
        case "content-type": request.ContentType = value; break;
        case "accept": request.Accept = value; break;
        case "user-agent": request.UserAgent = value; break;
        case "referer": request.Referer = value; break;
        default: request.Headers[header.Key] = value; break;
      }
    }
    if (!string.IsNullOrEmpty(body)) {
      var bytes = Encoding.UTF8.GetBytes(body);
      using (var stream = request.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
    }
    HttpWebResponse response;
    try {
      response = (HttpWebResponse)request.GetResponse();
    } catch (WebException problem) {
      response = problem.Response as HttpWebResponse;
      if (response == null) throw;
    }
    using (response)
    using (var reader = new StreamReader(response.GetResponseStream()))
      return new { status = (int)response.StatusCode, body = reader.ReadToEnd() };
  }

  public static string[] Serve(int port) {
    Stop();
    var own = server = new TcpListener(IPAddress.Any, port);
    own.Start();
    new Thread(() => {
      while (true) {
        TcpClient client;
        try { client = own.AcceptTcpClient(); } catch (Exception) { return; }
        ThreadPool.QueueUserWorkItem(_ => { using (client) try { Handle(client); } catch (Exception) { } });
      }
    }) { IsBackground = true }.Start();
    return NetworkInterface.GetAllNetworkInterfaces()
      .Where(card => card.OperationalStatus == OperationalStatus.Up)
      .Select(card => card.GetIPProperties())
      .Where(card => card.GatewayAddresses.Any(gateway => gateway.Address.AddressFamily == AddressFamily.InterNetwork))
      .SelectMany(card => card.UnicastAddresses)
      .Where(entry => entry.Address.AddressFamily == AddressFamily.InterNetwork)
      .Select(entry => entry.Address.ToString())
      .ToArray();
  }

  public static void Stop() {
    if (server != null) server.Stop();
    server = null;
  }

  public static void Answer(int id, int status, string type, string body) {
    Pending pending;
    if (!Waiting.TryGetValue(id, out pending)) return;
    pending.Status = status;
    pending.Type = type;
    pending.Body = Encoding.UTF8.GetBytes(body);
    pending.Ready.Set();
  }

  static void Handle(TcpClient client) {
    client.ReceiveTimeout = client.SendTimeout = PATIENCE_MS;
    var stream = client.GetStream();
    var head = new StringBuilder();
    while (head.Length < 4 || head.ToString(head.Length - 4, 4) != "\r\n\r\n") {
      int next = stream.ReadByte();
      if (next < 0 || head.Length > MAX_HEAD) return;
      head.Append((char)next);
    }
    var lines = head.ToString().Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
    var request = lines[0].Split(' ');
    Func<string, string> header = name => lines.Skip(1)
      .Where(line => line.StartsWith(name + ":", StringComparison.OrdinalIgnoreCase))
      .Select(line => line.Substring(name.Length + 1).Trim()).FirstOrDefault() ?? "";
    int length;
    int.TryParse(header("Content-Length"), out length);
    if (request.Length < 2 || length < 0 || length > MAX_BODY) return;
    var body = new byte[length];
    for (int read = 0; read < length; ) {
      int got = stream.Read(body, read, length - read);
      if (got <= 0) return;
      read += got;
    }

    int id = Interlocked.Increment(ref lastId);
    var pending = Waiting[id] = new Pending();
    Output.Event("web", new { id = id, method = request[0], path = request[1], token = header("X-New-Token"), body = Encoding.UTF8.GetString(body) });
    pending.Ready.WaitOne(WAIT_MS);
    Pending done;
    Waiting.TryRemove(id, out done);

    var start = Encoding.ASCII.GetBytes(string.Join("\r\n", new[] {
      "HTTP/1.1 " + pending.Status + " New", "Content-Type: " + pending.Type + "; charset=utf-8", "Content-Length: " + pending.Body.Length,
      "Cache-Control: no-store", "X-Frame-Options: DENY", "Referrer-Policy: no-referrer", "Connection: close", "", "",
    }));
    stream.Write(start, 0, start.Length);
    stream.Write(pending.Body, 0, pending.Body.Length);
  }
}
