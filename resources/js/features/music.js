import { openAndLook } from '../computer.js';
import { getSettings } from '../config.js';
import { controlMedia, setVolume } from '../native.js';
import { isMac, isWindows } from '../platform.js';
import { openApp, runCommand } from '../system.js';

export const MUSIC_ACTIONS = ['now', 'play', 'pause', 'next', 'previous', 'search', 'volume'];

export async function controlMusic({ action, query = '', percent }) {
  if (action === 'search') return searchMusic(query);
  if (action === 'volume') return `The volume is at ${await setVolume(percent)}%.`;
  const song = await controlMedia(action);
  if (!song) return 'No app is playing anything. Use the search action to start something.';
  const { title, artist, playing } = song;
  return `${playing ? 'Playing' : 'Paused'}: ${[title, artist].filter(Boolean).join(' by ') || 'unknown title'}.`;
}

async function searchMusic(query) {
  if (!query) return 'Error: what should be played?';
  const address = (await hasSpotify())
    ? `spotify:search:${encodeURIComponent(query)}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  if (!getSettings().permissions.mouse) return openApp(address);
  return `${await openAndLook('spotify', () => openApp(address))}\nThe search is open. Start the right result with use_computer, by double-clicking it or with its play button.`;
}

async function hasSpotify() {
  const command = isWindows
    ? "if (Test-Path 'Registry::HKEY_CLASSES_ROOT\\spotify') { 'yes' }"
    : isMac
      ? "osascript -e 'id of app \"Spotify\"' >/dev/null 2>&1 && echo yes"
      : 'xdg-mime query default x-scheme-handler/spotify | grep -q . && echo yes';
  return (await runCommand(command)).output === 'yes';
}
