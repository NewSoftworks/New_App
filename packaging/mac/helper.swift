import AVFoundation
import AppKit
import ApplicationServices

typealias Arguments = [String: Any]

struct Problem: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

let appPid = pid_t(CommandLine.arguments.dropFirst().first ?? "") ?? 0
let maxElements = 400
let readScreenSeconds = 4.0
let outputLock = NSLock()

func send(_ line: String) {
  outputLock.lock()
  defer { outputLock.unlock() }
  FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

func encode(_ value: Any) -> String {
  let data = try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed)
  return (data ?? Data("null".utf8)).base64EncodedString()
}

func run(_ tool: String, _ arguments: [String], input: String? = nil) throws -> String {
  let process = Process()
  let output = Pipe()
  let errors = Pipe()
  process.executableURL = URL(fileURLWithPath: tool)
  process.arguments = arguments
  process.standardOutput = output
  process.standardError = errors
  if let input {
    let pipe = Pipe()
    process.standardInput = pipe
    DispatchQueue.global().async {
      pipe.fileHandleForWriting.write(Data(input.utf8))
      try? pipe.fileHandleForWriting.close()
    }
  }
  try process.run()
  let text = String(decoding: output.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
  let problem = String(decoding: errors.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
  process.waitUntilExit()
  guard process.terminationStatus == 0 else {
    throw Problem(problem.trimmingCharacters(in: .whitespacesAndNewlines))
  }
  return text
}

func onMain<T>(_ work: () throws -> T) rethrows -> T {
  try Thread.isMainThread ? work() : DispatchQueue.main.sync(execute: work)
}

enum Screens {
  static func describe(_ wanted: Int) -> Arguments {
    onMain {
      let screens = NSScreen.screens
      let number = screens.indices.contains(wanted) ? wanted : 0
      guard let screen = screens.first.map({ _ in screens[number] }) else {
        return ["monitor": [0, 0, 1280, 800], "work": [0, 0, 1280, 800], "dpi": 96, "number": 0, "count": 1, "compact": true]
      }
      return [
        "monitor": box(screen.frame), "work": box(screen.visibleFrame), "dpi": 96, "number": number,
        "count": screens.count, "compact": true,
      ]
    }
  }

  private static func box(_ frame: NSRect) -> [Int] {
    let height = NSScreen.screens[0].frame.height
    return [frame.minX, height - frame.maxY, frame.maxX, height - frame.minY].map { Int($0) }
  }
}

enum Input {
  static let source = CGEventSource(stateID: .hidSystemState)

  static func requireAccess() throws {
    let prompt = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
    guard AXIsProcessTrustedWithOptions(prompt) else {
      throw Problem("macOS blocks this. Tell the user to allow New in System Settings, Privacy & Security, Accessibility, then to restart New.")
    }
  }

  static var cursor: CGPoint { CGEvent(source: nil)?.location ?? .zero }

  static func move(to end: CGPoint, ms: Int) throws {
    try requireAccess()
    let start = cursor
    let steps = max(1, ms / 10)
    for i in 1...steps {
      let t = Double(i) / Double(steps)
      let ease = t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2
      let point = CGPoint(x: start.x + (end.x - start.x) * ease, y: start.y + (end.y - start.y) * ease)
      CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
      usleep(10_000)
    }
  }

  static func click(_ button: String, _ count: Int) throws {
    try requireAccess()
    let right = button == "right"
    let place = cursor
    for number in 1...max(1, count) {
      for type in right ? [CGEventType.rightMouseDown, .rightMouseUp] : [.leftMouseDown, .leftMouseUp] {
        let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: place, mouseButton: right ? .right : .left)
        event?.setIntegerValueField(.mouseEventClickState, value: Int64(number))
        event?.post(tap: .cghidEventTap)
      }
      usleep(60_000)
    }
  }

  static func scroll(_ notches: Int) throws {
    try requireAccess()
    CGEvent(scrollWheelEvent2Source: source, units: .line, wheelCount: 1, wheel1: Int32(notches * 4), wheel2: 0, wheel3: 0)?
      .post(tap: .cghidEventTap)
  }

  static func type(_ text: String, _ msPerKey: Int) throws {
    try requireAccess()
    for character in text where character != "\r" {
      if character == "\n" {
        tap(36)
      } else {
        let units = Array(String(character).utf16)
        for down in [true, false] {
          let event = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: down)
          event?.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
          event?.post(tap: .cghidEventTap)
        }
      }
      usleep(useconds_t(msPerKey * 1000))
    }
  }

  static let modifiers: [String: CGEventFlags] = [
    "cmd": .maskCommand, "win": .maskCommand, "windows": .maskCommand, "meta": .maskCommand, "ctrl": .maskControl,
    "control": .maskControl, "shift": .maskShift, "alt": .maskAlternate, "option": .maskAlternate,
  ]

  static let codes: [String: CGKeyCode] = [
    "enter": 36, "return": 36, "tab": 48, "space": 49, "backspace": 51, "esc": 53, "escape": 53, "delete": 117, "del": 117,
    "home": 115, "end": 119, "pageup": 116, "pagedown": 121, "left": 123, "right": 124, "down": 125, "up": 126,
    "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101, "f10": 109, "f11": 103, "f12": 111,
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12, "w": 13, "e": 14, "r": 15,
    "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "9": 25, "7": 26, "8": 28, "0": 29, "o": 31, "u": 32,
    "i": 34, "p": 35, "l": 37, "j": 38, "k": 40, "n": 45, "m": 46,
  ]

  static let mediaKeys: [String: Int] = ["volumeup": 0, "volumedown": 1, "mute": 7, "playpause": 16, "nexttrack": 17, "prevtrack": 18]

  static func keys(_ combo: String) throws {
    let names = combo.lowercased().replacingOccurrences(of: " ", with: "").split(separator: "+").map(String.init)
    for name in names where modifiers[name] == nil && codes[name] == nil && mediaKeys[name] == nil {
      throw Problem("Unknown key: \(name)")
    }
    try requireAccess()
    let flags = names.compactMap { modifiers[$0] }.reduce(CGEventFlags()) { $0.union($1) }
    for name in names {
      if let key = mediaKeys[name] { media(key) }
      if let code = codes[name] { tap(code, flags) }
    }
  }

  private static func tap(_ code: CGKeyCode, _ flags: CGEventFlags = []) {
    for down in [true, false] {
      let event = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down)
      event?.flags = flags
      event?.post(tap: .cghidEventTap)
    }
  }

  private static func media(_ key: Int) {
    for state in [0xA, 0xB] {
      NSEvent.otherEvent(
        with: .systemDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: UInt(state << 8)), timestamp: 0,
        windowNumber: 0, context: nil, subtype: 8, data1: (key << 16) | (state << 8), data2: -1
      )?.cgEvent?.post(tap: .cghidEventTap)
    }
  }
}

