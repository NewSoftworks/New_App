import { getSettings } from './config.js';
import { getScreen } from './native.js';

const WIDTH = 980;
const HEIGHT_SHARE = 0.7;
const OFF_SCREEN = -20000;
const FADE_MS = 400;

const overlay = document.getElementById('overlay');
let hiding;

export async function fitBubbleWindow() {
  const { compact, work } = getScreen() ?? {};
  if (!compact || document.body.dataset.mode !== 'overlay') return;

  const [left, top, right, bottom] = work;
  const width = Math.min(WIDTH, right - left);
  const height = Math.round((bottom - top) * HEIGHT_SHARE);
  await Neutralino.window.setSize({ width, height });
  await Neutralino.window.setAlwaysOnTop(true);
  if (!overlay.classList.contains('visible')) return hideWindow();

  const { position } = getSettings().bubble;
  const x = position.endsWith('left') ? left : position.endsWith('right') ? right - width : left + (right - left - width) / 2;
  const y = position.startsWith('top') ? top : position === 'middle' ? top + (bottom - top - height) / 2 : bottom - height;
  await Neutralino.window.move(Math.round(x), Math.round(y));
}

const hideWindow = () => Neutralino.window.move(OFF_SCREEN, OFF_SCREEN);

new MutationObserver(([{ oldValue }]) => {
  const visible = overlay.classList.contains('visible');
  if (visible === oldValue.split(' ').includes('visible') || !getScreen()?.compact) return;
  clearTimeout(hiding);
  if (visible) fitBubbleWindow();
  else hiding = setTimeout(() => document.body.dataset.mode === 'overlay' && hideWindow(), FADE_MS);
}).observe(overlay, { attributeFilter: ['class'], attributeOldValue: true });
