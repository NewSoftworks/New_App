import { BUBBLE_FONTS, BUBBLE_POSITIONS, BUBBLE_STYLES, ORB_SHAPES } from './bubble-styles.js';
import { moveBubble, restyleBubble } from './bubble.js';
import { deleteEvent, describeChange, describeNumber, listEvents, saveEvent } from './calendar.js';
import { STEP_KINDS, describeSteps, lookAtScreen, openAndLook, previewSteps, runSteps } from './computer.js';
import { getSettings, saveSettings } from './config.js';
import { isConnected } from './google.js';
import { t } from './i18n.js';
import { showStats } from './overlay.js';
import { platform } from './platform.js';
import {
  listFolder,
  openApp,
  readClipboard,
  readTextFile,
  runCommand,
  writeClipboard,
  writeTextFile,
} from './system.js';
import { askHelper, changeTeam, teamTalk } from './team.js';
import { readPage, researchWeb, searchWeb, weather } from './web.js';
import { channelStats } from './youtube.js';

export const PERMISSIONS = ['commands', 'files', 'apps', 'mouse', 'clipboard', 'web', 'youtube', 'calendar'];
const DEFAULT_STATS_DAYS = 28;
const TEAM_TOOLS = ['edit_team', 'ask_helper', 'team_talk'];

const hasTeam = ({ team }) => team.length > 0;

const string = (description) => ({ type: 'string', description });
const integer = (description) => ({ type: 'integer', description });

