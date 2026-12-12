import { getSettings } from '../config.js';
import { describeSteps } from '../computer.js';
import { t } from '../i18n.js';
import { onUserAction, watchUserActions } from '../native.js';
import { showOverlay } from '../overlay.js';
import { saveRoutine } from './routines.js';

const MAX_MINUTES = 10;
const KEY_NAMES = {
  return: 'enter', back: 'backspace', next: 'pagedown', prior: 'pageup', capital: '', apps: '', lwin: 'win', rwin: 'win',
  snapshot: 'printscreen',
};
const MODIFIER = /^([lr]?(control|shift|menu|win)(key)?|capital|numlock|packet)$/;

export async function learnByWatching({ name }, { listener, signal }) {
  const actions = [];
  const finished = new Promise((resolve) => {
    listener.addEventListener('wake', resolve, { once: true, signal });
    signal.addEventListener('abort', resolve, { once: true });
    setTimeout(resolve, MAX_MINUTES * 60000);
  });
  onUserAction((action) => actions.push(action));
  await watchUserActions(true);
  try {
    showOverlay('listening', t('watchingYou'), t('watchingYouHelp', { phrase: getSettings().wakePhrases.split(',')[0].trim() }));
    await finished;
  } finally {
    await watchUserActions(false);
    onUserAction(() => {});
  }
  if (signal.aborted) return 'Stopped, nothing was saved.';

  const { steps, skipped, secrets } = toSteps(actions);
  if (!steps.length) return 'The user did nothing that can be repeated.';
  const saved = await saveRoutine({ name, recorded: steps });
  return [
    saved,
    `It does:\n${describeSteps(steps)}`,
    skipped && `${skipped} clicks were on things without a name and are not included.`,
    secrets && 'Passwords were not recorded: the user has to type them.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function toSteps(actions) {
  const { wake } = getSettings().shortcuts;
  const steps = [];
  let app = '';
  let skipped = 0;
  let secrets = false;

  for (const action of actions) {
    const combo = action.kind === 'keys' ? comboOf(action) : '';
    if (action.kind === 'keys' && (!combo || combo === wake)) continue;
    if (action.app && action.app !== app) {
      app = action.app;
      steps.push({ do: 'open', target: app });
    }
    const last = steps.at(-1);
    if (action.kind === 'secret') secrets = true;
    else if (action.kind === 'type') {
      if (last?.do === 'type') last.text += action.text;
      else steps.push({ do: 'type', text: action.text });
    } else if (action.kind === 'keys') {
      if (combo === 'backspace' && last?.do === 'type') {
        last.text = last.text.slice(0, -1);
        if (!last.text) steps.pop();
      } else steps.push({ do: 'keys', text: combo });
    } else if (action.name) steps.push({ do: action.kind, target: action.name });
    else skipped++;
  }
  return { steps, skipped, secrets };
}

function comboOf({ text, held = [] }) {
  if (MODIFIER.test(text)) return '';
  const key = KEY_NAMES[text] ?? text.replace(/^(d|numpad)(\d)$/, '$2');
  return key && [...held, key].join('+');
}
