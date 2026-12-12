import { cursorPosition, getScreen } from './native.js';

const cursor = document.getElementById('agent-cursor');

export async function pointAt(x, y, glideMs = 450) {
  if (cursor.hidden) {
    const start = await cursorPosition();
    place(start.x, start.y, 0);
    cursor.hidden = false;
    cursor.getBoundingClientRect();
  }
  place(x, y, glideMs);
  await new Promise((resolve) => setTimeout(resolve, glideMs));
}

export function hideCursor() {
  cursor.hidden = true;
}

function place(x, y, ms) {
  const screen = getScreen();
  const scale = screen ? screen.dpi / 96 : devicePixelRatio;
  const [left, top] = screen ? screen.monitor : [0, 0];
  cursor.style.setProperty('--glide', `${ms}ms`);
  cursor.style.transform = `translate(${(x - left) / scale}px, ${(y - top) / scale}px)`;
}
