const DARK = {
  background: '#1c1c1e',
  opacity: 92,
  text: '#f5f5f7',
  orb: '#ffffff',
  cursor: '#ffffff',
  corners: 18,
  shadow: true,
};

export const BUBBLE_STYLES = {
  dark: DARK,
  light: { ...DARK, background: '#fafafc', opacity: 96, text: '#1c1c1e' },
  glass: { ...DARK, opacity: 55 },
  bare: { ...DARK, opacity: 0, shadow: false },
};
export const CUSTOM_STYLE = 'custom';

export const BUBBLE_SIZES = ['small', 'medium', 'large'];
export const BUBBLE_EFFECTS = ['sand', 'fade', 'none'];
export const BUBBLE_POSITIONS = ['bottom', 'bottom-left', 'bottom-right', 'middle', 'top', 'top-left', 'top-right'];
export const BUBBLE_FONTS = {
  montserrat: 'Montserrat, sans-serif',
  system: '"Segoe UI Variable", "Segoe UI", sans-serif',
  serif: 'Georgia, serif',
  mono: '"Cascadia Mono", Consolas, monospace',
};
export const ORB_SHAPES = { circle: '50%', square: '28%', drop: '50% 50% 50% 8%', leaf: '70% 10%' };

const DEFAULT_BUBBLE = {
  style: 'dark',
  ...DARK,
  width: 640,
  font: 'montserrat',
  orbShape: 'circle',
  size: 'medium',
  effect: 'sand',
  position: 'bottom',
  screen: 0,
};

export const completeBubble = (saved = {}) => ({ ...DEFAULT_BUBBLE, ...BUBBLE_STYLES[saved.style], ...saved });
