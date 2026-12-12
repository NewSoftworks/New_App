import base64
import ctypes
import http.server
import json
import os
import pathlib
import re
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

os.environ['GDK_BACKEND'] = 'x11'
import gi

gi.require_version('Gdk', '3.0')
gi.require_version('Atspi', '2.0')
gi.require_version('Gst', '1.0')
from gi.repository import Atspi, Gdk, GdkPixbuf, Gio, GLib, Gst

APP_PID = int(sys.argv[1])
TITLE = sys.argv[2]
RATE = 16000
CHUNK_BYTES = 2720
MAX_ELEMENTS = 400
READ_SCREEN_SECONDS = 4
BOTTOM_GAP = 28

Gst.init(None)
Atspi.set_timeout(800, 800)
output_lock = threading.Lock()


def send(*parts):
    with output_lock:
        sys.stdout.write(' '.join(str(part) for part in parts) + '\n')
        sys.stdout.flush()


def encode(value):
    return base64.b64encode(json.dumps(value).encode()).decode()


def run(*args, text=None):
    done = subprocess.run(args, input=text, capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(done.stderr.strip() or f'{args[0]} failed')
    return done.stdout


class ClientMessage(ctypes.Structure):
    _fields_ = [('type', ctypes.c_int), ('serial', ctypes.c_ulong), ('send_event', ctypes.c_int), ('display', ctypes.c_void_p),
                ('window', ctypes.c_ulong), ('message', ctypes.c_ulong), ('format', ctypes.c_int), ('data', ctypes.c_long * 5),
                ('rest', ctypes.c_byte * 96)]


class Hints(ctypes.Structure):
    _fields_ = [('flags', ctypes.c_long), ('input', ctypes.c_int), ('rest', ctypes.c_byte * 64)]


class OwnWindow:
    CLIENT_MESSAGE, MANAGER_EVENTS = 33, 0x180000
    INPUT_SHAPE, INPUT_HINT = 2, 1

    def __init__(self):
        self.x11 = ctypes.CDLL('libX11.so.6')
        self.shapes = ctypes.CDLL('libXext.so.6')
        self.x11.XOpenDisplay.restype = ctypes.c_void_p
        self.x11.XDefaultRootWindow.restype = self.x11.XInternAtom.restype = ctypes.c_ulong
        self.display = ctypes.c_void_p(self.x11.XOpenDisplay(None))
        self.root = ctypes.c_ulong(self.x11.XDefaultRootWindow(self.display))
        self.ignore_errors = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)(lambda *_: 0)
        self.x11.XSetErrorHandler(self.ignore_errors)

    def find(self):
        for _ in range(100):
            ids = subprocess.run(['xdotool', 'search', '--all', '--onlyvisible', '--pid', str(APP_PID), '--name', f'^{TITLE}$'],
                                 capture_output=True, text=True).stdout.split()
            if ids:
                self.id = int(ids[-1])
                return self
            time.sleep(0.1)
        raise RuntimeError('The window of New was not found')

    def atom(self, name):
        return self.x11.XInternAtom(self.display, name.encode(), 0)

    def set_states(self, on, *names):
        for name in names:
            event = ClientMessage(type=self.CLIENT_MESSAGE, window=self.id, message=self.atom('_NET_WM_STATE'), format=32)
            event.data[:] = [int(on), self.atom(f'_NET_WM_STATE_{name}'), 0, 1, 0]
            self.x11.XSendEvent(self.display, self.root, 0, ctypes.c_long(self.MANAGER_EVENTS), ctypes.byref(event))

    def take_input(self, wanted):
        window = ctypes.c_ulong(self.id)
        self.x11.XSetWMHints(self.display, window, ctypes.byref(Hints(flags=self.INPUT_HINT, input=int(wanted))))
        if wanted:
            self.shapes.XShapeCombineMask(self.display, window, self.INPUT_SHAPE, 0, 0, ctypes.c_ulong(0), 0)
        else:
            self.shapes.XShapeCombineRectangles(self.display, window, self.INPUT_SHAPE, 0, 0, None, 0, 0, 0)

    def place(self, left, top, right, bottom):
        self.x11.XMoveResizeWindow(self.display, ctypes.c_ulong(self.id), left, top, right - left, bottom - top)

    def finish(self):
        self.x11.XSync(self.display, 0)


