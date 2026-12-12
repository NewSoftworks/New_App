import { t } from './i18n.js';

const MENU = [
  { id: 'settings', text: t('settingsMenu') },
  { text: '-' },
  { id: 'quit', text: t('quit') },
];

const icon = () =>
  matchMedia('(prefers-color-scheme: light)').matches
    ? '/resources/icons/tray-black.png'
    : '/resources/icons/tray-white.png';

export async function createTray(actions) {
  await Neutralino.os.setTray({ icon: icon(), menuItems: MENU });
  Neutralino.events.on('trayMenuItemClicked', ({ detail }) => actions[detail.id]?.());
}
