import AVFoundation
import AppKit
import ApplicationServices
import Carbon
import CryptoKit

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

  static func name(at point: CGPoint) -> (name: String, type: String) {
    var found: AXUIElement?
    AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &found)
    for _ in 0..<4 {
      guard let element = found else { break }
      let label = [kAXTitleAttribute, kAXDescriptionAttribute, kAXPlaceholderValueAttribute]
        .lazy.compactMap { read(element, $0) as? String }.first { !$0.isEmpty }
      if let label { return (label, types[read(element, kAXRoleAttribute) as? String ?? ""] ?? "") }
      found = read(element, kAXParentAttribute).map { $0 as! AXUIElement }
    }
    return ("", "")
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

enum Hotkeys {
  private static let modifiers: [String: Int] = ["cmd": cmdKey, "win": cmdKey, "ctrl": controlKey, "alt": optionKey, "shift": shiftKey]
  private static let signature: OSType = 0x4E45_5721
  private static var registered = [EventHotKeyRef]()
  private static var names = [String]()
  private static var listening = false

  static func set(_ names: [String], _ combos: [String]) -> [String] {
    listen()
    registered.forEach { UnregisterEventHotKey($0) }
    registered = []
    self.names = names
    return zip(names, combos).enumerated().compactMap { index, entry in
      let parts = entry.1.split(separator: "+").map(String.init)
      let flags = parts.compactMap { modifiers[$0] }.reduce(0, |)
      var key: EventHotKeyRef?
      guard let code = parts.last.flatMap({ Input.codes[$0] }),
        RegisterEventHotKey(UInt32(code), UInt32(flags), EventHotKeyID(signature: signature, id: UInt32(index)), GetEventDispatcherTarget(), 0, &key) == noErr,
        let key
      else { return entry.0 }
      registered.append(key)
      return nil
    }
  }

  private static func listen() {
    guard !listening else { return }
    listening = true
    var pressed = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
    InstallEventHandler(GetEventDispatcherTarget(), { _, event, _ in
      var id = EventHotKeyID()
      GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
      Hotkeys.announce(Int(id.id))
      return noErr
    }, 1, &pressed, nil, nil)
  }

  private static func announce(_ index: Int) {
    guard names.indices.contains(index) else { return }
    let name = names[index]
    DispatchQueue.global().async {
      let until = Date().addingTimeInterval(2)
      let held: CGEventFlags = [.maskCommand, .maskControl, .maskAlternate, .maskShift]
      while Date() < until, !CGEventSource.flagsState(.hidSystemState).isDisjoint(with: held) { usleep(15_000) }
      send("hotkey \(encode(name))")
    }
  }
}

enum Watcher {
  private static var monitor: Any?
  private static let keyNames = Dictionary(Input.codes.map { ($1, $0) }, uniquingKeysWith: { max($0, $1) })

  static func start() throws {
    stop()
    try Input.requireAccess()
    monitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .keyDown], handler: report)
  }

  static func stop() {
    monitor.map(NSEvent.removeMonitor)
    monitor = nil
  }

  private static func report(_ event: NSEvent) {
    var action: Arguments = ["app": NSWorkspace.shared.frontmostApplication?.localizedName ?? ""]
    if event.type != .keyDown {
      let target = Accessibility.name(at: event.cgEvent?.location ?? Input.cursor)
      action.merge(["kind": event.type == .rightMouseDown ? "right_click" : "click", "name": target.name, "type": target.type]) { $1 }
    } else if IsSecureEventInputEnabled() {
      action["kind"] = "secret"
    } else {
      let flags = event.modifierFlags
      let typed = event.characters ?? ""
      let printable = typed.unicodeScalars.allSatisfy { $0.value >= 32 && $0.value != 127 && !(0xF700...0xF8FF).contains($0.value) }
      if flags.isDisjoint(with: [.command, .control]), printable, !typed.isEmpty {
        action.merge(["kind": "type", "text": typed]) { $1 }
      } else {
        let held: [(NSEvent.ModifierFlags, String)] = [(.command, "cmd"), (.control, "ctrl"), (.option, "alt"), (.shift, "shift")]
        let letter = event.charactersIgnoringModifiers?.lowercased() ?? ""
        let key = letter.range(of: "^[a-z0-9]$", options: .regularExpression) != nil ? letter : keyNames[event.keyCode] ?? ""
        action.merge(["kind": "keys", "text": key, "held": held.filter { flags.contains($0.0) }.map(\.1)]) { $1 }
      }
    }
    send("action \(encode(action))")
  }
}

