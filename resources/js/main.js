import { isBusy, occupy, whenFree } from './activity.js';
import { converse, withOverlay } from './assistant.js';
import { placeOverlay } from './bubble.js';
import { getSettings, loadConfig, logError, updateSettings } from './config.js';
import { askConsent } from './consent.js';
import { startClock } from './features/clock.js';
import { dictate } from './features/dictation.js';
import { loadPlugins } from './features/plugins.js';
import { startRemote, stopRemote } from './features/remote.js';
import { readSelection, withSelection } from './features/selection.js';
import { RELEASES_PAGE, installUpdate } from './features/updater.js';
import { isMyVoice } from './features/voiceprint.js';
import { t, translatePage } from './i18n.js';
import { onHotkey, onReopen, registerHotkeys, setWindowMode } from './native.js';
import { showOverlay } from './overlay.js';
import { homeFolder, isWindows, platform } from './platform.js';
import { runSetup } from './setup.js';
import { openApp } from './system.js';
import { createTray } from './tray.js';
import { askInWriting } from './type-box.js';
import { WakeWordListener, parsePhrases } from './wakeword.js';

const listener = new WakeWordListener();
let accountName;

const person = async () => ({ userName: getSettings().name || accountName, homeFolder: await homeFolder() });
const talk = async (options) => converse({ listener, ...(await person()), ...options });

async function showBubble() {
  document.body.dataset.mode = 'overlay';
  await Neutralino.window.unsetDraggableRegion('drag').catch(() => {});
  await placeOverlay();
}

let inSettings = false;

const openSettings = () => (inSettings ? Neutralino.window.focus() : whenFree(showSettings));

async function showSettings() {
  inSettings = true;
  try {
    await registerHotkeys({});
    document.body.dataset.mode = 'settings';
    await setWindowMode('settings');
    await Neutralino.window.setDraggableRegion('drag');
    await Neutralino.window.focus();

    const changes = await runSetup({ listener, userName: accountName, person });
    if (changes) await updateSettings(changes);
    await startListening();
  } finally {
    inSettings = false;
    await showBubble();
    await useShortcuts();
  }
}

async function startListening() {
  const { mic, wakePhrases } = getSettings();
  try {
    await listener.start(mic, parsePhrases(wakePhrases));
  } catch (err) {
    logError('microphone', err);
    if (!inSettings) openSettings();
  }
}

async function useShortcuts() {
  const { configured, shortcuts } = getSettings();
  if (!configured) return;
  const chosen = Object.entries(shortcuts).filter(([, combo]) => combo);
  await registerHotkeys(Object.fromEntries(chosen)).catch((err) => logError('shortcuts', err));
}

async function onWake() {
  if (isBusy()) return;
  if (!getSettings().configured) return openSettings();
  if (await isMyVoice(listener)) await occupy(() => talk());
}

const SHORTCUTS = {
  wake: () => (isBusy() ? listener.dispatchEvent(new Event('wake')) : occupy(() => talk())),
  type: () =>
    occupy(async () => {
      const question = await askInWriting();
      await showBubble();
      if (question) await talk({ question });
    }),
  dictate: () => (isBusy() ? listener.dispatchEvent(new Event('wake')) : occupy(() => withOverlay(listener, dictate))),
  selection: () =>
    occupy(async () => {
      const text = await readSelection();
      await (text ? talk({ greeting: t('askSelection'), describe: onlyFirst(withSelection(text)) }) : talk({ greeting: t('noSelection') }));
    }),
};

function onlyFirst(describe) {
  let used = false;
  return (question) => {
    if (used) return question;
    used = true;
    return describe(question);
  };
}

const announce = (text) => whenFree(() => withOverlay(listener, ({ say }) => say(text, { interruptible: false })));

async function update(version) {
  await whenFree(() =>
    withOverlay(listener, async ({ signal, step, say }) => {
      const { voice, ai } = getSettings();
      const agreed = await step(askConsent({ action: t('actUpdate', { version }), detail: RELEASES_PAGE }, { listener, voice, ai, signal }));
      if (!agreed) return;
      showOverlay('thinking', t('updating'));
      if (!(await step(installUpdate(version)))) {
        await openApp(RELEASES_PAGE);
        return;
      }
      await say(t('updated'), { interruptible: false });
      await quit();
    }),
  );
}

async function quit() {
  if (isWindows) await Neutralino.window.hide();
  await Neutralino.app.exit();
}

async function getAccountName() {
  const name = (await homeFolder()).split(/[\\/]/).filter(Boolean).pop() ?? '';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

async function start() {
  await createTray({ settings: openSettings, quit });
  onReopen(openSettings);
  onHotkey((name) => SHORTCUTS[name]?.());
  listener.addEventListener('wake', onWake);

  [, accountName] = await Promise.all([loadConfig(), getAccountName()]);
  await showBubble();
  await loadPlugins();

  if (getSettings().configured) await Promise.all([startListening(), useShortcuts()]);
  else await openSettings();

  if (getSettings().remote.on) await startRemote(person).catch((err) => logError('remote', err));
  else await stopRemote();
  startClock({ announce, converse: (options) => whenFree(() => talk(options)), offerUpdate: update });
}

translatePage();
document.documentElement.toggleAttribute('data-rounded', !isWindows);
for (const label of document.querySelectorAll('[data-local-voice]')) label.textContent = platform.localVoice;
Neutralino.init();
Neutralino.events.on('ready', () => start().catch((err) => logError('start', err)));
addEventListener('unhandledrejection', (e) => logError('unhandled', e.reason));
