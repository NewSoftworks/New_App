import { ask, transcribe } from './ai.js';
import { getSettings, logError } from './config.js';
import { askConsent } from './consent.js';
import { hideCursor } from './cursor.js';
import { t } from './i18n.js';
import { hideOverlay, setOverlayLevel, showOverlay } from './overlay.js';
import { recordUtterance } from './recorder.js';
import { displayText } from './speech.js';
import { say } from './talk.js';
import { findTool, toolDefinitions } from './tools.js';

const ERROR_DISPLAY_MS = 4000;
const CLOSED = Symbol('closed');

export async function converse({ listener, userName, homeFolder }) {
  const closing = new AbortController();
  const { signal } = closing;
  const onClose = () => closing.abort();
  listener.addEventListener('close', onClose);

  const closed = new Promise((_, reject) => signal.addEventListener('abort', () => reject(CLOSED)));
  closed.catch(() => {});
  const step = (promise) => {
    promise.catch(() => {});
    return Promise.race([promise, closed]);
  };

  const speak = (text, options) => step(say(text, { listener, signal, voice: getSettings().voice, ...options }));
  const onWait = (seconds) => showOverlay('thinking', t('waitingLimit', { seconds }));

  const mayRun = async (tool, args) => {
    const { askFirst, voice, ai } = getSettings();
    const action = tool.action(args);
    await tool.preview?.(args);
    if (askFirst) {
      const allowed = await askConsent({ action, detail: tool.detail(args) }, { listener, voice, ai, signal });
      if (!allowed) return false;
    }
    showOverlay('thinking', askFirst ? t('working') : action.charAt(0).toUpperCase() + action.slice(1));
    return true;
  };

  const runTool = async (name, args) => {
    const settings = getSettings();
    const tool = findTool(name, settings);
    if (!tool) return `The tool ${name} is turned off in Settings.`;
    if (signal.aborted) throw CLOSED;
    try {
      if (tool.permission && !(await mayRun(tool, args))) {
        if (signal.aborted) throw CLOSED;
        hideCursor();
        return 'The user said no. Do not do it.';
      }
      return await tool.run(args, { signal, onWait, userName, runTool, say: speak, tools: toolDefinitions(settings) });
    } catch (err) {
      if (signal.aborted) throw CLOSED;
      return `Error: ${err.message}`;
    }
  };

  const listen = async (lastReply) => {
    showOverlay('listening', t('listeningNow'), lastReply);
    const audio = await step(recordUtterance(listener, setOverlayLevel, signal));
    setOverlayLevel(0);
    if (!audio) return '';
    showOverlay('thinking', t('thinking'), lastReply);
    return step(transcribe(getSettings().ai, audio, { context: lastReply }));
  };

  const answer = (text, cutOff) => {
    const settings = getSettings();
    const { voice, team, google } = settings;
    const about = { userName, homeFolder, voiceProvider: voice.provider, team, google };
    return step(ask(settings.ai, { text, cutOff, about, tools: toolDefinitions(settings), runTool, signal, onWait }));
  };

  try {
    let question = '';
    let cutOff = '';
    let lastReply = '';
    if (getSettings().greet) ({ question } = await speak(t('hello', { name: userName }), { cache: true }));

    while (true) {
      question ||= await listen(lastReply);
      if (!question) return;

      showOverlay('thinking', t('thinking'), lastReply);
      const reply = await answer(question, cutOff);
      hideCursor();
      lastReply = displayText(reply);
      const spoken = await speak(reply);
      question = spoken.question;
      cutOff = spoken.finished ? '' : spoken.said;
    }
  } catch (err) {
    if (signal.aborted) return;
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
