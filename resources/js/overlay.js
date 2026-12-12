import { getSettings } from './config.js';

const root = document.getElementById('overlay');
const status = document.getElementById('overlay-status');
const caption = document.getElementById('overlay-caption');
const consent = document.getElementById('overlay-consent');
const consentAction = document.getElementById('consent-action');
const consentDetail = document.getElementById('consent-detail');
const stats = document.getElementById('overlay-stats');

export function showOverlay(state, statusText = '', captionText = '') {
  root.dataset.state = state;
  status.textContent = statusText;
  caption.hidden = !captionText;
  if (captionText !== caption.dataset.text) writeText(caption, captionText, getSettings());
  root.classList.add('visible');
}

export function setOverlayLevel(level) {
  root.style.setProperty('--level', Math.min(1, level * 8).toFixed(3));
}

export function showConsent(action, detail = '') {
  consentAction.textContent = action;
  consentDetail.textContent = detail;
  consentDetail.hidden = !detail;
  consent.hidden = false;
  caption.hidden = true;
  caption.dataset.text = '';
}

export function hideConsent() {
  consent.hidden = true;
}

export function showStats(cards) {
  stats.replaceChildren(
    ...cards.map(({ label, value }) => {
      const card = document.createElement('div');
      const number = document.createElement('b');
      const name = document.createElement('span');
      number.textContent = value;
      name.textContent = label;
      card.append(number, name);
      return card;
    }),
  );
  stats.hidden = !cards.length;
}

export function hideOverlay() {
  hideConsent();
  clearInterval(scrolling);
  root.classList.remove('visible');
  setOverlayLevel(0);
  stats.hidden = true;
  caption.dataset.text = '';
}

const MAX_LETTER_GRAINS = 350;
const READING_MS = 60;
let scrolling;

export function writeText(box, text, { bubble, light }) {
  clearInterval(scrolling);
  box.dataset.text = text;
  box.dataset.effect = bubble.effect;
  box.dataset.length = text.length > 900 ? 'long' : text.length > 280 ? 'medium' : 'short';
  box.setAttribute('aria-label', text);
  box.scrollTop = 0;

  const perWord = bubble.effect === 'fade' || light || text.length > MAX_LETTER_GRAINS;
  const words = [];
  for (const { 0: letters, index } of text.matchAll(/\S+/g)) {
    const word = document.createElement('span');
    word.className = 'word';
    word.setAttribute('aria-hidden', 'true');
    word.append(...(perWord ? [grain(letters, index)] : [...letters].map((letter, i) => grain(letter, index + i))));
    words.push(word);
  }
  box.replaceChildren(...words.flatMap((word) => [word, ' ']));
  if (box.scrollHeight > box.clientHeight + 4) scrollAlong(box, words);
}

function grain(text, index) {
  const span = document.createElement('span');
  span.className = 'grain';
  span.textContent = text;
  span.style.setProperty('--at', index);
  span.style.setProperty('--dx', `${(Math.random() - 0.5) * 18}px`);
  span.style.setProperty('--dy', `${4 + Math.random() * 10}px`);
  span.style.setProperty('--turn', `${(Math.random() - 0.5) * 40}deg`);
  return span;
}

function scrollAlong(box, words) {
  box.dataset.length = 'endless';
  const started = performance.now();
  scrolling = setInterval(() => {
    const written = (performance.now() - started) / READING_MS;
    const word = words.findLast((w) => Number(w.firstChild.style.getPropertyValue('--at')) <= written);
    const end = box.scrollHeight - box.clientHeight;
    const target = Math.min(end, word.offsetTop + word.offsetHeight - box.clientHeight * 0.8);
    if (target > box.scrollTop) box.scrollTop += Math.max(1, (target - box.scrollTop) * 0.15);
    if (box.scrollTop >= end - 1) clearInterval(scrolling);
  }, 40);
}
