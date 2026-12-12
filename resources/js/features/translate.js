import { complete, transcribe } from '../ai.js';
import { getSettings } from '../config.js';
import { language, t } from '../i18n.js';
import { isNoise, normalize } from '../interrupt.js';
import { openSystemSound } from '../microphone.js';
import { setOverlayLevel, showOverlay } from '../overlay.js';
import { recordUtterance } from '../recorder.js';

const VOICES_PATIENCE_MS = 45000;
const VIDEO = { patienceMs: 120000, silenceMs: 450, maxMs: 6000 };
const END_WORDS = ['stop', 'stop new', 'stop translation', 'stop translating', 'arrete', 'arrete de traduire', 'arrete la traduction', 'c est bon', 'fini'];

const translate = (text, instructions, signal) =>
  complete(
    getSettings().ai,
    [
      { role: 'system', content: `You are a live interpreter. ${instructions} Keep names as they are. Write nothing else.` },
      { role: 'user', content: text },
    ],
    { helper: true, signal },
  );

export async function translateVoices({ from = language, to }, { listener, signal, say }) {
  const instructions = `You interpret between "${from}" and "${to}": translate what is said in one into the other. Answer with the two-letter code of the language you translate into, a newline, then only the translation.`;
  while (!signal.aborted) {
    showOverlay('listening', t('translating'));
    const audio = await recordUtterance(listener, setOverlayLevel, signal, { patienceMs: VOICES_PATIENCE_MS });
    setOverlayLevel(0);
    if (!audio) break;
    const words = await transcribe(getSettings().ai, audio, { anyLanguage: true });
    if (END_WORDS.includes(normalize(words))) break;
    if (!words || isNoise(words)) continue;
    const [, code, translation] = /^\s*([a-z]{2})\b[^\n]*\n([\s\S]+)$/i.exec(await translate(words, instructions, signal)) ?? [];
    if (translation) await say(translation.trim(), { language: code.toLowerCase(), interruptible: false });
  }
  return 'The translation is over.';
}

export async function translateVideo({ to = language }, { listener, signal }) {
  const done = new AbortController();
  signal.addEventListener('abort', () => done.abort(), { once: true });
  listener.addEventListener('wake', () => done.abort(), { once: true, signal: done.signal });
  const instructions = `These are subtitles of a video. Translate into "${to}", as short subtitles. If it is already in that language, copy it.`;

  const video = await openSystemSound();
  let last = '';
  let writing = Promise.resolve();
  const subtitle = async (audio) => {
    const words = await transcribe(getSettings().ai, audio, { anyLanguage: true });
    if (!words || isNoise(words) || done.signal.aborted) return;
    last = await translate(words, instructions, done.signal);
    if (!done.signal.aborted) showOverlay('speaking', '', last);
  };
  try {
    showOverlay('listening', t('translatingVideo'));
    while (!done.signal.aborted) {
      const audio = await recordUtterance(video, null, done.signal, VIDEO);
      if (!audio) break;
      writing = writing.then(() => subtitle(audio)).catch(() => {});
    }
  } finally {
    await video.close();
    done.abort();
  }
  return 'The subtitles are off.';
}
