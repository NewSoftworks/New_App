import { occupy } from '../activity.js';
import { createAgent } from '../agent.js';
import { getSettings, logError, updateSettings } from '../config.js';
import { hideCursor } from '../cursor.js';
import { readAsset } from '../files.js';
import { language, t } from '../i18n.js';
import { answerWebRequest, onWebRequest, startWebServer, stopWebServer } from '../native.js';
import { hideOverlay, showOverlay } from '../overlay.js';
import { displayText } from '../speech.js';

const PORT = 46712;
const MAX_MESSAGES = 30;
const MAX_QUESTION = 2000;
const CONSENT_TIMEOUT_MS = 120000;

let addresses = [];
let messages = [];
let request = null;
let working = null;
let person = null;

export const remoteLinks = () => addresses.map((address) => `http://${address}:${PORT}/#${getSettings().remote.token}`);

export async function startRemote(who = person) {
  person = who;
  if (!getSettings().remote.on) return;
  if (!getSettings().remote.token) await renewRemote();
  onWebRequest((incoming) => {
    handle(incoming)
      .catch((err) => (logError('remote', err), json(500, {})))
      .then((answer) => answerWebRequest({ id: incoming.id, ...answer }));
  });
  addresses = await startWebServer(PORT);
}

export async function stopRemote() {
  addresses = [];
  working?.abort();
  await stopWebServer();
}

export function renewRemote() {
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return updateSettings({ remote: { ...getSettings().remote, token } });
}

const json = (status, value) => ({ status, type: 'application/json', body: JSON.stringify(value) });

function sameText(a, b) {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
  return difference === 0;
}

async function handle({ method, path, token, body }) {
  if (method === 'GET' && path === '/') return page();
  const { remote } = getSettings();
  if (!remote.token || !sameText(token, remote.token)) return json(401, {});

  if (method === 'GET' && path === '/state') return json(200, { messages, request: request?.shown ?? null, busy: Boolean(working) });
  if (method !== 'POST') return json(404, {});
  const { text = '', yes = false } = JSON.parse(body || '{}');
  if (path === '/answer') request?.decide(Boolean(yes));
  else if (path === '/stop') working?.abort();
  else if (path === '/ask' && text.trim()) return answerPhone(text.trim().slice(0, MAX_QUESTION));
  else return json(404, {});
  return json(200, {});
}

async function page() {
  const words = { hint: t('remoteHint'), send: t('remoteSend'), yes: t('yes'), no: t('no'), stop: t('remoteStop'), lost: t('remoteLost'), aloud: t('remoteAloud'), language };
  const html = await readAsset('/remote.html');
  return { status: 200, type: 'text/html', body: html.replace('"WORDS"', JSON.stringify(words).replaceAll('<', '\\u003c')) };
}

const add = (role, text) => (messages = [...messages, { role, text }].slice(-MAX_MESSAGES));

function askPhone(shown, signal) {
  return new Promise((resolve) => {
    const decide = (yes) => {
      clearTimeout(timer);
      request = null;
      resolve(yes);
    };
    const timer = setTimeout(() => decide(false), CONSENT_TIMEOUT_MS);
    signal.addEventListener('abort', () => decide(false), { once: true });
    request = { shown, decide };
  });
}

function answerPhone(text) {
  if (working) return json(409, {});
  const started = occupy(async () => {
    working = new AbortController();
    const { signal } = working;
    add('user', text);
    showOverlay('thinking', t('remoteWorking'));
    try {
      const { userName, homeFolder } = await person();
      const answer = createAgent({
        signal,
        userName,
        homeFolder,
        onPhone: true,
        askUser: (shown) => askPhone(shown, signal),
        say: async (words) => (add('new', displayText(words)), { finished: true, said: '', question: '' }),
      });
      add('new', displayText(await answer(text)));
    } catch (err) {
      if (!signal.aborted) {
        logError('remote', err);
        add('new', err.message);
      }
    } finally {
      working = null;
      request = null;
      hideCursor();
      hideOverlay();
    }
    return true;
  });
  started.catch((err) => logError('remote', err));
  return json(working ? 200 : 409, {});
}
