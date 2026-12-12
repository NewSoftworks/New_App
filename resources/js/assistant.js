import { createAgent } from './agent.js';
import { transcribe } from './ai.js';
import { getSettings, logError } from './config.js';
import { askConsent } from './consent.js';
import { hideCursor } from './cursor.js';
import { checkGame } from './features/game.js';
import { t } from './i18n.js';
import { hideOverlay, setOverlayLevel, showOverlay } from './overlay.js';
import { recordUtterance } from './recorder.js';
import { displayText } from './speech.js';
import { say } from './talk.js';

const ERROR_DISPLAY_MS = 4000;

export async function withOverlay(listener, work) {
  const closing = new AbortController();
  const { signal } = closing;
  const onClose = () => closing.abort();
  listener.addEventListener('close', onClose);

  const closed = new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  closed.catch(() => {});
  const step = (promise) => {
    promise.catch(() => {});
    return Promise.race([promise, closed]);
  };
  const speak = (text, options) => step(say(text, { listener, signal, voice: getSettings().voice, ...options }));

  try {
    return await work({ listener, signal, step, say: speak });
  } catch (err) {
    if (signal.aborted) return undefined;
    logError('conversation', err);
    showOverlay('error', t('somethingWrong'), err.message);
    await new Promise((resolve) => setTimeout(resolve, ERROR_DISPLAY_MS));
  } finally {
    listener.removeEventListener('close', onClose);
    closing.abort();
    hideCursor();
    hideOverlay();
  }
}

export const converse = ({ listener, userName, homeFolder, question: first = '', greeting, describe = (text) => text }) =>
  withOverlay(listener, async ({ signal, step, say: speak }) => {
    const playing = await checkGame();
    const askUser = (request) => {
      const { voice, ai } = getSettings();
      return askConsent(request, { listener, voice, ai, signal });
    };
    const answer = createAgent({ signal, askUser, say: speak, listener, userName, homeFolder, playing });

    const listen = async (lastReply) => {
      showOverlay('listening', t('listeningNow'), lastReply);
      const audio = await step(recordUtterance(listener, setOverlayLevel, signal));
      setOverlayLevel(0);
      if (!audio) return '';
      showOverlay('thinking', t('thinking'), lastReply);
      return step(transcribe(getSettings().ai, audio, { context: lastReply }));
    };

    let question = first;
    let cutOff = '';
    let lastReply = '';
    if (!question && (greeting || (getSettings().greet && !playing))) {
      ({ question } = await speak(greeting ?? t('hello', { name: userName }), { cache: true }));
    }

    while (true) {
      question ||= await listen(lastReply);
      if (!question) return;

      showOverlay('thinking', t('thinking'), lastReply);
      const reply = await step(answer(describe(question), cutOff));
      hideCursor();
      lastReply = displayText(reply);
      const spoken = await speak(reply);
      question = spoken.question;
      cutOff = spoken.finished ? '' : spoken.said;
    }
  });
