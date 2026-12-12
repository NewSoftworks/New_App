import { t } from '../i18n.js';

const MODIFIERS = [['ctrlKey', 'ctrl'], ['altKey', 'alt'], ['shiftKey', 'shift'], ['metaKey', 'win']];
const NAMES = { ' ': 'space', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };

const keyOf = ({ key, code }) => {
  const physical = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  if (physical) return (/^[a-z0-9]$/i.test(key) ? key : (physical[1] ?? physical[2])).toLowerCase();
  const name = key.toLowerCase();
  return NAMES[name] ?? (/^(f([1-9]|1\d|2[0-4])|home|end|insert|pageup|pagedown)$/.test(name) ? name : '');
};

const pretty = (combo) => combo.split('+').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' + ');

export function setupShortcuts({ shortcuts }) {
  const chosen = { ...shortcuts };
  for (const input of document.querySelectorAll('[data-shortcut]')) {
    const name = input.dataset.shortcut;
    const show = () => (input.value = chosen[name] ? pretty(chosen[name]) : '');
    show();
    input.placeholder = t('none');
    input.onfocus = () => (input.value = t('shortcutPress'));
    input.onblur = show;
    input.onkeydown = (e) => {
      if (e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      const held = MODIFIERS.filter(([flag]) => e[flag]).map(([, label]) => label);
      const key = keyOf(e);
      if (['Backspace', 'Delete', 'Escape'].includes(e.key)) chosen[name] = e.key === 'Escape' ? chosen[name] : '';
      else if (!key || !held.some((label) => label !== 'shift')) return;
      else {
        chosen[name] = [...held, key].join('+');
        for (const other of Object.keys(chosen)) if (other !== name && chosen[other] === chosen[name]) chosen[other] = '';
        for (const field of document.querySelectorAll('[data-shortcut]')) if (field !== input) field.onblur();
      }
      input.blur();
    };
  }
  return { read: () => ({ shortcuts: chosen }) };
}
