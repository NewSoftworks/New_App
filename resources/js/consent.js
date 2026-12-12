import { transcribe } from './ai.js';
import { t } from './i18n.js';
import { hideConsent, setOverlayLevel, showConsent, showOverlay } from './overlay.js';
import { recordUtterance } from './recorder.js';
import { speak } from './speech.js';

const YES = [
  'oui', 'ouais', 'ouai', 'ouep', 'vas y', 'ok', 'okay', "d'accord", 'daccord', 'bien sur', 'carrement',
  'fais le', 'go', 'allez', 'exactement', 'volontiers', 'yes', 'yeah', 'yep', 'yup', 'sure', 'do it',
  'go ahead', 'si', 'claro', 'ja', 'sim', 'certo', 'vai',
];
const NO = ['non', 'nan', 'no', 'nope', 'pas', 'annule', 'arrete', 'stop', 'nein', 'nao', 'nee'];

export async function askConsent({ action, detail }, { listener, voice, ai, signal }) {
  showConsent(action.charAt(0).toUpperCase() + action.slice(1), detail);
  try {
    showOverlay('speaking', '');
    const question = t('mayI', { action });
    await speak(question, voice, { cache: true, signal });
    if (signal.aborted) return false;

    showOverlay('listening', t('sayYesNo'));
    const audio = await recordUtterance(listener, setOverlayLevel, signal);
    setOverlayLevel(0);
    if (!audio) return false;

    showOverlay('thinking', t('thinking'));
    return isYes(await transcribe(ai, audio, { context: question }));
  } finally {
    hideConsent();
  }
}

function isYes(answer) {
  const words = answer
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z']+/)
    .filter(Boolean);
  const said = ` ${words.join(' ')} `;
  const has = (phrases) => phrases.some((phrase) => said.includes(` ${phrase} `));
  return has(YES) && !has(NO);
}
