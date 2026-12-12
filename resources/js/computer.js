import { getSettings } from './config.js';
import { pointAt } from './cursor.js';
import { pointInPicture } from './features/vision.js';
import { t } from './i18n.js';
import { click, moveMouse, pressKeys, screenElements, scroll, typeText } from './native.js';
import { openApp } from './system.js';

export const SCREEN_MARK = 'SCREEN NOW: ';

const PACE = {
  calm: { glide: 750, pause: 350, key: 30 },
  normal: { glide: 450, pause: 180, key: 14 },
  fast: { glide: 220, pause: 80, key: 6 },
};
const pace = () => PACE[getSettings().pace] ?? PACE.normal;

const MAX_LISTED = 90;
const MAX_NAME = 70;
const SETTLE_POLL_MS = 250;
const SETTLE_MAX_MS = 3500;
const FIND_MAX_MS = 5000;
const NEW_WINDOW_MAX_MS = 8000;
const MAX_WAIT_S = 10;

let current = null;
let listed = [];
let lastUseless = '';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const warmedUp = new Set();

async function readScreen(withText = false) {
  current = await screenElements(withText);
  for (let i = 0; i < 4 && current.elements.length < 5 && !warmedUp.has(current.window); i++) {
    await sleep(500);
    current = await screenElements(withText);
  }
  warmedUp.add(current.window);
  return current;
}

const fingerprint = ({ window, elements }) => `${window}|${elements.map((e) => `${e.name}@${e.x},${e.y}`).join('|')}`;

async function settle() {
  const started = performance.now();
  let before = fingerprint(await readScreen());
  while (performance.now() - started < SETTLE_MAX_MS) {
    await sleep(SETTLE_POLL_MS);
    const now = fingerprint(await readScreen());
    if (now === before) return;
    before = now;
  }
}

function describe({ window, elements }, find = '') {
  const wanted = normalize(find);
  const matching = wanted ? elements.filter((e) => normalize(e.name).includes(wanted)) : elements;
  listed = matching.slice(0, MAX_LISTED);
  const lines = listed.map((e, i) => `#${i + 1} ${e.type} ${e.name.replace(/\s+/g, ' ').slice(0, MAX_NAME) || '(no name)'}`);
  const hidden = matching.length - listed.length;
  if (hidden > 0) lines.push(`(${hidden} more: look again with "find" to narrow it down)`);
  if (!lines.length) lines.push(wanted ? '(nothing with that name)' : '(this app does not say what is on screen: use keyboard shortcuts)');
  return `${SCREEN_MARK}window "${window}"\n${lines.join('\n')}`;
}

export async function lookAtScreen({ find = '', read_text: readText = false } = {}) {
  return describe(await readScreen(readText), find);
}

export async function openAndLook(name, open) {
  const before = (await screenElements()).window;
  const result = await open();
  const started = performance.now();
  while (performance.now() - started < NEW_WINDOW_MAX_MS) {
    const { window } = await screenElements();
    if (window && (window !== before || normalize(window).includes(normalize(name)))) break;
    await sleep(400);
  }
  await settle();
  return `${result}\n${describe(current)}`;
}

const normalize = (text = '') =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();

function match(elements, target) {
  const name = normalize(target);
  const named = (test) => elements.find((e) => test(normalize(e.name)));
  const exact = named((n) => n === name);
  if (exact) return exact;

  const numbered = /^#?(\d+)$/.test(name) && listed[Number(name.replace('#', '')) - 1];
  if (numbered) {
    const distance = (e) => Math.hypot(e.x - numbered.x, e.y - numbered.y);
    return elements
      .filter((e) => e.name === numbered.name && e.type === numbered.type)
      .sort((a, b) => distance(a) - distance(b))[0];
  }
  return name ? named((n) => n.startsWith(name)) ?? named((n) => n.includes(name)) : undefined;
}

async function locate(target) {
  const point = pointInPicture(target);
  if (point) return point;
  const started = performance.now();
  for (let attempt = 0; ; attempt++) {
    const found = match((await readScreen(attempt % 2 === 1)).elements, target);
    if (found) return found;
    if (attempt > 0 && performance.now() - started > FIND_MAX_MS) return null;
    await sleep(300);
  }
}

export async function previewSteps(steps = []) {
  const first = steps.find((s) => s.target && s.do in CLICKS);
  const element = first && (pointInPicture(first.target) ?? match(current?.elements ?? [], first.target));
  if (element) await pointAt(element.x, element.y, pace().glide);
}

const CLICKS = { click: ['left', 1], double_click: ['left', 2], right_click: ['right', 1] };
export const STEP_KINDS = [...Object.keys(CLICKS), 'type', 'keys', 'scroll', 'wait', 'open'];

export function describeSteps(steps = []) {
  const nameOf = (target = '') => (/^#\d+$/.test(target) ? listed[Number(target.slice(1)) - 1]?.name || target : target);
  return steps
    .map((s) => t(`step-${s.do}`, { target: nameOf(s.target), text: s.text ?? '', amount: s.amount ?? '' }))
    .join('\n');
}

export async function runSteps(steps = [], signal) {
  if (!steps.length) return 'Error: no steps given.';
  const key = JSON.stringify(steps);
  if (key === lastUseless) {
    lastUseless = '';
    return `Not done again: you just did exactly this and the screen stayed the same. Try something else, or tell the user.\n${describe(await readScreen())}`;
  }

  const before = fingerprint(await readScreen());
  for (const [i, step] of steps.entries()) {
    if (signal?.aborted) return 'Stopped by the user.';
    const problem = await runStep(step);
    if (problem) return `Steps before number ${i + 1} are done. Step ${i + 1} (${step.do}) failed: ${problem}\n${describe(current)}`;
  }

  const unchanged = fingerprint(current) === before;
  const onlyClicks = steps.every((s) => s.do in CLICKS);
  lastUseless = unchanged && onlyClicks ? key : '';
  return `All ${steps.length} steps done.${unchanged && onlyClicks ? ' The screen looks the same as before.' : ''}\n${describe(current)}`;
}

async function bringForward(app) {
  if (normalize((await screenElements()).window).includes(normalize(app))) return;
  await openAndLook(app, () => openApp(app));
}

async function runStep({ do: kind, target, text = '', amount }) {
  const { glide, pause, key } = pace();
  if (kind in CLICKS || (kind === 'scroll' && target)) {
    const element = await locate(target ?? '');
    if (!element) return `"${target}" is not on screen.`;
    await Promise.all([pointAt(element.x, element.y, glide), moveMouse(element.x, element.y, glide)]);
    await sleep(pause);
  }

  if (kind in CLICKS) await click(...CLICKS[kind]);
  else if (kind === 'type') await typeText(text, key);
  else if (kind === 'keys') await pressKeys(text);
  else if (kind === 'scroll') await scroll(Math.round(amount || -3));
  else if (kind === 'open') await bringForward(target);
  else if (kind === 'wait') await sleep(Math.min(MAX_WAIT_S, Math.max(0, amount || 1)) * 1000);
  else return `there is no step called "${kind}".`;

  await sleep(pause);
  await settle();
  return '';
}