final class FrontApp {
  private(set) var last: NSRunningApplication?

  init() {
    remember(NSWorkspace.shared.frontmostApplication)
    NSWorkspace.shared.notificationCenter.addObserver(
      forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main
    ) { [weak self] note in
      self?.remember(note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)
    }
  }

  private func remember(_ app: NSRunningApplication?) {
    if let app, app.processIdentifier != appPid { last = app }
  }

  func bringBack() {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == appPid else { return }
    let app = last ?? NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first
    if let path = app?.bundleURL?.path { _ = try? run("/usr/bin/open", ["-a", path]) }
  }
}

enum Accessibility {
  static let types = [
    "AXButton": "Button", "AXPopUpButton": "Button", "AXMenuButton": "Button", "AXTextField": "Edit", "AXTextArea": "Edit",
    "AXLink": "Hyperlink", "AXMenuItem": "MenuItem", "AXRow": "ListItem", "AXCell": "ListItem", "AXRadioButton": "RadioButton",
    "AXCheckBox": "CheckBox", "AXComboBox": "ComboBox", "AXTabGroup": "TabItem", "AXWebArea": "Document",
  ]

  static func elements(withText: Bool) throws -> Arguments {
    let front = NSWorkspace.shared.frontmostApplication
    guard let app = front?.processIdentifier == appPid ? frontApp.last : front else {
      return ["window": "", "elements": [Any]()]
    }
    let name = app.localizedName ?? ""
    try Input.requireAccess()

    let target = AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(target, 1)
    AXUIElementSetAttributeValue(target, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    guard let window = read(target, kAXFocusedWindowAttribute) else { return ["window": name, "elements": [Any]()] }
    let root = window as! AXUIElement
    let frame = box(root)
    let title = read(root, kAXTitleAttribute) as? String ?? ""

    var found = [Arguments]()
    var waiting = [root]
    let until = Date().addingTimeInterval(readScreenSeconds)
    while !waiting.isEmpty, found.count < maxElements, Date() < until {
      let element = waiting.removeFirst()
      let role = read(element, kAXRoleAttribute) as? String ?? ""
      let type = types[role] ?? (withText && role == "AXStaticText" ? "Text" : nil)
      if let type, let place = box(element), place.width > 1, place.height > 1 {
        let label = [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute, kAXPlaceholderValueAttribute]
          .lazy.compactMap { read(element, $0) as? String }.first { !$0.isEmpty } ?? ""
        let centre = CGPoint(x: place.midX, y: place.midY)
        if !label.isEmpty || type == "Edit", frame?.contains(centre) ?? true {
          found.append(["name": label, "type": type, "x": Int(centre.x), "y": Int(centre.y)])
        }
      }
      waiting.append(contentsOf: (read(element, kAXChildrenAttribute) as? [AXUIElement] ?? []).prefix(300))
    }
    return ["window": title.isEmpty ? name : "\(title) - \(name)", "elements": found]
  }

  private static func read(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
    var value: CFTypeRef?
    AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
    return value
  }

  private static func box(_ element: AXUIElement) -> CGRect? {
    var origin = CGPoint.zero
    var size = CGSize.zero
    guard let position = read(element, kAXPositionAttribute), let extent = read(element, kAXSizeAttribute) else { return nil }
    AXValueGetValue(position as! AXValue, .cgPoint, &origin)
    AXValueGetValue(extent as! AXValue, .cgSize, &size)
    return CGRect(origin: origin, size: size)
  }
}

final class Microphone: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate {
  private let chunkBytes = 2720
  private var session: AVCaptureSession?
  private var waiting = Data()

