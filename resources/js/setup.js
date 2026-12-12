import { getSavedSettings, getSettings } from './config.js';
import { t } from './i18n.js';
import { setupAi } from './settings/ai.js';
import { setupBubble } from './settings/bubble.js';
import { setupConnections } from './settings/connections.js';
import { $, oneOf } from './settings/fields.js';
import { setupGoogle } from './settings/google.js';
import { setupListening } from './settings/listening.js';
import { setupPlugins } from './settings/plugins.js';
import { setupRoutines } from './settings/routines.js';
import { setupShortcuts } from './settings/shortcuts.js';
import { setupTeam } from './settings/team.js';
import { setupVoice } from './settings/voice.js';
import { speak } from './speech.js';

const SWITCHES = { 'ask-first': 'askFirst', interrupt: 'interrupt', greet: 'greet', updates: 'updates' };

const status = (text) => ($('setup-status').textContent = text);

export async function runSetup({ listener, userName, person }) {
  const settings = getSavedSettings();
  const welcome = !settings.configured;
  const closing = new AbortController();
  const { signal } = closing;

  $('setup').classList.toggle('welcome', welcome);
  $('tabs').hidden = welcome;
  $('setup-title').textContent = t(welcome ? 'welcome' : 'settings');
  $('setup-save').textContent = t(welcome ? 'start' : 'save');
  $('setup').scrollTop = 0;
  showTab(welcome ? '' : 'general');

  const voice = await setupVoice(settings, () => team?.refresh());
  const team = setupTeam(settings.team, voice);
  const listening = await setupListening({ settings, listener, status, signal });
  const parts = [
    setupGeneral(settings, userName),
    listening,
    setupShortcuts(settings),
    setupAi(settings),
    voice,
    team,
    setupBubble(settings),
    setupRoutines(settings),
    setupConnections(settings, { person }),
  ];
  setupGoogle();
  setupPlugins();

  $('voice-test').onclick = () =>
    busy(() => speak(t('hello', { name: $('user-name').value.trim() || userName }), voice.current())).catch((err) => status(err.message));

  const changes = await new Promise((resolve) => {
    const cancel = () => resolve(null);
    $('setup-save').onclick = async () => {
      const problem = await firstProblem(parts);
      if (problem) return askFor(problem);
      resolve({ configured: true, ...Object.assign({}, ...parts.map((part) => part.read())) });
    };
    $('close').onclick = cancel;
    addEventListener('keydown', (e) => e.key === 'Escape' && cancel(), { signal });
    Neutralino.events.on('windowClose', cancel);
    signal.addEventListener('abort', () => Neutralino.events.off('windowClose', cancel));
  });

  closing.abort();
  $('setup-save').onclick = $('close').onclick = $('voice-test').onclick = null;
  for (const row of document.querySelectorAll('.missing')) row.classList.remove('missing');
  status('');
  return changes;
}

function setupGeneral(settings, userName) {
  const name = $('user-name');
  const permissions = [...document.querySelectorAll('[data-permission]')];
  name.value = settings.name || userName;
  name.placeholder = userName;
  $('city').value = settings.city;
  $('memory').value = settings.memory.join('\n');
  for (const [id, field] of Object.entries(SWITCHES)) $(id).checked = settings[field];
  for (const input of permissions) input.checked = settings.permissions[input.dataset.permission];
  const pace = oneOf('pace', settings.pace);

  return {
    read: () => ({
      name: name.value.trim() === userName ? '' : name.value.trim(),
      city: $('city').value.trim(),
      memory: $('memory').value.split('\n').map((fact) => fact.trim()).filter(Boolean),
      pace: pace(),
      permissions: { ...getSettings().permissions, ...Object.fromEntries(permissions.map((input) => [input.dataset.permission, input.checked])) },
      ...Object.fromEntries(Object.entries(SWITCHES).map(([id, field]) => [field, $(id).checked])),
    }),
  };
}

function showTab(chosen) {
  for (const tab of document.querySelectorAll('[data-tab]')) tab.hidden = Boolean(chosen) && tab.dataset.tab !== chosen;
  for (const radio of document.querySelectorAll('input[name="tab"]')) {
    radio.checked = radio.value === chosen;
    radio.onchange = () => {
      showTab(radio.value);
      $('setup').scrollTop = 0;
    };
  }
}

async function firstProblem(parts) {
  for (const part of parts) {
    const problem = await part.problem?.();
    if (problem) return problem;
  }
  return null;
}

function askFor({ input, text }) {
  const row = input.closest('.row');
  const { tab } = input.closest('[data-tab]').dataset;
  if (!$('tabs').hidden) showTab(tab);
  row.classList.add('missing');
  input.addEventListener('input', () => row.classList.remove('missing'), { once: true });
  row.scrollIntoView({ block: 'center' });
  input.focus();
  status(text ?? t('fillThis', { field: row.querySelector('span').textContent }));
}

async function busy(action) {
  const buttons = [$('voice-test'), $('setup-save')];
  for (const button of buttons) button.disabled = true;
  try {
    return await action();
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}
