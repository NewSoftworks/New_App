import { BUBBLE_FONTS, BUBBLE_POSITIONS, BUBBLE_STYLES, CUSTOM_STYLE, ORB_SHAPES } from './bubble-styles.js';
import { getSettings, updateSettings } from './config.js';
import { fitBubbleWindow } from './bubble-window.js';
import { getScreen, setWindowMode } from './native.js';

const overlay = document.getElementById('overlay');
const cursor = document.getElementById('agent-cursor');
const MOVE_MS = 700;
const FAINT_BACKGROUND = 70;

export function dressBubble(root, look) {
  root.dataset.size = look.size;
  root.dataset.position = look.position;
  root.toggleAttribute('data-faint', look.opacity < FAINT_BACKGROUND);
  root.toggleAttribute('data-flat', !look.shadow);
  const values = {
    '--bubble-color': look.background,
    '--bubble-opacity': `${look.opacity}%`,
    '--bubble-text': look.text,
    '--bubble-corners': `${look.corners}px`,
    '--bubble-width': `${look.width}px`,
    '--bubble-family': BUBBLE_FONTS[look.font],
    '--orb': look.orb,
    '--orb-shape': ORB_SHAPES[look.orbShape],
  };
  for (const [name, value] of Object.entries(values)) root.style.setProperty(name, value);
}

export function applyLook(changes = {}) {
  const { bubble, light } = getSettings();
  dressBubble(overlay, { ...bubble, ...changes });
  cursor.style.setProperty('--cursor', bubble.cursor);
  document.documentElement.toggleAttribute('data-light', light);
}

export async function placeOverlay() {
  await setWindowMode('overlay', getSettings().bubble.screen);
  const { monitor, work, dpi, compact } = getScreen();
  const page = document.documentElement.style;
  ['left', 'top', 'right', 'bottom'].forEach((side, i) => {
    page.setProperty(`--${side}`, compact ? '0px' : `${Math.abs(monitor[i] - work[i]) / (dpi / 96)}px`);
  });
  applyLook();
  await fitBubbleWindow();
}

export async function moveBubble({ position, screen }) {
  const { bubble } = getSettings();
  const next = {
    ...bubble,
    ...(BUBBLE_POSITIONS.includes(position) && { position }),
    ...(Number.isInteger(screen) && { screen: screen - 1 }),
  };
  const count = getScreen()?.count ?? 1;
  if (next.screen < 0 || next.screen >= count) return `There is no screen ${screen}: this PC has ${count}.`;

  await updateSettings({ bubble: next });
  if (next.screen !== bubble.screen) await placeOverlay();
  else glide(() => applyLook());
  await fitBubbleWindow();
  return `Now at the ${next.position} of screen ${next.screen + 1} (of ${count}).`;
}

const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value);
const isBetween = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const VALID = {
  background: isColor,
  text: isColor,
  orb: isColor,
  cursor: isColor,
  opacity: isBetween(0, 100),
  corners: isBetween(0, 40),
  orbShape: (value) => value in ORB_SHAPES,
  font: (value) => value in BUBBLE_FONTS,
};

export async function restyleBubble({ style, ...wanted }) {
  const changes = Object.fromEntries(Object.entries(wanted).filter(([field, value]) => VALID[field]?.(value)));
  const preset = BUBBLE_STYLES[style];
  if (!preset && !Object.keys(changes).length) return 'Error: nothing valid to change. Colors look like #ff8800.';

  const { bubble } = getSettings();
  const keepsStyle = Object.keys(changes).every((field) => !(field in BUBBLE_STYLES.dark));
  const next = { ...bubble, ...preset, ...changes, style: keepsStyle ? (preset ? style : bubble.style) : CUSTOM_STYLE };
  await updateSettings({ bubble: next });
  applyLook();
  return 'Done, the user sees the new look.';
}

function glide(change) {
  const from = overlay.getBoundingClientRect();
  change();
  const to = overlay.getBoundingClientRect();
  const dx = from.x + from.width / 2 - (to.x + to.width / 2);
  const dy = from.y - to.y;
  overlay.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
    duration: MOVE_MS,
    easing: 'cubic-bezier(0.3, 0, 0.1, 1)',
  });
}
