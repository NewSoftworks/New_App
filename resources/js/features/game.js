import { applyLook } from '../bubble.js';
import { getSettings } from '../config.js';
import { isFullScreen } from '../native.js';

export const GAME_MODES = ['auto', 'on', 'off'];

const GAME_LOOK = { size: 'small', effect: 'none', position: 'top-right', shadow: false, opacity: 70 };

export async function checkGame() {
  const { gameMode } = getSettings();
  const playing = gameMode === 'on' || (gameMode === 'auto' && (await isFullScreen().catch(() => false)));
  applyLook(playing ? GAME_LOOK : {});
  return playing;
}
