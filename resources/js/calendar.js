import { google } from './google.js';
import { language, t } from './i18n.js';

const API = 'https://www.googleapis.com/calendar/v3';
const MAX_EVENTS = 60;
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const known = new Map();

const eventUrl = (calendarId, eventId) =>
  `${API}/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ''}`;

export async function listEvents({ from, to, search } = {}) {
  const start = from ? localDate(from) : new Date();
  const end = to ? localDate(isDay(to) ? addDays(to, 1) : to) : new Date(start.getTime() + 7 * DAY_MS);

  const { items: calendars } = await google(`${API}/users/me/calendarList`);
  const lists = await Promise.all(
    calendars
      .filter((calendar) => calendar.selected || calendar.primary)
      .map(async (calendar) => {
        const { items = [] } = await google(eventUrl(calendar.id), {
          params: {
            timeMin: start.toISOString(),
            timeMax: end.toISOString(),
            q: search || undefined,
            singleEvents: true,
            orderBy: 'startTime',
            maxResults: MAX_EVENTS,
          },
        });
        return items.map((event) => ({ calendarId: calendar.id, calendar: calendar.summary, event }));
      }),
  );

  const found = lists
    .flat()
    .sort((a, b) => startOf(a.event) - startOf(b.event))
    .slice(0, MAX_EVENTS);
  return found.map((entry) => `#${remember(entry)} ${describe(entry.event)} [${entry.calendar}]`).join('\n') || 'No events.';
}

export async function saveEvent(args) {
  const entry = args.event ? lookUp(args.event) : null;
  const body = eventFields(args, entry?.event);
  if (!entry && !(body.summary && body.start)) return 'Error: a new event needs a title and a start.';

  const calendarId = entry?.calendarId ?? 'primary';
  const saved = await google(eventUrl(calendarId, entry?.event.id), {
    method: entry ? 'PATCH' : 'POST',
    params: { sendUpdates: 'all' },
    body,
  });
  return `Saved: #${remember({ calendarId, event: saved })} ${describe(saved)}`;
}

export async function deleteEvent({ event: number, whole_series: wholeSeries }) {
  const { calendarId, event } = lookUp(number);
  const id = (wholeSeries && event.recurringEventId) || event.id;
  await google(eventUrl(calendarId, id), { method: 'DELETE', params: { sendUpdates: 'all' } });
  return `Deleted: ${describe(event)}`;
}

export function describeChange({ event, title, start, end, place, guests, repeat, notes, answer }) {
  return [
    event && describeNumber(event),
    title,
    [start, end].filter(Boolean).map(readable).join(' → '),
    place,
    guests?.length && t('calendarGuests', { guests: guests.join(', ') }),
    repeat,
    notes,
    answer && t(`answer-${answer}`),
  ]
    .filter(Boolean)
    .join('\n');
}

export function describeNumber(number) {
  const entry = known.get(parseNumber(number));
  return entry ? describe(entry.event) : String(number);
}

function eventFields({ title, start, end, place, notes, guests, repeat, answer }, existing) {
  const fields = {};
  if (title) fields.summary = title;
  if (place !== undefined) fields.location = place;
  if (notes !== undefined) fields.description = notes;
  if (repeat) fields.recurrence = [`RRULE:${repeat.replace(/^RRULE:/i, '')}`];

  let attendees = existing?.attendees ?? [];
  if (guests) attendees = guests.map((email) => attendees.find((a) => a.email === email) ?? { email });
  if (answer) attendees = attendees.map((a) => (a.self ? { ...a, responseStatus: answer } : a));
  if (guests || answer) fields.attendees = attendees;

  if (start || end) {
    const from = start ?? existing?.start.dateTime ?? existing?.start.date;
    fields.start = googleTime(from);
    fields.end = googleTime(endFor(from, end, existing));
  }
  return fields;
}

function endFor(from, end, existing) {
  const sameKind = existing && Boolean(existing.start.date) === isDay(from);
  const length = sameKind ? endOf(existing) - startOf(existing) : isDay(from) ? DAY_MS : HOUR_MS;
  if (isDay(from)) return end ? addDays(end.slice(0, 10), 1) : addDays(from, Math.round(length / DAY_MS));
  return end ?? new Date(localDate(from).getTime() + length).toISOString();
}

const googleTime = (text) =>
  isDay(text) ? { date: text, dateTime: null, timeZone: null } : { date: null, dateTime: localDate(text).toISOString(), timeZone };

const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text);
const localDate = (text) => new Date(isDay(text) ? `${text}T00:00` : text);

function addDays(day, count) {
  const date = new Date(`${day}T12:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

const startOf = ({ start }) => localDate(start.dateTime ?? start.date);
const endOf = ({ end }) => localDate(end.dateTime ?? end.date);

const readable = (text) =>
  localDate(text).toLocaleString(language, { dateStyle: 'full', ...(!isDay(text) && { timeStyle: 'short' }) });

function describe(event) {
  const { summary, start, end, location, attendees, recurringEventId } = event;
  const lastDay = start.date && addDays(end.date, -1);
  const until = start.date ? lastDay > start.date && readable(lastDay) : endOf(event).toLocaleTimeString(language, { timeStyle: 'short' });
  const guests = attendees?.filter((a) => !a.self).map((a) => a.displayName ?? a.email);
  return [
    summary ?? '(no title)',
    [readable(start.dateTime ?? start.date), until].filter(Boolean).join(' → '),
    location,
    guests?.length && t('calendarGuests', { guests: guests.join(', ') }),
    recurringEventId && t('calendarRepeats'),
  ]
    .filter(Boolean)
    .join(', ');
}

function remember(entry) {
  for (const [number, seen] of known) {
    if (seen.event.id !== entry.event.id) continue;
    known.set(number, entry);
    return number;
  }
  known.set(known.size + 1, entry);
  return known.size;
}

const parseNumber = (number) => Number(String(number).replace('#', ''));

function lookUp(number) {
  const entry = known.get(parseNumber(number));
  if (!entry) throw new Error(`There is no event ${number}. Call list_events first.`);
  return entry;
}
