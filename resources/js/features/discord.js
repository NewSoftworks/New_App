import { runSteps } from '../computer.js';
import { normalize } from '../interrupt.js';
import { pressKeys, screenElements } from '../native.js';
import { isMac } from '../platform.js';
import { openApp } from '../system.js';

const COMMAND = isMac ? 'cmd' : 'ctrl';
export const DISCORD_ACTIONS = ['mute', 'deafen', 'open', 'message', 'join_voice'];
const OPEN_TIMEOUT_MS = 15000;
const MARKS = { message: '@', join_voice: '!' };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function controlDiscord({ action, name = '', text = '' }, { signal }) {
  if (action !== 'mute' && action !== 'deafen' && !name) return 'Error: who or where?';
  const before = (await screenElements()).window;
  if (!(await bringForward())) return 'Discord did not open.';

  if (action === 'mute' || action === 'deafen') {
    await pressKeys(`${COMMAND}+shift+${action === 'mute' ? 'm' : 'd'}`);
    await sleep(200);
    if (!/discord/i.test(before)) await pressKeys(isMac ? 'cmd+tab' : 'alt+tab');
    return `Pressed the ${action} shortcut: it switches between on and off.`;
  }

  const found = await runSteps(
    [
      { do: 'keys', text: `${COMMAND}+k` },
      { do: 'type', text: `${MARKS[action] ?? ''}${name}` },
      { do: 'wait', amount: 1 },
      { do: 'keys', text: 'enter' },
      { do: 'wait', amount: 1 },
    ],
    signal,
  );
  if (action !== 'message') return found;

  const { window } = await screenElements();
  if (!normalize(window).includes(normalize(name))) {
    return `The conversation that opened is "${window}", which does not look like "${name}", so nothing was sent.\n${found}`;
  }
  return runSteps([{ do: 'type', text: `${text.replace(/\n+/g, ' ')}\n` }], signal);
}

async function bringForward() {
  await openApp('Discord');
  for (let waited = 0; waited < OPEN_TIMEOUT_MS; waited += 400) {
    if (/discord/i.test((await screenElements()).window)) return true;
    await sleep(400);
  }
  return false;
}
