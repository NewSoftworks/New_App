import base64
import ctypes
import json
import os
import pathlib
import re
import signal
import socket
import subprocess
import sys
import threading
import time

os.environ['GDK_BACKEND'] = 'x11'
import gi

gi.require_version('Gdk', '3.0')
gi.require_version('Atspi', '2.0')
gi.require_version('Gst', '1.0')
from gi.repository import Atspi, Gdk, Gio, GLib, Gst

APP_PID = int(sys.argv[1])
TITLE = sys.argv[2]
SETTINGS_SIZE = (int(sys.argv[3]), int(sys.argv[4]))
RATE = 16000
CHUNK_BYTES = 2720
MAX_ELEMENTS = 400
READ_SCREEN_SECONDS = 4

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


def settings(_):
    area, scale = monitors()[0].get_workarea(), monitors()[0].get_scale_factor()
    width, height = min(SETTINGS_SIZE[0], area.width), min(SETTINGS_SIZE[1], area.height)
    left, top = area.x + (area.width - width) // 2, area.y + (area.height - height) // 2
    window = own_window.find()
    window.set_states(False, *OVERLAY_STATES)
    window.take_input(True)
    window.place(left * scale, top * scale, (left + width) * scale, (top + height) * scale)
    window.finish()
    subprocess.run(['xdotool', 'windowactivate', str(window.id)], capture_output=True)
    return True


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
    from_parent = bool(window) and is_gtk4(window)
    waiting = [(window, *(inner_origin() if from_parent else (0, 0)))] if window else []
    until = time.monotonic() + READ_SCREEN_SECONDS
    while waiting and len(found) < MAX_ELEMENTS and time.monotonic() < until:
        node, left, top = waiting.pop(0)
        try:
            states = node.get_state_set()
            if node is not window and not states.contains(Atspi.StateType.SHOWING):
                continue
            role, label = node.get_role(), node.get_name() or ''
            kind = ROLES.get(role) or ('Text' if args['withText'] and role in TEXT_ROLES else None)
            if role == Atspi.Role.TEXT and states.contains(Atspi.StateType.EDITABLE):
                kind = 'Edit'
            component = node.get_component_iface()
            box = component.get_extents(Atspi.CoordType.SCREEN) if component else None
            x, y = (left + box.x, top + box.y) if box else (left, top)
            if box and kind and (label or kind == 'Edit') and box.width > 1 and box.height > 1:
                found.append({'name': label, 'type': kind, 'x': x + box.width // 2, 'y': y + box.height // 2})
            origin = (x, y) if from_parent and node is not window else (left, top)
            waiting.extend((child, *origin) for child in children(node))
        except (GLib.Error, AttributeError):
            continue
    return {'window': name or (window.get_name() if window else ''), 'elements': found}


recorder = None


def microphones(_):
    listing = subprocess.run(['pactl', 'list', 'sources'], capture_output=True, text=True, env={**os.environ, 'LC_ALL': 'C'}).stdout
    pairs = re.findall(r'^\s*Name: (.+)\n\s*Description: (.+)$', listing, re.M)
    return [{'deviceId': name, 'label': label} for name, label in pairs if not name.endswith('.monitor')]


def stop_recording(_=None):
    global recorder
    if recorder:
        recorder.terminate()
        recorder = None
    return True


def record(args):
    global recorder
    stop_recording()
    command = ['parec', '--format=s16le', f'--rate={RATE}', '--channels=1', '--latency-msec=60']
    if args['id']:
        command.append(f"--device={args['id']}")
    mine = recorder = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    started = threading.Event()

    def read():
        while chunk := mine.stdout.read(CHUNK_BYTES):
            started.set()
            if mine is recorder:
                send('audio', base64.b64encode(chunk).decode())

    threading.Thread(target=read, daemon=True).start()
    if not started.wait(8):
        mine.kill()
        raise RuntimeError(mine.stderr.read().decode().strip() or 'no sound from the microphone')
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


ON_MAIN_THREAD = {'overlay': overlay, 'settings': settings, 'elements': elements}
ON_OWN_THREAD = {
    'cursor': cursor, 'move': move, 'click': click, 'scroll': scroll, 'type': type_text, 'keys': press_keys,
    'microphones': microphones, 'record': record, 'stopRecording': stop_recording, 'voices': voices, 'synthesize': synthesize,
    'openSound': open_sound, 'playSound': play_sound, 'pauseSound': pause_sound, 'waitForPage': wait_for_page, 'launch': launch,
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
    stop_recording()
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
