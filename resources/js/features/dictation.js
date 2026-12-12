import { transcribe } from '../ai.js';
import { getSettings } from '../config.js';
import { t } from '../i18n.js';
import { isNoise, normalize } from '../interrupt.js';
import { typeText } from '../native.js';
import { setOverlayLevel, showOverlay } from '../overlay.js';
import { recordUtterance } from '../recorder.js';

const PATIENCE_MS = 15000;
const END_WORDS = [
  'stop', 'stop new', 'fin', 'fini', 'termine', 'c est fini', 'c est bon', 'fin de la dictee', 'arrete la dictee', 'arrete',
  'done', 'i m done', 'that s it', 'stop dictation', 'end dictation', 'ende', 'fertig', 'listo', 'termina', 'basta', 'fine', 'pronto',
];

export async function dictate({ listener, signal }) {
  const done = new AbortController();
  signal.addEventListener('abort', () => done.abort(), { once: true });
  listener.addEventListener('wake', () => done.abort(), { once: true, signal: done.signal });

  let typed = '';
  let typing = Promise.resolve();
  const write = async (audio) => {
    const words = await transcribe(getSettings().ai, audio, { context: typed.slice(-200) });
    if (signal.aborted) return;
    if (END_WORDS.includes(normalize(words))) return done.abort();
    if (!words || isNoise(words)) return;
    await typeText(`${words} `, 4);
    typed += `${words} `;
    showOverlay('listening', t('dictating'), typed.slice(-200));
  };

  showOverlay('listening', t('dictating'));
  while (!done.signal.aborted) {
    const audio = await recordUtterance(listener, setOverlayLevel, done.signal, { patienceMs: PATIENCE_MS });
    if (!audio) break;
    typing = typing.then(() => write(audio));
  }
  setOverlayLevel(0);
  await typing;
  done.abort();
  return typed ? `The user dictated, and it is typed in the app in front: ${typed}` : 'Nothing was dictated.';
}