def x_property(window, name):
    target = ['-root'] if window is None else ['-id', str(window)]
    _, _, values = re.sub('[=#]', '=', run('xprop', *target, name)).partition('=')
    return [int(number, 0) for number in re.findall(r'0x[0-9a-f]+|\b\d+\b', values)]


def give_focus_back(own):
    if x_property(None, '_NET_ACTIVE_WINDOW')[:1] != [own]:
        return
    others = [window for window in x_property(None, '_NET_CLIENT_LIST_STACKING') if window != own]
    if others:
        subprocess.run(['xdotool', 'windowactivate', str(others[-1])], capture_output=True)


def monitors():
    display = Gdk.Display.get_default()
    found = [display.get_monitor(i) for i in range(display.get_n_monitors())]
    return sorted(found, key=lambda m: (not m.is_primary(), m.get_geometry().x))


OVERLAY_STATES = 'ABOVE', 'SKIP_TASKBAR', 'SKIP_PAGER', 'STICKY'


def overlay(args):
    screens = monitors()
    number = args['screen'] if 0 <= args['screen'] < len(screens) else 0
    area, scale = screens[number].get_workarea(), screens[number].get_scale_factor()
    box = [area.x * scale, area.y * scale, (area.x + area.width) * scale, (area.y + area.height) * scale]
    compact = not Gdk.Screen.get_default().is_composited()
    window = own_window.find()
    window.set_states(True, *OVERLAY_STATES)
    window.take_input(False)
    if not compact:
        window.place(*box)
    window.finish()
    give_focus_back(window.id)
    return {'monitor': box, 'work': box, 'dpi': 96 * scale, 'number': number, 'count': len(screens), 'compact': compact}


