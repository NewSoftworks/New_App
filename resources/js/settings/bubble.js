import {
  BUBBLE_EFFECTS,
  BUBBLE_FONTS,
  BUBBLE_POSITIONS,
  BUBBLE_SIZES,
  BUBBLE_STYLES,
  CUSTOM_STYLE,
  ORB_SHAPES,
} from '../bubble-styles.js';
import { dressBubble } from '../bubble.js';
import { GAME_MODES } from '../features/game.js';
import { t } from '../i18n.js';
import { getScreen } from '../native.js';
import { writeText } from '../overlay.js';
import { $, fillSelect } from './fields.js';

const CHOICES = {
  style: [...Object.keys(BUBBLE_STYLES), CUSTOM_STYLE],
  size: BUBBLE_SIZES,
  effect: BUBBLE_EFFECTS,
  position: BUBBLE_POSITIONS,
  font: Object.keys(BUBBLE_FONTS),
  orbShape: Object.keys(ORB_SHAPES),
};

export function setupBubble(settings) {
  let bubble = { ...settings.bubble };
  const inputs = [...document.querySelectorAll('[data-look]')];
  fillSelect($('game-mode'), GAME_MODES.map((mode) => [mode, t(`game-${mode}`)]), settings.gameMode);
  const lightSwitch = $('light-mode');
  lightSwitch.checked = settings.light;

  for (const input of inputs) {
    const field = input.dataset.look;
    if (CHOICES[field]) input.replaceChildren(...CHOICES[field].map((value) => new Option(t(`bubble-${field}-${value}`), value)));
  }
  const count = getScreen()?.count ?? 1;
  $('bubble-screen').replaceChildren(...Array.from({ length: count }, (_, i) => new Option(t('screenNumber', { n: i + 1 }), i)));
  $('bubble-screen-row').hidden = count < 2;
  if (bubble.screen >= count) bubble.screen = 0;

  const showValues = () => {
    for (const input of inputs) {
      const value = bubble[input.dataset.look];
      if (input.type === 'checkbox') input.checked = value;
      else input.value = value;
    }
  };
  const preview = () => {
    dressBubble($('bubble-preview'), bubble);
    document.documentElement.toggleAttribute('data-light', lightSwitch.checked);
  };
  const replay = () => writeText($('preview-caption'), t('previewText'), { bubble, light: lightSwitch.checked });

  const change = ({ target: input }) => {
    const field = input.dataset.look;
    const value = input.type === 'checkbox' ? input.checked : typeof bubble[field] === 'number' ? Number(input.value) : input.value;
    bubble = { ...bubble, [field]: value };
    if (field === 'style') bubble = { ...bubble, ...BUBBLE_STYLES[value] };
    else if (field in BUBBLE_STYLES.dark) bubble.style = CUSTOM_STYLE;
    showValues();
    preview();
    if (field === 'effect') replay();
  };
  for (const input of inputs) input.oninput = change;
  lightSwitch.onchange = () => {
    preview();
    replay();
  };

  showValues();
  preview();
  replay();
  return { read: () => ({ bubble, light: lightSwitch.checked, gameMode: $('game-mode').value }) };
}
