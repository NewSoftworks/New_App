import { base64ToBytes, bytesToBase64, dataFolder, isMac, isWindows, shString } from './platform.js';

const SETTINGS_SIZE = { width: 560, height: 760 };
const ANSWER_TIMEOUT_MS = 20000;
const SLOW_ANSWER_MS = 120000;

let helper = null;
let nextId = 1;
const pending = new Map();
const handlers = new Map();

export const onHelperEvent = (name, handler) => handlers.set(name, handler);
export const onReopen = (handler) => onHelperEvent('reopen', handler);

async function helperCommand() {
  const title = await Neutralino.window.getTitle();
  const { width, height } = SETTINGS_SIZE;
  if (isMac) return `exec ${shString(`${NL_PATH}/new-helper`)} ${NL_PID}`;

  const script = await (await fetch(isWindows ? '/helpers/windows.ps1' : '/helpers/linux.py')).text();
  if (isWindows) {
    const path = `${await Neutralino.os.getPath('temp')}\\hey-new-window.ps1`;
    await Neutralino.filesystem.writeFile(path, script);
    const vars = `$AppPid=${NL_PID}; $Title='${title}'; $SettingsWidth=${width}; $SettingsHeight=${height}; `;
    return `powershell -NoProfile -NonInteractive -Command "${vars}iex ([IO.File]::ReadAllText('${path}'))"`;
  }
  const path = `${await dataFolder()}/helper.py`;
  await Neutralino.filesystem.writeFile(path, script);
  return `exec python3 ${shString(path)} ${NL_PID} ${shString(title)} ${width} ${height}`;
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
  const result = await call(mode, { screen: onScreen });
  if (isMac && mode === 'settings') await placeSettings(result);
  if (mode === 'overlay') screen = result;
}

export async function resizeWindow(width, height) {
  await Neutralino.window.setSize({ width, height });
  await Neutralino.window.setBorderless(true);
}

async function placeSettings({ work: [left, top, right, bottom] }) {
  const width = Math.min(SETTINGS_SIZE.width, right - left);
  const height = Math.min(SETTINGS_SIZE.height, bottom - top);
  await Neutralino.window.setAlwaysOnTop(false);
  await resizeWindow(width, height);
  await Neutralino.window.move(Math.round(left + (right - left - width) / 2), Math.round(top + (bottom - top - height) / 2));
}

export const getScreen = () => screen;

export const cursorPosition = () => call('cursor');
export const moveMouse = (x, y, ms = 350) => call('move', { x, y, ms });
export const click = (button = 'left', count = 1) => call('click', { button, count });
export const scroll = (notches) => call('scroll', { notches });
export const typeText = (text, msPerKey = 12) => call('type', { text, msPerKey }, text.length * (msPerKey + 16));
export const pressKeys = (keys) => call('keys', { keys });
export const screenElements = (withText = false) => call('elements', { withText });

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
