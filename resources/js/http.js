import { t } from './i18n.js';
import { OLLAMA } from './providers.js';

const KNOWN_ERRORS = { 401: 'invalidKey', 402: 'noCredit', 403: 'forbidden', 429: 'rateLimited' };

const RETRIES = 4;
const MAX_WAIT_S = 60;

export async function request(url, { onWait, ...options } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, options).catch((err) => {
      throw err.name === 'TypeError' && String(url).startsWith(OLLAMA) ? new Error(t('offlineFailed')) : err;
    });
    if (res.ok) return res;

    const reason = await detail(res);
    const wait = retryAfter(res, reason, attempt);
    if (res.status === 429 && attempt < RETRIES && wait <= MAX_WAIT_S) {
      onWait?.(wait);
      await sleep(wait * 1000, options.signal);
      continue;
    }
    const error = new Error(KNOWN_ERRORS[res.status] ? t(KNOWN_ERRORS[res.status]) : reason);
    error.status = res.status;
    throw error;
  }
}

function retryAfter(res, reason, attempt) {
  const header = Number(res.headers.get('retry-after'));
  if (Number.isFinite(header) && header > 0) return Math.ceil(header);
  const [, hours = 0, minutes = 0, seconds = 0] = /try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/i.exec(reason) ?? [];
  return Math.ceil(hours * 3600 + minutes * 60 + Number(seconds)) || 2 ** (attempt + 1);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
}

async function detail(res) {
  try {
    const body = await res.json();
    return body.error?.message ?? body.message ?? body.detail?.message ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}