enum Display {
  static var isFullScreen: Bool {
    guard let app = NSWorkspace.shared.frontmostApplication, app.processIdentifier != appPid,
      let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [Arguments]
    else { return false }
    let screens = NSScreen.screens.map { CGDisplayBounds($0.displayID) }
    return windows.contains { window in
      guard window[kCGWindowOwnerPID as String] as? pid_t == app.processIdentifier, let box = window[kCGWindowBounds as String] else { return false }
      return CGRect(dictionaryRepresentation: box as! CFDictionary).map(screens.contains) ?? false
    }
  }

  static func picture(maxWidth: Int) throws -> Arguments {
    guard CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() else {
      throw Problem("macOS blocks this. Tell the user to allow New in System Settings, Privacy & Security, Screen Recording, then to restart New.")
    }
    let screens = onMain { NSScreen.screens.map { CGDisplayBounds($0.displayID) } }
    let number = screens.firstIndex { $0.contains(Input.cursor) } ?? 0
    let area = screens[number]
    let path = NSTemporaryDirectory() + "new-screen-\(UUID().uuidString).jpg"
    defer { try? FileManager.default.removeItem(atPath: path) }
    _ = try run("/usr/sbin/screencapture", ["-x", "-t", "jpg", "-D", String(number + 1), path])
    _ = try run("/usr/bin/sips", ["--resampleWidth", String(min(maxWidth, Int(area.width))), "-s", "formatOptions", "75", path])
    let image = try Data(contentsOf: URL(fileURLWithPath: path)).base64EncodedString()
    return ["image": image, "x": Int(area.minX), "y": Int(area.minY), "width": Int(area.width), "height": Int(area.height)]
  }
}

extension NSScreen {
  var displayID: CGDirectDisplayID {
    (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
  }
}

enum Music {
  private static let players = ["com.spotify.client": "Spotify", "com.apple.Music": "Music"]
  private static let actions = ["play": "play", "pause": "pause", "next": "next track", "previous": "previous track"]

  private static func script(_ text: String) throws -> String {
    try run("/usr/bin/osascript", ["-e", text]).trimmingCharacters(in: .newlines)
  }

  static func control(_ action: String) throws -> Any {
    let running = players.filter { !NSRunningApplication.runningApplications(withBundleIdentifier: $0.key).isEmpty }.map(\.value)
    guard let app = try running.first(where: { try script("tell application \"\($0)\" to player state as text") == "playing" }) ?? running.first else {
      return NSNull()
    }
    if let command = actions[action] {
      _ = try script("tell application \"\(app)\" to \(command)")
      usleep(700_000)
    }
    let parts = try script("""
      tell application "\(app)"
        if player state is stopped then return "stopped"
        return (player state as text) & linefeed & name of current track & linefeed & artist of current track & linefeed & album of current track
      end tell
      """).components(separatedBy: "\n")
    let part = { (i: Int) in parts.indices.contains(i) ? parts[i] : "" }
    return ["title": part(1), "artist": part(2), "album": part(3), "app": app, "playing": part(0) == "playing"]
  }

  static func volume(_ percent: Int?) throws -> Int {
    if let percent { _ = try script("set volume output volume \(max(0, min(100, percent)))") }
    return Int(try script("output volume of (get volume settings)")) ?? 0
  }
}

enum Secrets {
  private static let item = ["-s", "io.github.newsoftworks.new", "-a", "New"]

  private static func key() throws -> SymmetricKey {
    if let saved = try? run("/usr/bin/security", ["find-generic-password"] + item + ["-w"]),
      let bytes = Data(base64Encoded: saved.trimmingCharacters(in: .whitespacesAndNewlines)) {
      return SymmetricKey(data: bytes)
    }
    let key = SymmetricKey(size: .bits256)
    let text = key.withUnsafeBytes { Data($0).base64EncodedString() }
    _ = try run("/usr/bin/security", ["-i"], input: "add-generic-password -U \(item.joined(separator: " ")) -w \(text)\n")
    guard (try? run("/usr/bin/security", ["find-generic-password"] + item + ["-w"])) != nil else { throw Problem("The keychain is not available") }
    return key
  }

