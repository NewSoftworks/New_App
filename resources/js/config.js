import { completeBubble } from './bubble-styles.js';
import { protect, unprotect } from './native.js';
import { dataFolder, isMac, isWindows } from './platform.js';
import { DEFAULT_WAKE_PHRASES } from './wakeword.js';

const MAIN_KEYS = isMac ? 'ctrl+cmd' : 'ctrl+alt';

const DEFAULT_SETTINGS = Object.freeze({
  configured: false,
  name: '',
  wakePhrases: DEFAULT_WAKE_PHRASES,
  onlyMyVoice: false,
  voiceprint: [],
  askFirst: true,
  city: '',
  permissions: {
    commands: true, files: true, apps: true, mouse: true, screen: true, clipboard: true, web: true,
    youtube: true, calendar: true, email: true, home: true,
  },
  shortcuts: { wake: `${MAIN_KEYS}+n`, type: `${MAIN_KEYS}+t`, dictate: `${MAIN_KEYS}+d`, selection: `${MAIN_KEYS}+x` },
  interrupt: isWindows,
  pace: 'normal',
  light: navigator.hardwareConcurrency <= 4,
  gameMode: 'auto',
  offline: false,
  updates: true,
  bubble: completeBubble(),
  team: [],
  memory: [],
  routines: [],
  watches: [],
  plugins: {},
  brief: { time: '', topics: '' },
  remote: { on: false, token: '' },
  obs: { address: '127.0.0.1:4455', password: '' },
  home: { url: '', token: '' },
  google: { clientId: '', clientSecret: '', refreshToken: '', channel: '', mail: false },
  greet: true,
  mic: { id: 'default', label: '' },
  voice: {
    provider: 'windows',
    windowsVoice: '',
    elevenKey: '',
    elevenVoiceId: '',
    fishKey: '',
    fishVoiceId: '',
  },
  ai: {
    provider: 'groq',
    speech: 'auto',
    customUrl: '',
    keys: {},
    models: {},
  },
});

const SECRETS = [
  ['ai', 'keys'], ['voice', 'elevenKey'], ['voice', 'fishKey'], ['google', 'clientSecret'], ['google', 'refreshToken'],
  ['obs', 'password'], ['home', 'token'], ['remote', 'token'],
];

const path = async () => `${await dataFolder()}/config.json`;

let config = { settings: DEFAULT_SETTINGS, history: [] };
let sealed = { plain: '', text: '' };
let pendingWrite = Promise.resolve();

export async function loadConfig() {
  await Neutralino.filesystem.createDirectory(await dataFolder()).catch(() => {});
  const file = await readFile();
  const saved = file ?? { settings: await readLegacyStorage() };
  const settings = withDefaults(saved.settings ?? {});
  if (saved.secrets) await unlock(settings, saved.secrets);
  config = { settings, history: saved.history ?? [] };
  if (!file || !saved.secrets) await write();
}

export const getSavedSettings = () => config.settings;
export const getHistory = () => config.history;

export function getSettings() {
  const { settings } = config;
  if (!settings.offline) return settings;
  return {
    ...settings,
    ai: { ...settings.ai, provider: 'ollama', speech: 'local' },
    voice: { ...settings.voice, provider: 'windows' },
  };
}

export function updateSettings(changes) {
  config.settings = { ...config.settings, ...changes };
  return write();
}

export function saveHistory(history) {
  config.history = history;
  return write();
}

function write() {
  pendingWrite = pendingWrite
    .then(async () => Neutralino.filesystem.writeFile(await path(), JSON.stringify(await lock(config), null, 2)))
    .catch((err) => logError('config', err));
  return pendingWrite;
}

async function lock({ settings, history }) {
  const open = structuredClone(settings);
  const secrets = SECRETS.map(([group, field]) => open[group][field]);
  const plain = JSON.stringify(secrets);
  const empty = secrets.every((secret) => (typeof secret === 'string' ? !secret : !Object.values(secret).some(Boolean)));
  if (plain !== sealed.plain && !(empty && sealed.unreadable)) {
    try {
      sealed = { plain, text: await protect(plain) };
    } catch (err) {
      logError('secrets', err);
      return { settings, history };
    }
  }
  for (const [group, field] of SECRETS) open[group][field] = typeof open[group][field] === 'string' ? '' : {};
  return { settings: open, secrets: sealed.text, history };
}

async function unlock(settings, text) {
  try {
    const plain = await unprotect(text);
    const secrets = JSON.parse(plain);
    SECRETS.forEach(([group, field], i) => (settings[group][field] = secrets[i]));
    sealed = { plain, text };
  } catch (err) {
    sealed = { plain: '', text, unreadable: true };
    logError('secrets', err);
  }
}

async function readFile() {
  let text;
  try {
    text = await Neutralino.filesystem.readFile(await path());
  } catch {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    await Neutralino.filesystem.writeFile(`${await path()}.broken`, text);
    return null;
  }
}

async function readLegacyStorage() {
  try {
    return JSON.parse(await Neutralino.storage.getData('settings'));
  } catch {
    return {};
  }
}

const isGroup = (value) => value && typeof value === 'object' && !Array.isArray(value);

function merge(defaults, saved = {}) {
  const result = { ...defaults, ...saved };
  for (const [name, value] of Object.entries(defaults)) {
    if (isGroup(value)) result[name] = merge(value, isGroup(saved[name]) ? saved[name] : {});
  }
  return result;
}

const withDefaults = (saved) => ({ ...merge(DEFAULT_SETTINGS, saved), bubble: completeBubble(saved.bubble) });

export async function logError(where, err) {
  const detail = err?.stack || (typeof err === 'object' ? JSON.stringify(err) : String(err));
  const line = `${new Date().toISOString()} [${where}] ${detail}\n`;
  return Neutralino.filesystem.appendFile(`${await dataFolder()}/log.txt`, line).catch(() => {});
}
