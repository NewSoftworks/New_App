import { describeSteps } from '../computer.js';
import { getSettings } from '../config.js';
import { isTime } from '../features/routines.js';
import { t } from '../i18n.js';
import { $, cloneCard } from './fields.js';

export function setupRoutines({ routines, brief }) {
  const list = $('routine-list');
  const recordings = new WeakMap();

  const add = ({ name = '', steps = '', time = '', recorded = [] } = {}) => {
    const card = cloneCard('routine');
    const field = (key) => card.querySelector(`[data-field="${key}"]`);
    recordings.set(card, recorded);
    field('name').value = name;
    field('time').value = time;
    field('steps').value = recorded.length ? describeSteps(recorded) : steps;
    field('steps').readOnly = recorded.length > 0;
    field('steps').placeholder = t('routineHint');
    card.querySelector('button').onclick = () => card.remove();
    list.append(card);
    return card;
  };
  list.replaceChildren();
  routines.forEach(add);
  $('routine-add').onclick = () => add().querySelector('input').focus();
  $('brief-time').value = brief.time;
  $('brief-topics').value = brief.topics;

  const stopped = new Set();
  const watches = () => getSettings().watches.filter(({ id }) => !stopped.has(id));
  const showWatches = () => {
    $('watch-section').hidden = !watches().length;
    $('watch-list').replaceChildren(
      ...watches().map(({ id, what }) => {
        const row = cloneCard('watch');
        row.querySelector('span').textContent = what;
        row.querySelector('button').onclick = () => {
          stopped.add(id);
          showWatches();
        };
        return row;
      }),
    );
  };
  showWatches();

  return {
    read: () => ({
      brief: { time: $('brief-time').value, topics: $('brief-topics').value.trim() },
      watches: watches(),
      routines: [...list.children]
        .map((card) => {
          const value = (key) => card.querySelector(`[data-field="${key}"]`).value.trim();
          const recorded = recordings.get(card);
          return { name: value('name'), time: isTime(value('time')) ? value('time') : '', steps: recorded.length ? '' : value('steps'), recorded };
        })
        .filter(({ name, steps, recorded }) => name && (steps || recorded.length)),
    }),
  };
}