  static func protect(_ text: String) throws -> String {
    guard let sealed = try AES.GCM.seal(Data(text.utf8), using: key()).combined else { throw Problem("The keys could not be protected") }
    return sealed.base64EncodedString()
  }

  static func unprotect(_ text: String) throws -> String {
    let sealed = try AES.GCM.SealedBox(combined: Data(base64Encoded: text) ?? Data())
    return String(decoding: try AES.GCM.open(sealed, using: key()), as: UTF8.self)
  }
}

final class PhoneServer {
  private final class Pending {
    let ready = DispatchSemaphore(value: 0)
    var reply: (status: Int, type: String, body: String) = (504, "text/plain", "")
  }

  private let maxBytes = 120_000
  private let lock = NSLock()
  private var waiting = [Int: Pending]()
  private var lastId = 0
  private var server: Int32 = -1

  func start(port: UInt16) throws -> [String] {
    stop()
    let own = try Web.listen(on: port, address: "0.0.0.0")
    server = own
    Thread.detachNewThread { [weak self] in
      while true {
        let client = accept(own, nil, nil)
        if client < 0 { return }
        Thread.detachNewThread {
          self?.handle(client)
          close(client)
        }
      }
    }
    return Web.ownAddress.map { [$0] } ?? []
  }

  func stop() {
    if server >= 0 {
      shutdown(server, SHUT_RDWR)
      close(server)
    }
    server = -1
  }

  func answer(_ id: Int, status: Int, type: String, body: String) {
    lock.lock()
    defer { lock.unlock() }
    waiting[id]?.reply = (status, type, body)
    waiting[id]?.ready.signal()
  }

