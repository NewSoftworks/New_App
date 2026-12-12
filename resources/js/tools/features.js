import { getSettings, updateSettings } from '../config.js';
import { morningBrief } from '../features/brief.js';
import { dictate } from '../features/dictation.js';
import { DISCORD_ACTIONS, controlDiscord } from '../features/discord.js';
import { GAME_MODES, checkGame } from '../features/game.js';
import { controlDevice, hasHome, listDevices } from '../features/home.js';
import { learnByWatching } from '../features/learn.js';
import { MUSIC_ACTIONS, controlMusic } from '../features/music.js';
import { OBS_ACTIONS, controlObs } from '../features/obs.js';
import { PLUGIN_GUIDE, installPlugin } from '../features/plugins.js';
import { deleteRoutine, describeRoutine, runRoutine, saveRoutine } from '../features/routines.js';
import { readSelection, replaceSelection } from '../features/selection.js';
import { translateVideo, translateVoices } from '../features/translate.js';
import { addWatch, listWatches, stopWatch } from '../features/watch.js';
import { t } from '../i18n.js';
import { isMac, platform } from '../platform.js';
import { choice, integer, preview, string } from './define.js';

const MAX_FACTS = 60;
const MAX_FACT_CHARS = 200;

export const FEATURE_TOOLS = [
  {
    name: 'remember',
    description: 'Keep a lasting fact about the user for every future conversation, or forget one.',
    params: { fact: string('One short sentence in the third person.'), forget: { type: 'boolean', description: 'Remove this fact, written exactly as you remember it.' } },
    required: ['fact'],
    run: async ({ fact = '', forget }) => {
      const { memory } = getSettings();
      const clean = fact.trim().slice(0, MAX_FACT_CHARS);
      if (forget && !memory.includes(clean)) return `That is not in memory. Memory: ${memory.join(' | ') || 'empty'}`;
      const others = memory.filter((f) => f !== clean);
      if (!forget && others.length >= MAX_FACTS) return 'The memory is full. Forget something first.';
      await updateSettings({ memory: forget ? others : [...others, clean] });
      return forget ? 'Forgotten.' : 'Remembered.';
    },
  },
  {
    name: 'music',
    permission: 'apps',
    description: 'Control what is playing in any app: what is on now, play, pause, next, previous. "search" finds a song, artist or playlist to play. "volume" sets the computer volume.',
    params: { action: choice(MUSIC_ACTIONS), query: string('For search: what to play.'), percent: integer('For volume: 0 to 100.') },
    required: ['action'],
    action: (a) => t(`music-${a.action}`),
    detail: (a) => a.query ?? (a.action === 'volume' ? `${a.percent}%` : ''),
    run: (a) => controlMusic(a),
  },
  {
    name: 'read_selection',
    permission: 'clipboard',
    description: 'Read the text the user has selected in the app in front ("this text", "translate this", "fix this").',
    params: {},
    required: [],
    action: () => t('actReadSelection'),
    run: async () => (await readSelection()) || 'Nothing is selected.',
  },
  {
    name: 'replace_selection',
    permission: 'clipboard',
    description: 'Put new text in place of what the user has selected in the app in front.',
    params: { text: string('The whole new text.') },
    action: () => t('actReplaceSelection'),
    detail: (a) => preview(a.text),
    run: (a) => replaceSelection(a.text),
  },
  {
    name: 'dictate',
    permission: 'mouse',
    voice: true,
    description: 'Type everything the user says next into the app in front, until they say stop. For "write this down", "take dictation".',
    params: {},
    required: [],
    action: () => t('actDictate'),
    run: (_, context) => dictate(context),
  },
  {
    name: 'run_routine',
    available: ({ routines }) => routines.length > 0,
    description: "Run one of the user's routines.",
    params: { name: string('Its name.') },
    action: (a) => t('actRoutine', { name: a.name }),
    detail: (a) => describeRoutine(a.name),
    run: (a, context) => runRoutine(a.name, context),
  },
  {
    name: 'morning_brief',
    permission: 'web',
    description: 'Weather, calendar, emails, news and YouTube together. Use it when the user says good morning or asks for their brief.',
    params: {},
    required: [],
    action: () => t('actBrief'),
    run: () => morningBrief(),
  },
  {
    name: 'watch',
    permission: 'commands',
    description: `Tell the user later when something happens. You write one command for ${platform.shell} that checks it; the app repeats it by itself, without you. It must print nothing while waiting, and print one short sentence in the user's language once it happened.`,
    params: {
      what: string('What is being watched, in a few words.'),
      command: string('The checking command. Quick, and it must not change anything.'),
      every: integer('Seconds between checks, at least 10. Web pages: 300 or more.'),
    },
    required: ['what', 'command'],
    action: (a) => t('actWatch', { what: a.what }),
    detail: (a) => a.command,
    run: (a) => addWatch(a),
  },
  {
    name: 'list_watches',
    group: 'watches',
    description: 'List what is being watched.',
    params: {},
    required: [],
    run: () => listWatches(),
  },
  {
    name: 'stop_watch',
    group: 'watches',
    description: 'Stop watching something.',
    params: { id: integer('Its number.') },
    run: (a) => stopWatch(a.id),
  },
  {
    name: 'save_routine',
    group: 'routines',
    description: 'Save a routine: several things New does in one go when the user says its name, or every day at a time.',
    params: {
      name: string('A short name, like "work mode".'),
      steps: string('Everything to do, as one clear instruction to yourself.'),
      time: string('To run it every day, like 08:30.'),
    },
    required: ['name', 'steps'],
    action: (a) => t('actSaveRoutine', { name: a.name }),
    detail: (a) => [a.time, a.steps].filter(Boolean).join('\n'),
    run: (a) => saveRoutine(a),
  },
  {
    name: 'learn_routine',
    group: 'routines',
    permission: 'mouse',
    voice: true,
    available: () => platform.canLearn,
    description: 'Watch what the user does with the mouse and keyboard, then save it as a routine that repeats it. For "watch me" or "learn this".',
    params: { name: string('A short name for it.') },
    action: (a) => t('actLearn', { name: a.name }),
    detail: () => t('actLearnDetail'),
    always: () => true,
    run: (a, context) => learnByWatching(a, context),
  },
  {
    name: 'delete_routine',
    group: 'routines',
    description: 'Delete a routine.',
    params: { name: string('Its name.') },
    action: (a) => t('actDeleteRoutine', { name: a.name }),
    detail: (a) => describeRoutine(a.name),
    run: (a) => deleteRoutine(a.name),
  },
  {
    name: 'translate_live',
    group: 'translation',
    voice: true,
    description: isMac
      ? 'Interpret out loud between two people who speak different languages.'
      : 'Interpret live. "voices": out loud between two people who speak different languages. "video": subtitles on screen for what the computer plays.',
    params: {
      source: choice(isMac ? ['voices'] : ['voices', 'video']),
      from: string('Language of the user, like "fr". Default: the system language.'),
      to: string('For voices: language of the other person, like "es". For video: language of the subtitles.'),
    },
    required: ['source', 'to'],
    run: (a, context) => (a.source === 'video' ? translateVideo(a, context) : translateVoices(a, context)),
  },
  {
    name: 'discord',
    group: 'discord',
    permission: 'mouse',
    description: 'Control the Discord app: mute or unmute the microphone, deafen, open a conversation or channel, send a message, join a voice channel.',
    params: {
      action: choice(DISCORD_ACTIONS),
      name: string('The person, channel or server.'),
      text: string('For message: exactly what to send.'),
    },
    required: ['action'],
    action: (a) => t(`discord-${a.action}`, { name: a.name ?? '' }),
    detail: (a) => [a.name, a.text].filter(Boolean).join('\n\n'),
    always: (a) => a.action === 'message',
    run: (a, context) => controlDiscord(a, context),
  },
  {
    name: 'obs',
    group: 'obs (recording, streaming, scenes)',
    permission: 'apps',
    description: 'Control OBS Studio: status, recording, streaming, scenes, saving a clip of the last moments, muting a source.',
    params: { action: choice(OBS_ACTIONS), name: string('The scene, or the source to mute.') },
    required: ['action'],
    action: (a) => t(`obs-${a.action}`, { name: a.name ?? '' }),
    always: (a) => a.action === 'start_stream',
    run: (a) => controlObs(a),
  },
  {
    name: 'list_devices',
    group: 'smart home',
    permission: 'home',
    available: hasHome,
    description: 'List the devices in Home Assistant with their id and state.',
    params: { find: string('Only those whose name contains this.') },
    required: [],
    action: () => t('actHomeList'),
    detail: (a) => a.find ?? '',
    run: (a) => listDevices(a.find),
  },
  {
    name: 'control_device',
    group: 'smart home',
    permission: 'home',
    available: hasHome,
    description: 'Control a Home Assistant device.',
    params: {
      device: string('Its id, like light.kitchen.'),
      service: string('Like turn_on, turn_off, toggle, set_temperature, open_cover.'),
      data: { type: 'object', description: 'Options of the service, like {"brightness_pct": 40} or {"temperature": 20}.' },
    },
    required: ['device', 'service'],
    action: () => t('actHome'),
    detail: (a) => `${a.device}: ${a.service.replaceAll('_', ' ')}${a.data ? `\n${JSON.stringify(a.data)}` : ''}`,
    run: (a) => controlDevice(a),
  },
  {
    name: 'game_mode',
    group: 'bubble look and game mode',
    description: 'A tiny bubble and very short answers while playing. "auto" turns it on when an app fills the screen.',
    params: { mode: choice(GAME_MODES) },
    run: async ({ mode }) => {
      if (!GAME_MODES.includes(mode)) return 'Error: auto, on or off.';
      await updateSettings({ gameMode: mode });
      await checkGame();
      return 'Done.';
    },
  },
  {
    name: 'make_plugin',
    group: 'making plugins',
    description: `Write and install a plugin that gives you new tools, when the user asks for one. ${PLUGIN_GUIDE}`,
    params: { code: string('The whole file.') },
    action: () => t('actPlugin'),
    detail: (a) => a.code,
    always: () => true,
    run: async (a, { open }) => {
      const { name, tools } = await installPlugin(a.code);
      open(`plugin ${name}`);
      return `The plugin "${name}" is installed. Its tools: ${tools.map((tool) => tool.name).join(', ')}.`;
    },
  },
];