  static var all: [AVCaptureDevice] {
    AVCaptureDevice.DiscoverySession(deviceTypes: [.builtInMicrophone, .externalUnknown], mediaType: .audio, position: .unspecified).devices
  }

  func start(_ id: String) throws {
    stop()
    let allowed = DispatchSemaphore(value: 0)
    var granted = false
    AVCaptureDevice.requestAccess(for: .audio) { granted = $0; allowed.signal() }
    allowed.wait()
    guard granted else { throw Problem("macOS blocks the microphone. Allow New in System Settings, Privacy & Security, Microphone.") }
    guard let device = AVCaptureDevice(uniqueID: id) ?? AVCaptureDevice.default(for: .audio) else { throw Problem("No microphone found") }

    let next = AVCaptureSession()
    let output = AVCaptureAudioDataOutput()
    output.audioSettings = [
      AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
    ]
    output.setSampleBufferDelegate(self, queue: DispatchQueue(label: "microphone"))
    next.addInput(try AVCaptureDeviceInput(device: device))
    next.addOutput(output)
    next.startRunning()
    session = next
  }

  func stop() {
    session?.stopRunning()
    session = nil
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput buffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard let block = CMSampleBufferGetDataBuffer(buffer) else { return }
    var bytes = Data(count: CMBlockBufferGetDataLength(block))
    bytes.withUnsafeMutableBytes { target in
      _ = CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: target.count, destination: target.baseAddress!)
    }
    waiting.append(bytes)
    while waiting.count >= chunkBytes {
      send("audio \(waiting.prefix(chunkBytes).base64EncodedString())")
      waiting = Data(waiting.dropFirst(chunkBytes))
    }
  }
}

final class Speaker: NSObject, AVAudioPlayerDelegate {
  private var player: AVAudioPlayer?

  func open(_ path: String) throws -> Double {
    player?.stop()
    let next = try AVAudioPlayer(contentsOf: URL(fileURLWithPath: path))
    next.delegate = self
    next.prepareToPlay()
    player = next
    return next.duration
  }

  func play(from position: Double) {
    player?.currentTime = position
    player?.play()
  }

  func pause() { player?.pause() }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    if player === self.player { send("ended") }
  }
}

enum Voices {
  static func list() throws -> [Arguments] {
    let pattern = try NSRegularExpression(pattern: #"^(.+?)\s+([a-z]{2,3}_\w+)\s+#"#, options: .anchorsMatchLines)
    let listing = try run("/usr/bin/say", ["-v", "?"])
    return pattern.matches(in: listing, range: NSRange(listing.startIndex..., in: listing)).map { match in
      let part = { (i: Int) in String(listing[Range(match.range(at: i), in: listing)!]) }
      return ["name": part(1), "lang": part(2).replacingOccurrences(of: "_", with: "-"), "localService": true]
    }
  }

  static func synthesize(_ text: String, voice: String, path: String) throws {
    let chosen = voice.isEmpty ? [] : ["-v", voice]
    _ = try run("/usr/bin/say", chosen + ["-o", path, "--data-format=LEI16@22050", "-f", "-"], input: text)
  }
}

enum Web {
  static func waitForPage(port: UInt16, page: String, seconds: Double) throws -> String {
    let server = socket(AF_INET, SOCK_STREAM, 0)
    defer { close(server) }
    var reuse: Int32 = 1
    setsockopt(server, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))
    var address = sockaddr_in()
    address.sin_family = sa_family_t(AF_INET)
    address.sin_port = port.bigEndian
    address.sin_addr.s_addr = inet_addr("127.0.0.1")
    let bound = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(server, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
    }
    guard bound == 0, listen(server, 5) == 0 else { throw Problem("The sign-in page could not be opened") }

