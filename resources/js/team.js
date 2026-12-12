import { complete } from './ai.js';
import { getSettings } from './config.js';
import { hideCursor } from './cursor.js';
import { language, t } from './i18n.js';
import { showOverlay } from './overlay.js';
import { displayText } from './speech.js';

export const MAX_TEAM = 6;
const MAX_TURNS = 10;

const normalize = (name = '') => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
const findMember = (name) => getSettings().team.find((m) => normalize(m.name) === normalize(name));
const teamNames = () => getSettings().team.map((m) => m.name).join(', ');

function voiceOf({ voice: own }) {
  const { voice } = getSettings();
  const field = { windows: 'windowsVoice', elevenlabs: 'elevenVoiceId', fish: 'fishVoiceId' }[voice.provider];
  return own?.[voice.provider] ? { ...voice, [field]: own[voice.provider] } : voice;
}

const introduce = ({ name, role }, userName) =>
  `You are ${name}, an AI assistant on ${userName}'s PC. Your role: ${role || 'help with anything'}. New is the assistant who leads the team. Reply in the user's language (${language}), in plain spoken sentences: no markdown, no lists, no emojis, no em dashes.`;

export async function askHelper({ name, task }, { userName, ...options }) {
  const member = findMember(name);
  if (!member) return `There is nobody called ${name}. The team is: ${teamNames()}.`;

  showOverlay('thinking', t('helperWorking', { name: member.name }));
  const report = await complete(
    getSettings().ai,
    [
      { role: 'system', content: `${introduce(member, userName)} Do the task with your tools if needed, then report the result to New in a few sentences.` },
      { role: 'user', content: task },
    ],
    { ...options, helper: true },
  );
  hideCursor();
  return `${member.name} reports: ${report}`;
}

export async function teamTalk({ topic, names = [], rounds = 2 }, { say, signal, onWait, userName }) {
  const chosen = names.map(findMember).filter(Boolean);
  const members = chosen.length > 1 ? chosen : getSettings().team;
  if (members.length < 2) return 'At least two team members are needed. Offer to add one with edit_team.';

  const turns = Math.min(MAX_TURNS, members.length * Math.max(1, rounds));
  const said = [];
  for (let turn = 0; turn < turns && !signal.aborted; turn++) {
    const member = members[turn % members.length];
    showOverlay('thinking', member.name);
    const words = await complete(
      getSettings().ai,
      [
        {
          role: 'system',
          content: `${introduce(member, userName)} You are talking out loud with ${members.filter((m) => m !== member).map((m) => m.name).join(' and ')}. Say one or two short sentences: react to what was just said, bring your own view, and stay in your role. Do not write your name.${turn >= turns - members.length ? ' This is your last turn: conclude.' : ''}`,
        },
        { role: 'user', content: `Topic: ${topic}\n\n${said.join('\n') || '(you start)'}` },
      ],
      { helper: true, signal, onWait },
    );
    said.push(`${member.name}: ${displayText(words)}`);

    const { finished, question } = await say(words, { voice: voiceOf(member), speaker: member.name });
    if (!finished) {
      said.push(question ? `${userName} cut in: ${question}` : `${userName} asked them to stop.`);
      return `The discussion was cut short. The user heard:\n${said.join('\n')}\nAnswer what they said.`;
    }
  }
  return `The user heard this discussion:\n${said.join('\n')}\nConclude in one or two sentences, without repeating it.`;
}

export function changeTeam(team, { action, name = '', role = '' }) {
  const clean = name.trim().slice(0, 30);
  if (!clean) return 'Error: a name is needed.';
  const others = team.filter((m) => normalize(m.name) !== normalize(clean));
  if (action === 'remove') return others.length < team.length ? others : `There is nobody called ${clean}.`;
  if (others.length >= MAX_TEAM) return `The team is full (${MAX_TEAM}).`;
  const existing = team.find((m) => normalize(m.name) === normalize(clean));
  return [...others, { voice: {}, ...existing, name: clean, role: role.trim() || existing?.role || '' }];
}
