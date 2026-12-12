import { t } from './i18n.js';
import { MAX_TEAM } from './team.js';

const list = document.getElementById('team-list');
const template = document.getElementById('team-member');
const addButton = document.getElementById('team-add');

export function setupTeam(team, { windowsVoices, provider }) {
  const add = ({ name = '', role = '', voice = {} } = {}) => {
    const card = template.content.firstElementChild.cloneNode(true);
    const field = (key) => card.querySelector(`[data-field="${key}"]`);
    for (const label of card.querySelectorAll('[data-i18n]')) label.textContent = t(label.dataset.i18n);
    field('name').value = name;
    field('role').value = role;
    field('role').placeholder = t('teamRoleHint');
    field('windows').replaceChildren(new Option(t('sameVoice'), ''), ...windowsVoices.map((v) => new Option(v.name, v.name)));
    for (const key of ['windows', 'elevenlabs', 'fish']) field(key).value = voice[key] ?? '';
    for (const key of ['elevenlabs', 'fish']) field(key).placeholder = t('sameVoice');
    card.querySelector('button').onclick = () => {
      card.remove();
      refresh();
    };
    list.append(card);
    return card;
  };

  const refresh = () => {
    for (const row of list.querySelectorAll('[data-voice]')) row.hidden = row.dataset.voice !== provider();
    addButton.hidden = list.children.length >= MAX_TEAM;
  };

  const read = () =>
    [...list.children]
      .map((card) => {
        const value = (key) => card.querySelector(`[data-field="${key}"]`).value.trim();
        return {
          name: value('name'),
          role: value('role'),
          voice: { windows: value('windows'), elevenlabs: value('elevenlabs'), fish: value('fish') },
        };
      })
      .filter((member) => member.name);

  list.replaceChildren();
  team.forEach(add);
  addButton.onclick = () => {
    const card = add();
    refresh();
    card.querySelector('input').focus();
  };
  refresh();
  return { read, refresh };
}
