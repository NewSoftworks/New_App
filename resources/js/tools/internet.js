import { deleteEvent, describeChange, describeNumber, listEvents, saveEvent } from '../calendar.js';
import { getSettings } from '../config.js';
import { canReadMail, describeEmail, listEmails, readEmail, sendEmail } from '../features/email.js';
import { isConnected } from '../google.js';
import { t } from '../i18n.js';
import { showStats } from '../overlay.js';
import { readPage, researchWeb, searchWeb, weather } from '../web.js';
import { bestVideos, channelStats } from '../youtube.js';
import { integer, string } from './define.js';

const DEFAULT_STATS_DAYS = 28;

const placeFor = (args) => (args.place || getSettings().city || '').trim();

export const INTERNET_TOOLS = [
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
    group: 'youtube',
    permission: 'youtube',
    available: isConnected,
    description:
      "The user's YouTube channel: subscribers, views, watch time, compared with the period before, and the latest videos. Also shows the main numbers on screen.",
    params: { days: integer('How many days to look at. Default 28.') },
    required: [],
    action: () => t('actYoutube'),
    run: async (a) => {
      const { text, cards } = await channelStats(Math.max(1, a.days || DEFAULT_STATS_DAYS));
      showStats(cards);
      return text;
    },
  },
  {
    name: 'youtube_best_videos',
    group: 'youtube',
    permission: 'youtube',
    available: isConnected,
    description: "The user's videos that worked best and worst this year, with titles and numbers. Use it to write titles, descriptions or video ideas in the style that works for them.",
    params: {},
    required: [],
    action: () => t('actYoutube'),
    run: () => bestVideos(),
  },
  {
    name: 'list_events',
    group: 'calendar',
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
    group: 'calendar',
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
    group: 'calendar',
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
    name: 'list_emails',
    group: 'email',
    permission: 'email',
    available: canReadMail,
    description: "List the user's emails in Gmail, each with a number.",
    params: { search: string('A Gmail search, like "is:unread", "from:max" or "newer_than:7d". Default: the inbox.') },
    required: [],
    action: () => t('actEmailList'),
    detail: (a) => a.search ?? '',
    run: (a) => listEmails(a),
  },
  {
    name: 'read_email',
    group: 'email',
    permission: 'email',
    available: canReadMail,
    description: 'Read one email.',
    params: { email: string('Its number, like "#2".') },
    action: () => t('actEmailRead'),
    detail: (a) => a.email,
    run: (a) => readEmail(a.email),
  },
  {
    name: 'send_email',
    group: 'email',
    permission: 'email',
    available: canReadMail,
    description: 'Send an email from the user, or answer one. The user always sees it and says yes before it leaves.',
    params: {
      reply_to: string('Number of the email to answer, like "#2".'),
      to: string('Email address. Leave out to answer the sender.'),
      subject: string('Leave out for an answer.'),
      text: string('The whole text, written as the user would.'),
    },
    required: ['text'],
    action: () => t('actEmailSend'),
    detail: (a) => describeEmail(a),
    always: () => true,
    run: (a) => sendEmail(a),
  },
];
