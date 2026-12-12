import { completeBubble } from './bubble-styles.js';
import { dataFolder, isWindows } from './platform.js';
import { DEFAULT_WAKE_PHRASES } from './wakeword.js';

const DEFAULT_SETTINGS = Object.freeze({
  configured: false,
  name: '',
  wakePhrases: DEFAULT_WAKE_PHRASES,
  askFirst: true,
  city: '',
  permissions: { commands: true, files: true, apps: true, mouse: true, clipboard: true, web: true, youtube: true, calendar: true },
  interrupt: isWindows,
  pace: 'normal',
  light: navigator.hardwareConcurrency <= 4,
  bubble: completeBubble(),
  team: [],
  google: { clientId: '', clientSecret: '', refreshToken: '', channel: '' },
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
    keys: { groq: '', openai: '' },
    models: { groq: '', openai: '' },
  },
});

const path = async () => `${await dataFolder()}/config.json`;

let config = { settings: DEFAULT_SETTINGS, history: [] };
let pendingWrite = Promise.resolve();

export async function loadConfig() {
  await Neutralino.filesystem.createDirectory(await dataFolder()).catch(() => {});
  const file = await readFile();
  const saved = file ?? { settings: await readLegacyStorage() };
  config = { settings: withDefaults(saved.settings ?? {}), history: saved.history ?? [] };
  if (!file) await write();
  return config;
}

export const getSettings = () => config.settings;
export const getHistory = () => config.history;

export function saveSettings(settings) {
  config.settings = settings;
  return write();
}

export function saveHistory(history) {
  config.history = history;
  return write();
}

function write() {
  pendingWrite = pendingWrite.then(async () => Neutralino.filesystem.writeFile(await path(), JSON.stringify(config, null, 2)));
  return pendingWrite;
}

async function readFile() {
  try {
    return JSON.parse(await Neutralino.filesystem.readFile(await path()));
  } catch {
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

function withDefaults(saved) {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    voice: { ...DEFAULT_SETTINGS.voice, ...saved.voice },
    permissions: { ...DEFAULT_SETTINGS.permissions, ...saved.permissions },
    bubble: completeBubble(saved.bubble),
    google: { ...DEFAULT_SETTINGS.google, ...saved.google },
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...saved.ai,
      keys: { ...DEFAULT_SETTINGS.ai.keys, ...saved.ai?.keys },
      models: { ...DEFAULT_SETTINGS.ai.models, ...saved.ai?.models },
    },
  };
}

export async function logError(where, err) {
  const detail = err?.stack || (typeof err === 'object' ? JSON.stringify(err) : String(err));
  const line = `${new Date().toISOString()} [${where}] ${detail}\n`;
  return Neutralino.filesystem.appendFile(`${await dataFolder()}/log.txt`, line).catch(() => {});
}
