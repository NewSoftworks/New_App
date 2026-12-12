import en from './strings/en.js';
import fr from './strings/fr.js';
import de from './strings/de.js';
import es from './strings/es.js';
import it from './strings/it.js';
import pt from './strings/pt.js';

export const language = navigator.language || 'en-US';

const STRINGS = { en, fr, de, es, it, pt };

const table = STRINGS[language.split('-')[0].toLowerCase()] ?? STRINGS.en;

export function t(key, vars = {}) {
  const text = table[key] ?? STRINGS.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');
}

export function translatePage(root = document) {
  document.documentElement.lang = language;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of root.querySelectorAll('[data-i18n-label]')) el.ariaLabel = t(el.dataset.i18nLabel);
  for (const el of root.querySelectorAll('[data-i18n-alt]')) el.alt = t(el.dataset.i18nAlt);
}