def settings(args):
    area, scale = monitors()[0].get_workarea(), monitors()[0].get_scale_factor()
    width, height = min(args['width'], area.width), min(args['height'], area.height)
    at_bottom = bool(args.get('atBottom'))
    left = area.x + (area.width - width) // 2
    top = area.y + (area.height - height - BOTTOM_GAP if at_bottom else (area.height - height) // 2)
    window = own_window.find()
    window.set_states(False, *OVERLAY_STATES)
    if at_bottom:
        window.set_states(True, 'ABOVE')
    window.take_input(True)
    window.place(left * scale, top * scale, (left + width) * scale, (top + height) * scale)
    window.finish()
    subprocess.run(['xdotool', 'windowactivate', str(window.id)], capture_output=True)
    return True


def fullscreen(_):
    active = x_property(None, '_NET_ACTIVE_WINDOW')[:1]
    if not active or active == [0]:
        return False
    return '_NET_WM_STATE_FULLSCREEN' in run('xprop', '-id', str(active[0]), '_NET_WM_STATE')


CAPTURE_TOOLS = ['grim'], ['gnome-screenshot', '-f'], ['spectacle', '-bnfo']


def wayland_picture():
    with tempfile.TemporaryDirectory() as folder:
        path = f'{folder}/screen.png'
        for tool in CAPTURE_TOOLS:
            try:
                run(*tool, path)
                return GdkPixbuf.Pixbuf.new_from_file(path)
            except (OSError, RuntimeError, GLib.Error):
                continue
    raise RuntimeError('This desktop does not let apps see the screen')


def screenshot(args):
    if os.environ.get('XDG_SESSION_TYPE') == 'wayland':
        picture, scale = wayland_picture(), 1
        x = y = 0
    else:
        place, display = cursor(), Gdk.Display.get_default()
        monitor = monitors()[0]
        for candidate in monitors():
            area, factor = candidate.get_geometry(), candidate.get_scale_factor()
            if area.x * factor <= place['x'] < (area.x + area.width) * factor and area.y * factor <= place['y'] < (area.y + area.height) * factor:
                monitor = candidate
        area, scale = monitor.get_geometry(), monitor.get_scale_factor()
        picture = Gdk.pixbuf_get_from_window(display.get_default_screen().get_root_window(), area.x, area.y, area.width, area.height)
        x, y = area.x * scale, area.y * scale
    width, height = picture.get_width(), picture.get_height()
    ratio = min(1, args['maxWidth'] / width)
    small = picture.scale_simple(round(width * ratio), round(height * ratio), GdkPixbuf.InterpType.BILINEAR)
    _, data = small.save_to_bufferv('jpeg', ['quality'], ['75'])
    real = (width, height) if scale == 1 else (area.width * scale, area.height * scale)
    return {'image': base64.b64encode(data).decode(), 'x': x, 'y': y, 'width': real[0], 'height': real[1]}


class KeyEvent(ctypes.Structure):
    _fields_ = [('type', ctypes.c_int), ('serial', ctypes.c_ulong), ('send_event', ctypes.c_int), ('display', ctypes.c_void_p),
                ('window', ctypes.c_ulong), ('root', ctypes.c_ulong), ('subwindow', ctypes.c_ulong), ('time', ctypes.c_ulong),
                ('x', ctypes.c_int), ('y', ctypes.c_int), ('x_root', ctypes.c_int), ('y_root', ctypes.c_int),
                ('state', ctypes.c_uint), ('keycode', ctypes.c_uint), ('same_screen', ctypes.c_int), ('rest', ctypes.c_long * 24)]


class Hotkeys:
    KEY_PRESS, ASYNCHRONOUS = 2, 1
    MODIFIERS = {'shift': 1, 'ctrl': 4, 'alt': 8, 'win': 64}
    LOCKS = 0, 2, 16, 18

    def __init__(self):
        self.x11 = ctypes.CDLL('libX11.so.6')
        self.x11.XOpenDisplay.restype = ctypes.c_void_p
        self.x11.XDefaultRootWindow.restype = self.x11.XStringToKeysym.restype = ctypes.c_ulong
        self.display = ctypes.c_void_p(self.x11.XOpenDisplay(None))
        self.root = ctypes.c_ulong(self.x11.XDefaultRootWindow(self.display))
        self.lock = threading.Lock()
        self.grabbed = {}
        self.refused = False
        self.on_error = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)(self.note_error)
        threading.Thread(target=self.listen, daemon=True).start()

    def note_error(self, *_):
        self.refused = True
        return 0

    def parse(self, combo):
        *held, key = combo.split('+')
        name = re.sub(r'^f(\d+)$', r'F\1', KEYS.get(key, key))
        code = self.x11.XKeysymToKeycode(self.display, ctypes.c_ulong(self.x11.XStringToKeysym(name.encode())))
        return code & 0xff, sum(self.MODIFIERS[part] for part in held)

    def set(self, args):
        refused = []
        with self.lock:
            for code, modifiers in self.grabbed:
                for extra in self.LOCKS:
                    self.x11.XUngrabKey(self.display, code, modifiers | extra, self.root)
            self.grabbed = {}
            self.x11.XSync(self.display, 0)
            before = self.x11.XSetErrorHandler(self.on_error)
            for name, combo in zip(args['names'], args['combos']):
                code, modifiers = self.parse(combo)
                self.refused = not code
                for extra in self.LOCKS if code else ():
                    self.x11.XGrabKey(self.display, code, modifiers | extra, self.root, 1, self.ASYNCHRONOUS, self.ASYNCHRONOUS)
                self.x11.XSync(self.display, 0)
                if self.refused:
                    refused.append(name)
                else:
                    self.grabbed[code, modifiers] = name
            self.x11.XSetErrorHandler(own_window.ignore_errors)
        return refused

    def modifiers_held(self):
        numbers = [ctypes.c_ulong() for _ in range(2)] + [ctypes.c_int() for _ in range(4)]
        mask = ctypes.c_uint()
        self.x11.XQueryPointer(self.display, self.root, *(ctypes.byref(number) for number in numbers), ctypes.byref(mask))
        return mask.value & sum(self.MODIFIERS.values())

    def listen(self):
        event = KeyEvent()
        while True:
            time.sleep(0.03)
            name = None
            with self.lock:
                while self.x11.XPending(self.display):
                    self.x11.XNextEvent(self.display, ctypes.byref(event))
                    if event.type == self.KEY_PRESS:
                        name = self.grabbed.get((event.keycode, event.state & sum(self.MODIFIERS.values())))
            if not name:
                continue
            until = time.monotonic() + 2
            while time.monotonic() < until:
                with self.lock:
                    if not self.modifiers_held():
                        break
                time.sleep(0.015)
            send('hotkey', encode(name))


