import { t } from '../i18n.js';

export const $ = (id) => document.getElementById(id);

export function oneOf(name, value, onChange) {
  const radios = [...document.querySelectorAll(`input[name="${name}"]`)];
  const selected = () => radios.find((radio) => radio.checked).value;
  for (const radio of radios) {
    radio.checked = radio.value === value;
    radio.onchange = () => onChange?.(selected());
  }
  if (!radios.some((radio) => radio.checked)) radios[0].checked = true;
  return selected;
}

export function fillSelect(select, options, value) {
  select.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
  if (options.some(([id]) => id === value)) select.value = value;
}

export function cloneCard(templateId) {
  const card = $(templateId).content.firstElementChild.cloneNode(true);
  for (const label of card.querySelectorAll('[data-i18n]')) label.textContent = t(label.dataset.i18n);
  return card;
}
