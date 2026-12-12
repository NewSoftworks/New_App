import { google } from './google.js';
import { language, t } from './i18n.js';

const DATA = 'https://www.googleapis.com/youtube/v3';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const METRICS = ['views', 'estimatedMinutesWatched', 'averageViewDuration', 'subscribersGained', 'subscribersLost', 'likes', 'comments'];
const LATEST_VIDEOS = 8;
const MOST_VIDEOS = 25;
const DAY_MS = 86400000;

export async function getChannel() {
  const { items = [] } = await google(`${DATA}/channels`, {
    params: { part: 'snippet,statistics,contentDetails', mine: true },
  });
  return items[0] ?? null;
}

export async function channelStats(days) {
  const channel = await getChannel();
  if (!channel) return { text: 'This Google account has no YouTube channel.', cards: [] };

  const [now, before, videos] = await Promise.all([
    period(days, 0),
    period(days, days),
    latestVideos(channel.contentDetails.relatedPlaylists.uploads),
  ]);
  const { subscriberCount, viewCount, videoCount } = channel.statistics;
  const line = (name, metric) => `${name}: ${now[metric]} (the ${days} days before: ${before[metric]})`;

  return {
    text: [
      `Channel "${channel.snippet.title}": ${subscriberCount} subscribers, ${viewCount} views in total, ${videoCount} videos.`,
      `Last ${days} days (YouTube needs 2 to 3 days to count everything):`,
      line('Views', 'views'),
      line('Minutes watched', 'estimatedMinutesWatched'),
      line('Average view, seconds', 'averageViewDuration'),
      line('Subscribers gained', 'subscribersGained'),
      line('Subscribers lost', 'subscribersLost'),
      line('Likes', 'likes'),
      line('Comments', 'comments'),
      'Latest videos:',
      ...videos,
    ].join('\n'),
    cards: [
      { label: t('statSubscribers'), value: compact(subscriberCount) },
      { label: t('statViews', { days }), value: compact(now.views) },
      { label: t('statHours', { days }), value: compact(now.estimatedMinutesWatched / 60) },
      { label: t('statGained', { days }), value: signed(now.subscribersGained - now.subscribersLost) },
    ],
  };
}

export async function bestVideos() {
  const channel = await getChannel();
  if (!channel) return 'This Google account has no YouTube channel.';
  const date = (back) => new Date(Date.now() - back * DAY_MS).toISOString().slice(0, 10);
  const { rows = [] } = await google(ANALYTICS, {
    params: {
      ids: 'channel==MINE', startDate: date(365), endDate: date(1), dimensions: 'video', sort: '-views', maxResults: MOST_VIDEOS,
      metrics: 'views,averageViewPercentage,likes,subscribersGained',
    },
  });
  if (!rows.length) return 'No video was watched this year.';
  const { items } = await google(`${DATA}/videos`, { params: { part: 'snippet', id: rows.map(([id]) => id).join(',') } });
  const lines = rows.flatMap(([id, views, watched, likes, gained]) => {
    const video = items.find((item) => item.id === id);
    return video ? `"${video.snippet.title}": ${views} views, ${Math.round(watched)}% watched, ${likes} likes, ${gained} subscribers gained` : [];
  });
  return `Videos of this year, from most to least viewed:\n${lines.join('\n')}\n\nDescription of the best one:\n${items.find((i) => i.id === rows[0][0])?.snippet.description.slice(0, 600) ?? ''}`;
}

async function period(days, ago) {
  const date = (back) => new Date(Date.now() - back * DAY_MS).toISOString().slice(0, 10);
  const { rows } = await google(ANALYTICS, {
    params: { ids: 'channel==MINE', startDate: date(ago + days), endDate: date(ago + 1), metrics: METRICS.join(',') },
  });
  return Object.fromEntries(METRICS.map((metric, i) => [metric, rows?.[0]?.[i] ?? 0]));
}

async function latestVideos(playlistId) {
  const { items = [] } = await google(`${DATA}/playlistItems`, {
    params: { part: 'contentDetails', playlistId, maxResults: LATEST_VIDEOS },
  }).catch(() => ({}));
  if (!items.length) return ['(none)'];

  const { items: videos } = await google(`${DATA}/videos`, {
    params: { part: 'snippet,statistics', id: items.map((i) => i.contentDetails.videoId).join(',') },
  });
  return videos.map(
    ({ snippet, statistics: s }) =>
      `"${snippet.title}" (${snippet.publishedAt.slice(0, 10)}): ${s.viewCount ?? 0} views, ${s.likeCount ?? 0} likes, ${s.commentCount ?? 0} comments`,
  );
}

const compact = (number) =>
  new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 }).format(Number(number));
const signed = (number) => new Intl.NumberFormat(language, { signDisplay: 'exceptZero' }).format(number);
