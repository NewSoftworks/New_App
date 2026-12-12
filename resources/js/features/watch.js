import { getSettings, logError, updateSettings } from '../config.js';
import { runCommand } from '../system.js';

const MIN_SECONDS = 10;
const MAX_WATCHES = 10;
const MAX_DAYS = 7;
const CHECK_TIMEOUT_MS = 30000;

const running = new Set();
const nextCheck = new Map();

export async function addWatch({ what = '', command = '', every = 30 }) {
  const { watches } = getSettings();
  if (!what || !command) return 'Error: say what to watch, and give a command.';
  if (watches.length >= MAX_WATCHES) return `There are already ${MAX_WATCHES} watches. Stop one first.`;
  const { code, output } = await runCommand(command, { timeoutMs: CHECK_TIMEOUT_MS });
  if (code !== 0) return `The command does not work, so nothing is being watched. Fix it and try again.\n${output}`;
  if (output) return `It is already true now: ${output}`;

  const id = Math.max(0, ...watches.map((w) => w.id)) + 1;
  await updateSettings({ watches: [...watches, { id, what, command, every: Math.max(MIN_SECONDS, every), since: Date.now() }] });
  return `Watching, number ${id}. New will tell the user when it happens.`;
}

export const listWatches = () => getSettings().watches.map((w) => `${w.id}: ${w.what}`).join('\n') || 'Nothing is being watched.';

const remove = (id) => updateSettings({ watches: getSettings().watches.filter((w) => w.id !== id) });

export async function stopWatch(id) {
  if (!getSettings().watches.some((w) => w.id === id)) return `There is no watch ${id}.\n${listWatches()}`;
  await remove(id);
  return 'Stopped.';
}

export function checkWatches(announce) {
  for (const watch of getSettings().watches) {
    if (running.has(watch.id) || Date.now() < (nextCheck.get(watch.id) ?? 0)) continue;
    running.add(watch.id);
    check(watch, announce)
      .catch((err) => logError('watch', err))
      .finally(() => {
        running.delete(watch.id);
        nextCheck.set(watch.id, Date.now() + watch.every * 1000);
      });
  }
}

async function check({ id, command, since }, announce) {
  if (Date.now() - since > MAX_DAYS * 86400000) return remove(id);
  const { code, output } = await runCommand(command, { timeoutMs: CHECK_TIMEOUT_MS });
  if (code !== 0 || !output || !getSettings().watches.some((w) => w.id === id)) return undefined;
  await remove(id);
  return announce(output.slice(0, 300));
}
