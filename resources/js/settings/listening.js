import { learnVoice } from '../features/voiceprint.js';
import { t } from '../i18n.js';
import { listMicrophones } from '../microphone.js';
import { unknownWords } from '../vocab.js';
import { DEFAULT_WAKE_PHRASES, closePhrases, parsePhrases } from '../wakeword.js';
import { $, fillSelect } from './fields.js';

const TYPING_MS = 300;
const HEARD_MS = 2000;

export async function setupListening({ settings, listener, status, signal }) {
  const wake = $('wake-phrases');
  const note = $('wake-note');
  let phrases = parsePhrases(settings.wakePhrases);
  let { mic, voiceprint } = settings;
  wake.value = settings.wakePhrases;
  wake.placeholder = DEFAULT_WAKE_PHRASES;

  const startMicrophone = async () => {
    status(t('startingMic'));
    try {
      await listener.start(mic, phrases);
      status(t('listening'));
    } catch (err) {
      status(t('micError', { error: err.message }));
    }
  };

  const wakeProblem = async () => {
    const typed = parsePhrases(wake.value);
    if (!typed.length || typed.some((p) => p.split(' ').length < 2)) return t('wakeTwoWords');
    const [unknown] = await unknownWords(typed);
    return unknown && t(unknown.ideas.length ? 'wakeUnknown' : 'wakeUnknownNoIdea', { word: unknown.word, ideas: unknown.ideas.join(', ') });
  };
  const checkWake = async () => {
    const problem = await wakeProblem();
    note.textContent = problem || t('wakeClose', { phrases: closePhrases(parsePhrases(wake.value)).join(', ') });
    note.classList.toggle('problem', Boolean(problem));
    return problem;
  };
  const showTryHint = () => {
    const strong = document.createElement('b');
    strong.textContent = phrases[0];
    $('try-hint').replaceChildren(...t('tryHint', { phrase: '{phrase}' }).split('{phrase}').flatMap((part, i) => (i ? [strong, part] : [part])));
  };

  let typing;
  wake.oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(checkWake, TYPING_MS);
  };
  wake.onchange = async () => {
    const typed = parsePhrases(wake.value);
    if ((await checkWake()) || typed.join() === phrases.join()) return;
    phrases = typed;
    showTryHint();
    startMicrophone();
  };
  await checkWake();
  showTryHint();
  await startMicrophone();

  const mics = await listMicrophones().catch(() => []);
  const current = mics.find((d) => d.deviceId === mic.id) ?? mics.find((d) => d.label === mic.label);
  fillSelect($('mic-select'), mics.map((d, i) => [d.deviceId, d.label || t('micFallback', { n: i + 1 })]), current?.deviceId);
  $('mic-select').onchange = ({ target }) => {
    mic = { id: target.value, label: target.selectedOptions[0].textContent };
    startMicrophone();
  };

  listener.addEventListener('audio', ({ detail }) => ($('mic-level').style.width = `${Math.min(100, detail.level * 400)}%`), { signal });
  listener.addEventListener(
    'wake',
    () => {
      $('setup-heard').textContent = t('heard');
      setTimeout(() => ($('setup-heard').textContent = ''), HEARD_MS);
    },
    { signal },
  );

  const onlyMine = $('only-my-voice');
  const learn = $('voice-learn');
  const learnNote = $('voice-learn-note');
  const explain = (text) => (learnNote.textContent = text ?? t(voiceprint.length ? 'voiceKnown' : 'voiceUnknown'));
  onlyMine.checked = settings.onlyMyVoice;
  explain();
  learn.onclick = async () => {
    learn.disabled = true;
    explain(t('voiceLoading'));
    try {
      const learned = await learnVoice(listener, {
        signal,
        onSample: (done, wanted) => explain(t('voiceSay', { phrase: phrases[0], left: wanted - done })),
      });
      if (learned.length) {
        voiceprint = learned;
        onlyMine.checked = true;
      }
      explain();
    } catch (err) {
      explain(err.message);
    } finally {
      learn.disabled = false;
    }
  };

  signal.addEventListener('abort', () => {
    clearTimeout(typing);
    wake.oninput = wake.onchange = learn.onclick = $('mic-select').onchange = null;
    $('mic-level').style.width = '0';
  });

  return {
    read: () => ({ mic, voiceprint, onlyMyVoice: onlyMine.checked && voiceprint.length > 0, wakePhrases: parsePhrases(wake.value).join(', ') }),
    async problem() {
      const text = await wakeProblem();
      return text && { input: wake, text };
    },
  };
}
