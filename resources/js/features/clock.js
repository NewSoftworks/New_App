import { getSettings } from '../config.js';
import { t } from '../i18n.js';
import { checkForUpdate } from './updater.js';
import { checkWatches } from './watch.js';

const TICK_MS = 5000;
const UPDATE_MS = 6 * 3600000;
const FIRST_UPDATE_MS = 60000;

export function startClock({ announce, converse, offerUpdate }) {
  let minute = currentMinute();
  let nextUpdate = Date.now() + FIRST_UPDATE_MS;

  setInterval(() => {
    const settings = getSettings();
    if (!settings.configured) return;
    if (settings.permissions.commands) checkWatches(announce);

    if (settings.updates && !settings.offline && Date.now() > nextUpdate) {
      nextUpdate = Date.now() + UPDATE_MS;
      checkForUpdate().then((version) => version && offerUpdate(version), () => {});
    }

    const now = currentMinute();
    if (now === minute) return;
    minute = now;
    if (settings.brief.time === now) converse({ question: t('askBrief') });
    for (const { name, time } of settings.routines) if (time === now) converse({ question: t('askRoutine', { name }) });
  }, TICK_MS);
}

const currentMinute = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};