def cursor(_=None):
    place = dict(line.split('=') for line in run('xdotool', 'getmouselocation', '--shell').split())
    return {'x': int(place['X']), 'y': int(place['Y'])}


def move(args):
    start = cursor()
    steps = max(1, args['ms'] // 16)
    for i in range(1, steps + 1):
        t = i / steps
        ease = 2 * t * t if t < 0.5 else 1 - (-2 * t + 2) ** 2 / 2
        x, y = (round(start[k] + (args[k] - start[k]) * ease) for k in 'xy')
        run('xdotool', 'mousemove', str(x), str(y))
        time.sleep(0.01)
    return True


def click(args):
    run('xdotool', 'click', '--repeat', str(args['count']), '--delay', '60', '3' if args['button'] == 'right' else '1')
    return True


def scroll(args):
    notches = int(args['notches'])
    if notches:
        run('xdotool', 'click', '--repeat', str(abs(notches)), '--delay', '20', '4' if notches > 0 else '5')
    return True


def type_text(args):
    for i, line in enumerate(args['text'].replace('\r', '').split('\n')):
        if i:
            run('xdotool', 'key', 'Return')
        if line:
            run('xdotool', 'type', '--delay', str(args['msPerKey']), '--', line)
    return True


KEYS = {
    'control': 'ctrl', 'win': 'super', 'windows': 'super', 'meta': 'super', 'cmd': 'super', 'enter': 'Return', 'return': 'Return',
    'tab': 'Tab', 'esc': 'Escape', 'escape': 'Escape', 'backspace': 'BackSpace', 'delete': 'Delete', 'del': 'Delete',
    'insert': 'Insert', 'up': 'Up', 'down': 'Down', 'left': 'Left', 'right': 'Right', 'home': 'Home', 'end': 'End',
    'pageup': 'Prior', 'pagedown': 'Next', 'printscreen': 'Print', 'volumeup': 'XF86AudioRaiseVolume',
    'volumedown': 'XF86AudioLowerVolume', 'mute': 'XF86AudioMute', 'playpause': 'XF86AudioPlay',
    'nexttrack': 'XF86AudioNext', 'prevtrack': 'XF86AudioPrev',
}


def press_keys(args):
    names = args['keys'].lower().replace(' ', '').split('+')
    known = {'ctrl', 'shift', 'alt', 'space'}
    for name in names:
        if name not in KEYS and name not in known and not re.fullmatch(r'[a-z0-9]|f([1-9]|1\d|2[0-4])', name):
            raise ValueError(f'Unknown key: {name}')
    run('xdotool', 'key', '+'.join(re.sub(r'^f(\d+)$', r'F\1', KEYS.get(name, name)) for name in names))
    return True


ROLES = {
    Atspi.Role.PUSH_BUTTON: 'Button', Atspi.Role.TOGGLE_BUTTON: 'Button', Atspi.Role.ENTRY: 'Edit',
    Atspi.Role.PASSWORD_TEXT: 'Edit', Atspi.Role.LINK: 'Hyperlink', Atspi.Role.MENU: 'MenuItem',
    Atspi.Role.MENU_ITEM: 'MenuItem', Atspi.Role.CHECK_MENU_ITEM: 'MenuItem', Atspi.Role.RADIO_MENU_ITEM: 'MenuItem',
    Atspi.Role.LIST_ITEM: 'ListItem', Atspi.Role.PAGE_TAB: 'TabItem', Atspi.Role.CHECK_BOX: 'CheckBox',
    Atspi.Role.RADIO_BUTTON: 'RadioButton', Atspi.Role.COMBO_BOX: 'ComboBox', Atspi.Role.TREE_ITEM: 'TreeItem',
    Atspi.Role.TABLE_CELL: 'ListItem', Atspi.Role.ICON: 'ListItem', Atspi.Role.DOCUMENT_WEB: 'Document',
}
TEXT_ROLES = {Atspi.Role.LABEL, Atspi.Role.PARAGRAPH, Atspi.Role.HEADING, Atspi.Role.TEXT, Atspi.Role.STATIC}


def children(node):
    for i in range(min(node.get_child_count(), 300)):
        child = node.get_child_at_index(i)
        if child:
            yield child


def front_window():
    for app in children(Atspi.get_desktop(0)):
        try:
            if app.get_process_id() == APP_PID:
                continue
            for window in children(app):
                if window.get_state_set().contains(Atspi.StateType.ACTIVE):
                    return window
        except GLib.Error:
            continue
    return None


def inner_origin():
    place = dict(line.split('=') for line in run('xdotool', 'getactivewindow', 'getwindowgeometry', '--shell').split())
    shadow = x_property(int(place['WINDOW']), '_GTK_FRAME_EXTENTS') or [0, 0, 0, 0]
    return int(place['X']) + shadow[0], int(place['Y']) + shadow[2]


def is_gtk4(window):
    app = window.get_application()
    return app.get_toolkit_name() == 'GTK' and (app.get_toolkit_version() or '').startswith('4')


def elements(args):
    name = subprocess.run(['xdotool', 'getactivewindow', 'getwindowname'], capture_output=True, text=True).stdout.strip()
    window = front_window()
    found = []
    in_window = bool(window) and is_gtk4(window)
    left, top = inner_origin() if in_window else (0, 0)
    coordinates = Atspi.CoordType.WINDOW if in_window else Atspi.CoordType.SCREEN
    waiting = [window] if window else []
    until = time.monotonic() + READ_SCREEN_SECONDS
    while waiting and len(found) < MAX_ELEMENTS and time.monotonic() < until:
        node = waiting.pop(0)
        try:
            states = node.get_state_set()
            if node is not window and not states.contains(Atspi.StateType.SHOWING):
                continue
            role, label = node.get_role(), node.get_name() or ''
            kind = ROLES.get(role) or ('Text' if args['withText'] and role in TEXT_ROLES else None)
            if role == Atspi.Role.TEXT and states.contains(Atspi.StateType.EDITABLE):
                kind = 'Edit'
            waiting.extend(children(node))
            if kind and (label or kind == 'Edit'):
                box = node.get_component_iface().get_extents(coordinates)
                if box.width > 1 and box.height > 1:
                    found.append({'name': label, 'type': kind, 'x': left + box.x + box.width // 2, 'y': top + box.y + box.height // 2})
        except (GLib.Error, AttributeError):
            continue
    return {'window': name or (window.get_name() if window else ''), 'elements': found}


recorders = {}


def microphones(_):
    listing = subprocess.run(['pactl', 'list', 'sources'], capture_output=True, text=True, env={**os.environ, 'LC_ALL': 'C'}).stdout
    pairs = re.findall(r'^\s*Name: (.+)\n\s*Description: (.+)$', listing, re.M)
    return [{'deviceId': name, 'label': label} for name, label in pairs if not name.endswith('.monitor')]


def stop_source(event):
    source = recorders.pop(event, None)
    if source:
        source.terminate()
    return True


def start_source(event, device):
    stop_source(event)
    command = ['parec', '--format=s16le', f'--rate={RATE}', '--channels=1', '--latency-msec=60']
    if device:
        command.append(f'--device={device}')
    mine = recorders[event] = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    started = threading.Event()

    def read():
        while chunk := mine.stdout.read(CHUNK_BYTES):
            started.set()
            if mine is recorders.get(event):
                send(event, base64.b64encode(chunk).decode())

    threading.Thread(target=read, daemon=True).start()
    if not started.wait(8):
        mine.kill()
        raise RuntimeError(mine.stderr.read().decode().strip() or 'no sound from this device')
    return True


def record(args):
    return start_source('audio', args['id'])


def stop_recording(_=None):
    return stop_source('audio')


def record_system(args):
    return start_source('system', '@DEFAULT_MONITOR@') if args['on'] else stop_source('system')


def volume(args):
    if args.get('percent') is not None:
        run('pactl', 'set-sink-volume', '@DEFAULT_SINK@', f"{max(0, min(100, int(args['percent'])))}%")
    return int(re.search(r'(\d+)%', run('pactl', 'get-sink-volume', '@DEFAULT_SINK@'))[1])


MEDIA_ACTIONS = {'play': 'Play', 'pause': 'Pause', 'next': 'Next', 'previous': 'Previous'}


def media(args):
    bus = Gio.bus_get_sync(Gio.BusType.SESSION)

    def ask(name, path, interface, method, parameters=None):
        return bus.call_sync(name, path, interface, method, parameters, None, Gio.DBusCallFlags.NONE, 3000).unpack()

    def describe(name):
        path, interface = '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player'
        values = ask(name, path, 'org.freedesktop.DBus.Properties', 'GetAll', GLib.Variant('(s)', (interface,)))[0]
        song = values.get('Metadata', {})
        return {'name': name, 'title': song.get('xesam:title', ''), 'artist': ', '.join(song.get('xesam:artist', [])),
                'album': song.get('xesam:album', ''), 'app': name.split('.')[3], 'playing': values.get('PlaybackStatus') == 'Playing'}

    names = ask('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames')[0]
    players = [describe(name) for name in names if name.startswith('org.mpris.MediaPlayer2.')]
    if not players:
        return None
    player = max(players, key=lambda found: found['playing'])
    if args['action'] in MEDIA_ACTIONS:
        ask(player['name'], '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', MEDIA_ACTIONS[args['action']])
        time.sleep(0.7)
        player = describe(player['name'])
    return player


def keyring():
    gi.require_version('Secret', '1')
    from gi.repository import Secret
    return Secret, Secret.Schema.new('io.github.newsoftworks.new', Secret.SchemaFlags.NONE, {'app': Secret.SchemaAttributeType.STRING})


IN_KEYRING = 'keyring'


def protect(args):
    Secret, schema = keyring()
    if not Secret.password_store_sync(schema, {'app': 'New'}, Secret.COLLECTION_DEFAULT, 'New', args['text'], None):
        raise RuntimeError('The keyring is not available')
    return IN_KEYRING


def unprotect(_):
    Secret, schema = keyring()
    text = Secret.password_lookup_sync(schema, {'app': 'New'}, None)
    if text is None:
        raise RuntimeError('The keys of New are not in the keyring')
    return text


def send_request(args):
    body = args['body'].encode() if args['body'] else None
    request = urllib.request.Request(args['url'], data=body, headers=args['headers'], method=args['method'])
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return {'status': response.status, 'body': response.read().decode(errors='replace')}
    except urllib.error.HTTPError as response:
        return {'status': response.code, 'body': response.read().decode(errors='replace')}


class WebServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    running = None
    answers = {}
    last_id = 0
    lock = threading.Lock()


class WebRequest(http.server.BaseHTTPRequestHandler):
    MAX_BODY, WAIT_SECONDS = 100000, 30
    timeout = 5

    def handle_any(self):
        length = int(self.headers.get('Content-Length') or 0)
        if not 0 <= length <= self.MAX_BODY:
            return
        body = self.rfile.read(length).decode(errors='replace')
        with WebServer.lock:
            WebServer.last_id += 1
            number = WebServer.last_id
            ready = WebServer.answers[number] = {'event': threading.Event(), 'status': 504, 'type': 'text/plain', 'body': ''}
        send('web', encode({'id': number, 'method': self.command, 'path': self.path, 'token': self.headers.get('X-New-Token', ''), 'body': body}))
        ready['event'].wait(self.WAIT_SECONDS)
        WebServer.answers.pop(number, None)
        reply = ready['body'].encode()
        self.send_response(ready['status'])
        for name, value in {'Content-Type': f"{ready['type']}; charset=utf-8", 'Content-Length': len(reply), 'Cache-Control': 'no-store',
                            'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Connection': 'close'}.items():
            self.send_header(name, str(value))
        self.end_headers()
        self.wfile.write(reply)

    do_GET = do_POST = handle_any

    def log_message(self, *_):
        pass


def own_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(('192.0.2.1', 9))
            return [probe.getsockname()[0]]
        except OSError:
            return []


def serve(args):
    if WebServer.running:
        WebServer.running.shutdown()
        WebServer.running.server_close()
        WebServer.running = None
    if not args['on']:
        return True
    WebServer.running = WebServer(('', args['port']), WebRequest)
    threading.Thread(target=WebServer.running.serve_forever, daemon=True).start()
    return own_address()


def answer_web(args):
    waiting = WebServer.answers.get(args['id'])
    if waiting:
        waiting.update(status=args['status'], type=args['type'], body=args['body'])
        waiting['event'].set()
    return True


def voice_list():
    rows = [line.split() for line in run('espeak-ng', '--voices').splitlines()[1:]]
    return [{'name': row[3].replace('_', ' '), 'lang': row[1], 'localService': True, 'default': row[1] == 'en-us'} for row in rows]


def voices(_):
    return voice_list()


def synthesize(args):
    language = next((v['lang'] for v in voice_list() if v['name'] == args['voice']), 'en-us')
    run('espeak-ng', '-v', language, '-s', '165', '-w', args['path'], '--stdin', text=args['text'])
    return True


player = Gst.ElementFactory.make('playbin')


def watch_player():
    bus = player.get_bus()
    while True:
        message = bus.timed_pop_filtered(Gst.CLOCK_TIME_NONE, Gst.MessageType.EOS | Gst.MessageType.ERROR)
        if message:
            player.set_state(Gst.State.NULL)
            send('ended')


def open_sound(args):
    player.set_state(Gst.State.NULL)
    player.set_property('uri', pathlib.Path(args['path']).as_uri())
    player.set_state(Gst.State.PAUSED)
    if player.get_state(10 * Gst.SECOND)[0] != Gst.StateChangeReturn.SUCCESS:
        raise RuntimeError('The sound could not be played')
    known, length = player.query_duration(Gst.Format.TIME)
    return {'duration': length / Gst.SECOND if known else 0}


def play_sound(args):
    player.set_state(Gst.State.PAUSED)
    player.get_state(5 * Gst.SECOND)
    if args['from'] > 0:
        player.seek_simple(Gst.Format.TIME, Gst.SeekFlags.FLUSH | Gst.SeekFlags.ACCURATE, int(args['from'] * Gst.SECOND))
    player.set_state(Gst.State.PLAYING)
    return True


def pause_sound(_):
    player.set_state(Gst.State.PAUSED)
    return True


def wait_for_page(args):
    body = args['page'].encode()
    until = time.monotonic() + args['seconds']
    with socket.create_server(('127.0.0.1', args['port'])) as server:
        while (left := until - time.monotonic()) > 0:
            server.settimeout(left)
            try:
                client, _ = server.accept()
                with client:
                    client.settimeout(2)
                    line = client.recv(8192).decode(errors='replace').split('\r\n')[0]
                    query = re.match(r'GET /\?(\S*(?:code|error)=\S*) ', line)
                    if not query:
                        continue
                    client.sendall(b'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: %d\r\nConnection: close\r\n\r\n' % len(body) + body)
                    return query[1]
            except OSError:
                continue
    return ''


def launch(args):
    target = args['target'].strip()
    if re.match(r'^[a-z][a-z0-9+.-]*:', target, re.I) or os.path.exists(os.path.expanduser(target)):
        subprocess.Popen(['xdg-open', os.path.expanduser(target)], start_new_session=True,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return f'Opened {target}'
    matches = [app for app in Gio.AppInfo.get_all() if app.should_show() and target.lower() in app.get_display_name().lower()]
    if not matches:
        return f'Could not find an app called {target}'
    app = min(matches, key=lambda found: len(found.get_display_name()))
    subprocess.Popen(['gtk-launch', app.get_id()], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return f'Opened {app.get_display_name()}'


hotkeys = None


def set_hotkeys(args):
    global hotkeys
    hotkeys = hotkeys or Hotkeys()
    return hotkeys.set(args)


ON_MAIN_THREAD = {'overlay': overlay, 'settings': settings, 'elements': elements, 'hotkeys': set_hotkeys, 'screenshot': screenshot}
ON_OWN_THREAD = {
    'cursor': cursor, 'move': move, 'click': click, 'scroll': scroll, 'type': type_text, 'keys': press_keys,
    'microphones': microphones, 'record': record, 'stopRecording': stop_recording, 'voices': voices, 'synthesize': synthesize,
    'openSound': open_sound, 'playSound': play_sound, 'pauseSound': pause_sound, 'waitForPage': wait_for_page, 'launch': launch,
    'fullscreen': fullscreen, 'recordSystem': record_system, 'volume': volume, 'media': media, 'protect': protect, 'unprotect': unprotect,
    'send': send_request, 'serve': serve, 'answer': answer_web,
}


def answer(action, number, args):
    try:
        send('ok', number, encode(action(args)))
    except Exception as problem:
        send('err', number, encode(str(problem)))
    return False


def unknown(command):
    def fail(_):
        raise ValueError(f'Unknown command: {command}')
    return fail


def read_requests(loop):
    for line in sys.stdin:
        number, command, payload = line.split(' ', 2)
        args = json.loads(base64.b64decode(payload))
        if command in ON_MAIN_THREAD:
            GLib.idle_add(answer, ON_MAIN_THREAD[command], number, args)
        else:
            action = ON_OWN_THREAD.get(command) or unknown(command)
            threading.Thread(target=answer, args=(action, number, args), daemon=True).start()
    for event in list(recorders):
        stop_source(event)
    loop.quit()


Gdk.Screen.get_default()
own_window = OwnWindow()
pid_file = pathlib.Path(__file__).with_name('helper.pid')
pid_file.write_text(str(os.getpid()))
main_loop = GLib.MainLoop()
GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGUSR1, lambda: send('reopen') or True)
threading.Thread(target=watch_player, daemon=True).start()
threading.Thread(target=read_requests, args=(main_loop,), daemon=True).start()
main_loop.run()
pid_file.unlink(missing_ok=True)
