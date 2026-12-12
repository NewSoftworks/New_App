import { placeOverlay } from './bubble.js';
import { getSettings, loadConfig, logError, saveSettings } from './config.js';
import { WakeWordListener, parsePhrases } from './wakeword.js';
import { converse } from './assistant.js';
import { runSetup } from './setup.js';
import { createTray } from './tray.js';
import { onReopen, setWindowMode } from './native.js';
import { translatePage } from './i18n.js';
import { homeFolder, isWindows, platform } from './platform.js';

const listener = new WakeWordListener();
let accountName;
const userName = () => getSettings().name || accountName;
let inSettings = false;
let talking = false;

async function showOverlay() {
  document.body.dataset.mode = 'overlay';
  await Neutralino.window.unsetDraggableRegion('drag').catch(() => {});
  await placeOverlay();
}

async function openSettings() {
  if (inSettings) return Neutralino.window.focus();
  inSettings = true;

  document.body.dataset.mode = 'settings';
  await setWindowMode('settings');
  await Neutralino.window.setDraggableRegion('drag');
  await Neutralino.window.focus();

  const saved = await runSetup({ listener, userName: accountName });
  if (saved) await saveSettings(saved);
  await startListening();

  inSettings = false;
  await showOverlay();
}

async function startListening() {
  const settings = getSettings();
  try {
    await listener.start(settings.mic, parsePhrases(settings.wakePhrases));
  } catch (err) {
    logError('microphone', err);
    await openSettings();
  }
}

async function onWake() {
  if (inSettings || talking) return;
  if (!getSettings().configured) return openSettings();
  talking = true;
  try {
    await converse({ listener, userName: userName(), homeFolder: await homeFolder() });
  } finally {
    talking = false;
  }
}

async function getUserName() {
  const name = (await homeFolder()).split(/[\\/]/).filter(Boolean).pop() ?? '';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

async function start() {
  await createTray({ settings: openSettings, quit: () => Neutralino.app.exit() });
  onReopen(openSettings);
  listener.addEventListener('wake', onWake);

  [, accountName] = await Promise.all([loadConfig(), getUserName()]);
  await showOverlay();

  if (getSettings().configured) await startListening();
  else await openSettings();
}

translatePage();
document.documentElement.toggleAttribute('data-rounded', !isWindows);
for (const label of document.querySelectorAll('[data-local-voice]')) label.textContent = platform.localVoice;
Neutralino.init();
Neutralino.events.on('ready', () => start().catch((err) => logError('start', err)));
addEventListener('unhandledrejection', (e) => logError('unhandled', e.reason));