const TOOLS = [
  {
    name: 'run_command',
    permission: 'commands',
    description: `Run a command with ${platform.shell} in the user's home folder and get its output. Use it for anything the other tools cannot do.`,
    params: { command: string('The command or script.') },
    action: () => t('actRunCommand'),
    detail: (a) => a.command,
    run: async (a) => {
      const { code, output } = await runCommand(a.command);
      return `Exit code ${code}\n${output || '(no output)'}`;
    },
  },
  {
    name: 'read_file',
    permission: 'files',
    description: 'Read a text file.',
    params: { path: string('Absolute path, or relative to the home folder.') },
    action: () => t('actReadFile'),
    detail: (a) => a.path,
    run: (a) => readTextFile(a.path),
  },
  {
    name: 'write_file',
    permission: 'files',
    description: 'Create or overwrite a text file (code, notes...). Missing folders are created.',
    params: {
      path: string('Absolute path, or relative to the home folder.'),
      content: string('The whole new content of the file.'),
    },
    action: () => t('actWriteFile'),
    detail: (a) => `${a.path}\n\n${preview(a.content)}`,
    run: (a) => writeTextFile(a.path, a.content),
  },
  {
    name: 'list_folder',
    permission: 'files',
    description: 'List the files and folders in a folder.',
    params: { path: string('Absolute path, or relative to the home folder. Empty for the home folder.') },
    required: [],
    action: () => t('actListFolder'),
    detail: (a) => a.path || '~',
    run: (a) => listFolder(a.path),
  },
  {
    name: 'open_app',
    permission: 'apps',
    description: 'Open an app by its name (for example "Spotify"), or a file, folder or web address.',
    params: { target: string('App name, path or URL.') },
    action: (a) => t('actOpenApp', { name: a.target }),
    detail: (a) => a.target,
    run: (a) => (getSettings().permissions.mouse ? openAndLook(a.target, () => openApp(a.target)) : openApp(a.target)),
  },
  {
    name: 'look_at_screen',
    permission: 'mouse',
    description: 'List what is in the window in front: buttons, fields, links, items, each with a number.',
    params: {
      find: string('Only list elements whose name contains this.'),
      read_text: { type: 'boolean', description: 'Also list plain text, like messages. Default false.' },
    },
    required: [],
    action: () => t('actLookScreen'),
    detail: (a) => a.find ?? '',
    run: (a) => lookAtScreen(a),
  },
  {
    name: 'use_computer',
    permission: 'mouse',
    description:
      'Use the mouse and keyboard in the window in front. Does the steps in order, waits for the screen to settle after each, and returns what is on screen at the end.',
    params: {
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            do: { type: 'string', enum: STEP_KINDS },
            target: string('For clicks and scroll: an element number like "#12", or its name. It may appear only after an earlier step.'),
            text: string('For type: the text (a newline presses Enter). For keys: a shortcut like "enter", "ctrl+k", "alt+tab", "win+d", "volumeup". On a Mac use cmd, like "cmd+c".'),
            amount: { type: 'number', description: 'For scroll: wheel notches, negative is down. For wait: seconds.' },
          },
          required: ['do'],
        },
      },
    },
    action: () => t('actUseComputer'),
    detail: (a) => describeSteps(a.steps),
    preview: (a) => previewSteps(a.steps),
    run: (a, { signal }) => runSteps(a.steps, signal),
  },
  {
    name: 'read_clipboard',
    permission: 'clipboard',
    description: 'Read the text the user has copied.',
    params: {},
    required: [],
    action: () => t('actReadClipboard'),
    detail: () => '',
    run: () => readClipboard(),
  },
  {
    name: 'write_clipboard',
    permission: 'clipboard',
    description: 'Put text on the clipboard so the user can paste it.',
    params: { text: string('Text to copy.') },
    action: () => t('actWriteClipboard'),
    detail: (a) => preview(a.text),
    run: async (a) => {
      await writeClipboard(a.text);
      return 'Copied.';
    },
  },
  {
    name: 'weather',
    permission: 'web',
    description: 'Current weather and the next 3 days. Without a place, uses the city set in Settings.',
    params: { place: string('City or place name. Leave empty for the user\'s own city.') },
    required: [],
    action: (a) => (placeFor(a) ? t('actWeather', { place: placeFor(a) }) : t('actWeatherHere')),
    detail: (a) => placeFor(a),
    run: (a) => (placeFor(a) ? weather(placeFor(a)) : 'No city is set in Settings. Ask the user which city.'),
  },
  {
    name: 'research_web',
    permission: 'web',
    description:
      'Search the web and read the top pages all at once (up to 10), returning their text together. Best for questions that need real information.',
    params: {
      query: string('What to search for.'),
      pages: integer('How many result pages to read, 1 to 10. Default 10.'),
    },
    required: ['query'],
    action: () => t('actResearch'),
    detail: (a) => a.query,
    run: (a) => researchWeb(a.query, a.pages ?? 10),
  },
  {
    name: 'search_web',
    permission: 'web',
    description: 'Search the web for links only: titles, addresses and short snippets. Prefer research_web to answer questions.',
    params: { query: string('What to search for.') },
    action: () => t('actSearch'),
    detail: (a) => a.query,
    run: (a) => searchWeb(a.query),
  },
  {
    name: 'read_web_page',
    permission: 'web',
    description: 'Read the text of a web page.',
    params: { url: string('The page address.') },
    action: () => t('actReadPage'),
    detail: (a) => a.url,
    run: (a) => readPage(a.url),
  },
  {
    name: 'youtube_stats',
    permission: 'youtube',
    available: isConnected,
    description:
      "The user's YouTube channel: subscribers, views, watch time, compared with the period before, and the latest videos. Also shows the main numbers on screen.",
    params: { days: integer('How many days to look at. Default 28.') },
    required: [],
    action: () => t('actYoutube'),
    detail: () => '',
    run: async (a) => {
      const { text, cards } = await channelStats(Math.max(1, a.days || DEFAULT_STATS_DAYS));
      showStats(cards);
      return text;
    },
  },
  {
    name: 'list_events',
    permission: 'calendar',
    available: isConnected,
    description: "List events in the user's Google Calendar, each with a number. Default: the next 7 days.",
    params: {
      from: string('First day, like 2026-12-14.'),
      to: string('Last day, included.'),
      search: string('Only events containing this text.'),
    },
    required: [],
    action: () => t('actCalendarRead'),
    detail: (a) => [a.from, a.to, a.search].filter(Boolean).join(', '),
    run: (a) => listEvents(a),
  },
  {
    name: 'save_event',
    permission: 'calendar',
    available: isConnected,
    description:
      'Create a Google Calendar event, or change one (give its number and only what changes). Guests receive an email from Google.',
    params: {
      event: string('Number of the event to change, like "#3". Leave out to create one.'),
      title: string('Title.'),
      start: string('Local time like 2026-12-14T15:00, or only the date for a whole day.'),
      end: string('Same format. Default: one hour, or the same day. For whole days, the last day included.'),
      place: string('Place.'),
      notes: string('Description.'),
      guests: { type: 'array', items: { type: 'string' }, description: 'Every guest email address. Replaces the current list.' },
      repeat: string('Repeat rule, like FREQ=WEEKLY;BYDAY=MO.'),
      answer: { type: 'string', enum: ['accepted', 'declined', 'tentative'], description: 'Answer an invitation.' },
    },
    required: [],
    action: (a) => t(a.event ? 'actCalendarChange' : 'actCalendarAdd'),
    detail: (a) => describeChange(a),
    run: (a) => saveEvent(a),
  },
  {
    name: 'delete_event',
    permission: 'calendar',
    available: isConnected,
    description: 'Delete a Google Calendar event.',
    params: {
      event: string('Number of the event, like "#3".'),
      whole_series: { type: 'boolean', description: 'For a repeating event: delete every date, not only this one.' },
    },
    required: ['event'],
    action: () => t('actCalendarDelete'),
    detail: (a) => [describeNumber(a.event), a.whole_series && t('wholeSeries')].filter(Boolean).join('\n'),
    run: (a) => deleteEvent(a),
  },
  {
    name: 'move_bubble',
    description: "Move yourself: your own bubble on the user's screen, or to another screen (1 is the main one).",
    params: {
      position: { type: 'string', enum: BUBBLE_POSITIONS },
      screen: integer('Screen number, from 1.'),
    },
    required: [],
    run: (a) => moveBubble(a),
  },
  {
    name: 'restyle_bubble',
    description: 'Change how you look on screen: the colors and shape of your own bubble. Colors are like #ff8800.',
    params: {
      style: { type: 'string', enum: Object.keys(BUBBLE_STYLES), description: 'Start from a ready-made style.' },
      background: string('Bubble color.'),
      text: string('Text color.'),
      orb: string('Color of the moving ball.'),
      cursor: string('Color of your mouse cursor.'),
      opacity: integer('Of the background, 0 to 100.'),
      corners: integer('Roundness, 0 (square) to 40.'),
      orbShape: { type: 'string', enum: Object.keys(ORB_SHAPES) },
      font: { type: 'string', enum: Object.keys(BUBBLE_FONTS) },
    },
    required: [],
    run: (a) => restyleBubble(a),
  },
  {
    name: 'edit_team',
    description: 'Add, change or remove one of the assistants in your team, when the user asks.',
    params: {
      action: { type: 'string', enum: ['add', 'change', 'remove'] },
      name: string('Its name.'),
      role: string('What it is good at and how it behaves, in one sentence.'),
    },
    required: ['action', 'name'],
    run: async (a) => {
      const team = changeTeam(getSettings().team, a);
      if (typeof team === 'string') return team;
      await saveSettings({ ...getSettings(), team });
      return `The team is now: ${team.map((m) => m.name).join(', ') || 'empty'}.`;
    },
  },
  {
    name: 'ask_helper',
    available: hasTeam,
    description: 'Give a task to someone in your team. They work on it with the same tools and report back to you.',
    params: { name: string('Who.'), task: string('The whole task, with everything they need to know.') },
    run: (a, context) =>
      askHelper(a, { ...context, tools: context.tools.filter((tool) => !TEAM_TOOLS.includes(tool.function.name)) }),
  },
  {
    name: 'team_talk',
    available: hasTeam,
    description: 'Have people in your team talk to each other out loud about a topic. The user hears them.',
    params: {
      topic: string('What to talk about, with the context they need.'),
      names: { type: 'array', items: { type: 'string' }, description: 'Who talks. Default: everyone.' },
      rounds: integer('How many times each one speaks, 1 to 5. Default 2.'),
    },
    required: ['topic'],
    run: (a, context) => teamTalk(a, context),
  },
];

const isOn = (tool, settings) =>
  (!tool.permission || settings.permissions[tool.permission]) && (tool.available?.(settings) ?? true);

export function toolDefinitions(settings) {
  return TOOLS.filter((tool) => isOn(tool, settings)).map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: { type: 'object', properties: tool.params, required: tool.required ?? Object.keys(tool.params) },
    },
  }));
}

export const findTool = (name, settings) => TOOLS.find((tool) => tool.name === name && isOn(tool, settings));

const placeFor = (args) => (args.place || getSettings().city || '').trim();

const preview = (text = '') => (text.length > 600 ? `${text.slice(0, 600)}…` : text);
