import { t } from '../i18n.js';
import { MAX_TEAM } from '../team.js';
import { cloneCard } from './fields.js';

const list = document.getElementById('team-list');
const addButton = document.getElementById('team-add');

export function setupTeam(team, { localVoices, provider }) {
  const add = ({ name = '', role = '', voice = {} } = {}) => {
    const card = cloneCard('team-member');
    const field = (key) => card.querySelector(`[data-field="${key}"]`);
    field('name').value = name;
    field('role').value = role;
    field('role').placeholder = t('teamRoleHint');
    field('windows').replaceChildren(new Option(t('sameVoice'), ''), ...localVoices.map((v) => new Option(v.name, v.name)));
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

  const members = () =>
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
  return { read: () => ({ team: members() }), refresh };
}
