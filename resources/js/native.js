import { readAsset } from './files.js';
import { base64ToBytes, bytesToBase64, dataFolder, isMac, isWindows, psString, shString } from './platform.js';

const WINDOWS = {
  overlay: {},
  settings: { width: 560, height: 760 },
  prompt: { width: 560, height: 72, atBottom: true },
};
const WINDOWS_HELPER = ['Output.cs', 'Window.cs', 'Input.cs', 'Keyboard.cs', 'Sound.cs', 'Web.cs', 'main.ps1'];
const ANSWER_TIMEOUT_MS = 20000;
const SLOW_ANSWER_MS = 120000;

let helper = null;
let nextId = 1;
const pending = new Map();
const handlers = new Map();

export const onHelperEvent = (name, handler) => handlers.set(name, handler);
export const onReopen = (handler) => onHelperEvent('reopen', handler);
const onValue = (name) => (handler) => onHelperEvent(name, (payload) => handler(fromBase64(payload)));
export const onHotkey = onValue('hotkey');
export const onUserAction = onValue('action');
export const onWebRequest = onValue('web');

async function helperCommand() {
  const title = await Neutralino.window.getTitle();
  if (isMac) return `exec ${shString(`${NL_PATH}/new-helper`)} ${NL_PID}`;

  if (isWindows) {
    const folder = `${await Neutralino.os.getPath('temp')}\\new-helper`;
    await Neutralino.filesystem.createDirectory(folder).catch(() => {});
    await Promise.all(WINDOWS_HELPER.map((name) => unpack(`/helpers/windows/${name}`, `${folder}\\${name}`)));
    const vars = `$AppPid=${NL_PID}; $Title='${title}'; $Folder=${psString(folder)}; `;
    return `powershell -NoProfile -NonInteractive -Command "${vars}iex ([IO.File]::ReadAllText($Folder + '\\main.ps1'))"`;
  }
  const path = `${await dataFolder()}/helper.py`;
  await unpack('/helpers/linux.py', path);
  return `exec python3 ${shString(path)} ${NL_PID} ${shString(title)}`;
}

async function unpack(source, target) {
  await Neutralino.filesystem.writeFile(target, await readAsset(source));
}

function startHelper() {
  helper ??= (async () => {
    if (!isWindows) await Neutralino.window.show();
    const process = await Neutralino.os.spawnProcess(await helperCommand());
    let partial = '';
    let complaints = '';
    Neutralino.events.on('spawnedProcess', ({ detail }) => {
      if (detail.id !== process.id) return;
      if (detail.action === 'stdErr') complaints = (complaints + detail.data).slice(-2000);
      if (detail.action === 'exit') helperStopped(complaints);
      if (detail.action !== 'stdOut') return;

      const lines = (partial + detail.data).split(/\r?\n/);
      partial = lines.pop();
      for (const line of lines) handleLine(line);
    });
    return process.id;
  })();
  return helper;
}

function helperStopped(reason) {
  for (const { reject } of pending.values()) reject(new Error(`New's helper stopped. ${reason}`));
  pending.clear();
}

function handleLine(line) {
  const [status, id, payload = ''] = line.split(' ');
  if (status !== 'ok' && status !== 'err') return handlers.get(status)?.(id);
  const request = pending.get(Number(id));
  if (!request) return;
  pending.delete(Number(id));
  const value = fromBase64(payload);
  if (status === 'ok') request.resolve(value);
  else request.reject(new Error(value));
}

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
  const size = WINDOWS[mode];
  const result = await call(mode === 'overlay' ? 'overlay' : 'settings', { screen: onScreen, ...size });
  if (isMac && mode !== 'overlay') await placeWindow(result, size);
  if (mode === 'overlay') screen = result;
}

export async function resizeWindow(width, height) {
  await Neutralino.window.setSize({ width, height });
  await Neutralino.window.setBorderless(true);
}

const BOTTOM_GAP = 28;

async function placeWindow({ work: [left, top, right, bottom] }, size) {
  const width = Math.min(size.width, right - left);
  const height = Math.min(size.height, bottom - top);
  const fromTop = size.atBottom ? bottom - top - height - BOTTOM_GAP : (bottom - top - height) / 2;
  await Neutralino.window.setAlwaysOnTop(Boolean(size.atBottom));
  await resizeWindow(width, height);
  await Neutralino.window.move(Math.round(left + (right - left - width) / 2), Math.round(top + fromTop));
}

export const getScreen = () => screen;

export const cursorPosition = () => call('cursor');
export const moveMouse = (x, y, ms = 350) => call('move', { x, y, ms });
export const click = (button = 'left', count = 1) => call('click', { button, count });
export const scroll = (notches) => call('scroll', { notches });
export const typeText = (text, msPerKey = 12) => call('type', { text, msPerKey }, text.length * (msPerKey + 16));
export const pressKeys = (keys) => call('keys', { keys });
export const screenElements = (withText = false) => call('elements', { withText });

export const screenPicture = (maxWidth = 1280) => call('screenshot', { maxWidth });
export const isFullScreen = () => call('fullscreen');

export const registerHotkeys = (shortcuts) => call('hotkeys', { names: Object.keys(shortcuts), combos: Object.values(shortcuts) });
export const watchUserActions = (on) => call('watchActions', { on });
export const controlMedia = (action) => call('media', { action });
export const setVolume = (percent) => call('volume', { percent });
export const recordSystemSound = (on) => call('recordSystem', { on });

export const protect = (text) => call('protect', { text });
export const unprotect = (text) => call('unprotect', { text });

export const sendRequest = ({ method = 'GET', url, headers = {}, body = '' }) => call('send', { method, url, headers, body });
export const startWebServer = (port) => call('serve', { on: true, port });
export const stopWebServer = () => call('serve', { on: false });
export const answerWebRequest = (answer) => call('answer', answer);

export const microphones = () => call('microphones');
export const startMicrophone = (id) => call('record', { id }, SLOW_ANSWER_MS);
export const stopMicrophone = () => call('stopRecording');
export const localVoices = () => call('voices');
export const synthesizeLocally = (text, voice, path) => call('synthesize', { text, voice, path }, SLOW_ANSWER_MS);
export const openSound = (path) => call('openSound', { path });
export const playSound = (from) => call('playSound', { from });
export const pauseSound = () => call('pauseSound');
export const waitForPage = (port, page, seconds) => call('waitForPage', { port, page, seconds }, seconds * 1000);
export const launchApp = (target) => call('launch', { target });

const toBase64 = (value) => bytesToBase64(new TextEncoder().encode(JSON.stringify(value)));

function fromBase64(text) {
  const json = new TextDecoder().decode(base64ToBytes(text));
  return json ? JSON.parse(json) : null;
}