    let until = Date().addingTimeInterval(seconds)
    while Date() < until {
      var waiting = pollfd(fd: server, events: Int16(POLLIN), revents: 0)
      guard poll(&waiting, 1, 500) > 0 else { continue }
      let client = accept(server, nil, nil)
      defer { close(client) }
      var patience = timeval(tv_sec: 2, tv_usec: 0)
      setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &patience, socklen_t(MemoryLayout<timeval>.size))
      var bytes = [UInt8](repeating: 0, count: 8192)
      let count = recv(client, &bytes, bytes.count, 0)
      let words = String(decoding: bytes.prefix(max(0, count)), as: UTF8.self).split(separator: " ")
      guard words.count > 1, words[1].hasPrefix("/?"), words[1].contains("code=") || words[1].contains("error=") else { continue }
      let reply = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: \(page.utf8.count)\r\nConnection: close\r\n\r\n\(page)"
      _ = reply.withCString { Darwin.send(client, $0, strlen($0), 0) }
      return String(words[1].dropFirst(2))
    }
    return ""
  }
}

func launch(_ target: String) throws -> String {
  let path = NSString(string: target).expandingTildeInPath
  if target.range(of: #"^[A-Za-z][A-Za-z0-9+.-]*:"#, options: .regularExpression) != nil || FileManager.default.fileExists(atPath: path) {
    _ = try run("/usr/bin/open", [path])
    return "Opened \(target)"
  }
  let folders = ["/Applications", "/System/Applications", "/System/Applications/Utilities", NSHomeDirectory() + "/Applications"]
  let match = folders
    .flatMap { folder in (try? FileManager.default.contentsOfDirectory(atPath: folder))?.map { "\(folder)/\($0)" } ?? [] }
    .filter { $0.hasSuffix(".app") && ($0 as NSString).lastPathComponent.localizedCaseInsensitiveContains(target) }
    .min { ($0 as NSString).lastPathComponent.count < ($1 as NSString).lastPathComponent.count }
  _ = try? run("/usr/bin/open", match.map { [$0] } ?? ["-a", target])
  return match.map { "Opened \((($0 as NSString).lastPathComponent as NSString).deletingPathExtension)" } ?? "Tried to open \(target)"
}

let frontApp = FrontApp()
let microphone = Microphone()
let speaker = Speaker()

func answer(_ command: String, _ args: Arguments) throws -> Any {
  let text = { (name: String) in args[name] as? String ?? "" }
  let number = { (name: String) in (args[name] as? NSNumber)?.doubleValue ?? 0 }
  switch command {
  case "overlay":
    frontApp.bringBack()
    return Screens.describe(Int(number("screen")))
  case "settings": return Screens.describe(0)
  case "cursor": return ["x": Int(Input.cursor.x), "y": Int(Input.cursor.y)]
  case "move": try Input.move(to: CGPoint(x: number("x"), y: number("y")), ms: Int(number("ms")))
  case "click": try Input.click(text("button"), Int(number("count")))
  case "scroll": try Input.scroll(Int(number("notches")))
  case "type": try Input.type(text("text"), Int(number("msPerKey")))
  case "keys": try Input.keys(text("keys"))
  case "elements": return try Accessibility.elements(withText: args["withText"] as? Bool ?? false)
  case "microphones": return Microphone.all.map { ["deviceId": $0.uniqueID, "label": $0.localizedName] }
  case "record": try microphone.start(text("id"))
  case "stopRecording": microphone.stop()
  case "voices": return try Voices.list()
  case "synthesize": try Voices.synthesize(text("text"), voice: text("voice"), path: text("path"))
  case "openSound": return ["duration": try onMain { try speaker.open(text("path")) }]
  case "playSound": onMain { speaker.play(from: number("from")) }
  case "pauseSound": onMain { speaker.pause() }
  case "waitForPage": return try Web.waitForPage(port: UInt16(number("port")), page: text("page"), seconds: number("seconds"))
  case "launch": return try launch(text("target"))
  default: throw Problem("Unknown command: \(command)")
  }
  return true
}

Thread.detachNewThread {
  while let line = readLine() {
    let parts = line.split(separator: " ", maxSplits: 2).map(String.init)
    guard parts.count == 3, let data = Data(base64Encoded: parts[2]) else { continue }
    let args = (try? JSONSerialization.jsonObject(with: data)) as? Arguments ?? [:]
    DispatchQueue.global(qos: .userInitiated).async {
      do { send("ok \(parts[0]) \(encode(try answer(parts[1], args)))") }
      catch { send("err \(parts[0]) \(encode(error.localizedDescription))") }
    }
  }
  exit(0)
}
RunLoop.main.run()
