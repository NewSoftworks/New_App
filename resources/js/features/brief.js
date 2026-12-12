import { getSettings } from '../config.js';
import { isConnected } from '../google.js';
import { listEvents } from '../calendar.js';
import { researchWeb, weather } from '../web.js';
import { channelStats } from '../youtube.js';
import { canReadMail, listEmails } from './email.js';

const NEWS_PAGES = 4;

const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

export async function morningBrief() {
  const settings = getSettings();
  const { city, permissions, brief } = settings;
  const connected = isConnected(settings);
  const day = today();
  const parts = {
    Weather: permissions.web && city && (() => weather(city)),
    'Events today': permissions.calendar && connected && (() => listEvents({ from: day, to: day })),
    'Unread emails': permissions.email && canReadMail(settings) && (() => listEmails({ search: 'is:unread newer_than:1d' })),
    'YouTube, last 7 days': permissions.youtube && connected && (async () => (await channelStats(7)).text),
    News: permissions.web && (() => researchWeb(brief.topics || `news today ${day}`, NEWS_PAGES)),
  };
  const found = await Promise.all(
    Object.entries(parts).map(async ([title, load]) => {
      if (!load) return '';
      const text = await load().catch((err) => `(not available: ${err.message})`);
      return `# ${title}\n${text}`;
    }),
  );
  return `${found.filter(Boolean).join('\n\n')}\n\nTell this as a friendly morning brief of about 30 seconds, only what matters, without titles.`;
}
