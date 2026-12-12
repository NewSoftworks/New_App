import { getSettings } from '../config.js';
import { inspectPlugin, installPlugin, listPlugins, removePlugin, turnPlugin } from '../features/plugins.js';
import { t } from '../i18n.js';
import { openApp, writeClipboard } from '../system.js';
import { $, cloneCard } from './fields.js';

const GUIDE = 'https://github.com/NewSoftworks/New_App/blob/main/docs/PLUGINS.md';

const EXAMPLE_FILE = 'my-plugin.js';
const EXAMPLE = `export default {
  name: 'My plugin',
  description: 'Counts how often I drink water.',
  version: '1.0',
  permissions: [],
  tools: [
    {
      name: 'drink_water',
      description: 'Call this when the user says they drank water.',
      params: {
        glasses: { type: 'integer', description: 'How many glasses.' },
      },
      async run({ glasses }, app) {
        const total = ((await app.get('total')) ?? 0) + glasses;
        await app.set('total', total);
        return 'Glasses so far: ' + total;
      },
    },
  ],
};
`;
const ABILITIES = {
  'app.fetch(url)': 'pluginCanFetch',
  'app.command(script)': 'pluginCanCommand',
  'app.open(target)': 'pluginCanOpen',
  'app.ask(question)': 'pluginCanAsk',
  'app.get(key), app.set(key, value)': 'pluginCanKeep',
};

const permissionsOf = ({ permissions }) => permissions.map((p) => t(`perm-${p}`)).join(', ') || t('pluginNoPermission');

export function setupPlugins() {
  const note = $('plugin-note');
  const file = $('plugin-file');
  const offer = $('plugin-offer');
  let waiting = '';

  const show = () => {
    $('plugin-list').replaceChildren(
      ...listPlugins().map((plugin) => {
        const card = cloneCard('plugin');
        const on = card.querySelector('input');
        card.querySelector('[data-field="name"]').textContent = [plugin.name, plugin.version].filter(Boolean).join(' ');
        card.querySelector('[data-field="description"]').textContent = [plugin.description, permissionsOf(plugin)].filter(Boolean).join(' · ');
        on.checked = Boolean(getSettings().plugins[plugin.id]?.on);
        on.onchange = () => turnPlugin(plugin.id, on.checked);
        card.querySelector('button').onclick = async () => {
          await removePlugin(plugin.id);
          show();
        };
        return card;
      }),
    );
  };
  const reset = (text = t('pluginNote')) => {
    waiting = '';
    offer.hidden = true;
    note.textContent = text;
    show();
  };

  file.onchange = async () => {
    const [chosen] = file.files;
    file.value = '';
    if (!chosen) return;
    try {
      const code = await chosen.text();
      const plugin = await inspectPlugin(code);
      waiting = code;
      $('plugin-offer-name').textContent = plugin.name;
      $('plugin-offer-details').textContent = [plugin.description, t('pluginWants', { permissions: permissionsOf(plugin) })].filter(Boolean).join('\n');
      offer.hidden = false;
      note.textContent = t('pluginTrust');
    } catch (err) {
      reset(err.message);
    }
  };
  $('plugin-add').onclick = () => file.click();
  $('plugin-example').textContent = EXAMPLE;
  $('plugin-saved').textContent = '';
  $('plugin-copy').onclick = async () => {
    await writeClipboard(EXAMPLE);
    $('plugin-saved').textContent = t('copied');
  };
  $('plugin-save').onclick = saveExample;
  $('plugin-abilities').replaceChildren(...Object.entries(ABILITIES).map(([code, key]) => abilityRow(code, t(key))));
  $('plugin-guide').onclick = () => openApp(GUIDE);
  $('plugin-cancel').onclick = () => reset();
  $('plugin-install').onclick = async () => {
    try {
      await installPlugin(waiting);
      reset();
    } catch (err) {
      reset(err.message);
    }
  };
  reset();
}

async function saveExample() {
  const path = `${await Neutralino.os.getPath('desktop')}/${EXAMPLE_FILE}`;
  try {
    const taken = await Neutralino.filesystem.getStats(path).then(() => true, () => false);
    if (!taken) await Neutralino.filesystem.writeFile(path, EXAMPLE);
    $('plugin-saved').textContent = t(taken ? 'pluginAlreadySaved' : 'pluginSaved', { file: EXAMPLE_FILE });
  } catch (err) {
    $('plugin-saved').textContent = err.message;
  }
}

function abilityRow(code, text) {
  const row = document.createElement('div');
  row.className = 'row';
  const name = Object.assign(document.createElement('code'), { textContent: code });
  const meaning = Object.assign(document.createElement('p'), { className: 'note', textContent: text });
  row.append(name, meaning);
  return row;
}