  private func handle(_ client: Int32) {
    Web.setPatience(client, seconds: 5)
    let end = Data("\r\n\r\n".utf8)
    var data = Data()
    var bytes = [UInt8](repeating: 0, count: 8192)
    func more() -> Bool {
      let count = recv(client, &bytes, bytes.count, 0)
      guard count > 0, data.count < maxBytes else { return false }
      data.append(contentsOf: bytes.prefix(count))
      return true
    }
    while data.range(of: end) == nil { guard more() else { return } }
    guard let split = data.range(of: end) else { return }
    let lines = String(decoding: data[..<split.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
    let request = lines[0].split(separator: " ").map(String.init)
    let header = { (name: String) -> String in
      lines.dropFirst().first { $0.lowercased().hasPrefix(name.lowercased() + ":") }
        .map { $0.dropFirst(name.count + 1).trimmingCharacters(in: .whitespaces) } ?? ""
    }
    let length = Int(header("Content-Length")) ?? 0
    guard request.count > 1, (0...100_000).contains(length) else { return }
    while data.count - split.upperBound < length { guard more() else { return } }
    let body = String(decoding: data[split.upperBound...].prefix(length), as: UTF8.self)

    let pending = Pending()
    lock.lock()
    lastId += 1
    let id = lastId
    waiting[id] = pending
    lock.unlock()
    send("web \(encode(["id": id, "method": request[0], "path": request[1], "token": header("X-New-Token"), "body": body]))")
    _ = pending.ready.wait(timeout: .now() + 30)
    lock.lock()
    waiting[id] = nil
    let reply = pending.reply
    lock.unlock()
    Web.write(client, """
      HTTP/1.1 \(reply.status) New\r
      Content-Type: \(reply.type); charset=utf-8\r
      Content-Length: \(reply.body.utf8.count)\r
      Cache-Control: no-store\r
      X-Frame-Options: DENY\r
      Referrer-Policy: no-referrer\r
      Connection: close\r
      \r
      \(reply.body)
      """)
  }
}

enum Web {
  static func listen(on port: UInt16, address text: String) throws -> Int32 {
    let server = socket(AF_INET, SOCK_STREAM, 0)
    var reuse: Int32 = 1
    setsockopt(server, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))
    var address = socketAddress(text, port)
    let bound = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(server, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
    }
    guard bound == 0, Darwin.listen(server, 8) == 0 else {
      close(server)
      throw Problem("Port \(port) is already in use")
    }
    return server
  }

  static var ownAddress: String? {
    let probe = socket(AF_INET, SOCK_DGRAM, 0)
    defer { close(probe) }
    var target = socketAddress("192.0.2.1", 9)
    var own = sockaddr_in()
    var size = socklen_t(MemoryLayout<sockaddr_in>.size)
    let connected = withUnsafePointer(to: &target) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(probe, $0, size) }
    }
    guard connected == 0 else { return nil }
    _ = withUnsafeMutablePointer(to: &own) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { getsockname(probe, $0, &size) }
    }
    return String(cString: inet_ntoa(own.sin_addr))
  }

  private static func socketAddress(_ text: String, _ port: UInt16) -> sockaddr_in {
    var address = sockaddr_in()
    address.sin_family = sa_family_t(AF_INET)
    address.sin_port = port.bigEndian
    address.sin_addr.s_addr = inet_addr(text)
    return address
  }

  static func setPatience(_ client: Int32, seconds: Int) {
    var patience = timeval(tv_sec: seconds, tv_usec: 0)
    var noSignal: Int32 = 1
    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &patience, socklen_t(MemoryLayout<timeval>.size))
    setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, &patience, socklen_t(MemoryLayout<timeval>.size))
    setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &noSignal, socklen_t(MemoryLayout<Int32>.size))
  }

  static func write(_ client: Int32, _ text: String) {
    var left = Data(text.utf8)
    while !left.isEmpty {
      let sent = left.withUnsafeBytes { Darwin.send(client, $0.baseAddress, $0.count, 0) }
      guard sent > 0 else { return }
      left = Data(left.dropFirst(sent))
    }
  }

  static func request(_ method: String, _ address: String, headers: [String: Any], body: String) throws -> Arguments {
    guard let url = URL(string: address) else { throw Problem("This is not an address: \(address)") }
    var request = URLRequest(url: url, timeoutInterval: 15)
    request.httpMethod = method
    for (name, value) in headers { request.setValue("\(value)", forHTTPHeaderField: name) }
    if !body.isEmpty { request.httpBody = Data(body.utf8) }
    let done = DispatchSemaphore(value: 0)
    var result: (data: Data?, response: URLResponse?, error: Error?)
    URLSession.shared.dataTask(with: request) { result = ($0, $1, $2); done.signal() }.resume()
    done.wait()
    if let error = result.error { throw error }
    let status = (result.response as? HTTPURLResponse)?.statusCode ?? 0
    return ["status": status, "body": String(decoding: result.data ?? Data(), as: UTF8.self)]
  }

  static func waitForPage(port: UInt16, page: String, seconds: Double) throws -> String {
    let server = try listen(on: port, address: "127.0.0.1")
    defer { close(server) }
    let until = Date().addingTimeInterval(seconds)
    while Date() < until {
      var waiting = pollfd(fd: server, events: Int16(POLLIN), revents: 0)
      guard poll(&waiting, 1, 500) > 0 else { continue }
      let client = accept(server, nil, nil)
      defer { close(client) }
      setPatience(client, seconds: 2)
      var bytes = [UInt8](repeating: 0, count: 8192)
      let count = recv(client, &bytes, bytes.count, 0)
      let words = String(decoding: bytes.prefix(max(0, count)), as: UTF8.self).split(separator: " ")
      guard words.count > 1, words[1].hasPrefix("/?"), words[1].contains("code=") || words[1].contains("error=") else { continue }
      write(client, "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: \(page.utf8.count)\r\nConnection: close\r\n\r\n\(page)")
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
let phoneServer = PhoneServer()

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
  case "hotkeys": return onMain { Hotkeys.set(args["names"] as? [String] ?? [], args["combos"] as? [String] ?? []) }
  case "watchActions": try onMain { args["on"] as? Bool == true ? try Watcher.start() : Watcher.stop() }
  case "fullscreen": return onMain { Display.isFullScreen }
  case "screenshot": return try Display.picture(maxWidth: Int(number("maxWidth")))
  case "media": return try Music.control(text("action"))
  case "volume": return try Music.volume((args["percent"] as? NSNumber)?.intValue)
  case "protect": return try Secrets.protect(text("text"))
  case "unprotect": return try Secrets.unprotect(text("text"))
  case "send": return try Web.request(text("method"), text("url"), headers: args["headers"] as? Arguments ?? [:], body: text("body"))
  case "serve":
    if args["on"] as? Bool == true { return try phoneServer.start(port: UInt16(number("port"))) }
    phoneServer.stop()
  case "answer": phoneServer.answer(Int(number("id")), status: Int(number("status")), type: text("type"), body: text("body"))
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
NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.run()
