import { BUBBLE_FONTS, BUBBLE_POSITIONS, BUBBLE_STYLES, ORB_SHAPES } from '../bubble-styles.js';
import { moveBubble, restyleBubble } from '../bubble.js';
import { getSettings, updateSettings } from '../config.js';
import { askHelper, changeTeam, teamTalk } from '../team.js';
import { integer, string } from './define.js';

const TEAM_TOOLS = ['edit_team', 'ask_helper', 'team_talk'];

const hasTeam = ({ team }) => team.length > 0;

export const SELF_TOOLS = [
  {
    name: 'move_bubble',
    group: 'bubble look and game mode',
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
    group: 'bubble look and game mode',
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
    group: 'team of assistants',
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
      await updateSettings({ team });
      return `The team is now: ${team.map((m) => m.name).join(', ') || 'empty'}.`;
    },
  },
  {
    name: 'ask_helper',
    group: 'team of assistants',
    available: hasTeam,
    description: 'Give a task to someone in your team. They work on it with the same tools and report back to you.',
    params: { name: string('Who.'), task: string('The whole task, with everything they need to know.') },
    run: (a, context) =>
      askHelper(a, { ...context, tools: () => context.tools().filter((tool) => !TEAM_TOOLS.includes(tool.function.name)) }),
  },
  {
    name: 'team_talk',
    group: 'team of assistants',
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
