import { language } from './i18n.js';
import { base64ToBytes, isWindows, psString, shString } from './platform.js';
import { runCommand } from './system.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const MAX_PAGE_CHARS = 5000;
const MAX_RESULTS = 10;
const RESEARCH_CHARS_PER_PAGE = 1500;
const PARALLEL_DOWNLOADS = 5;
const DOWNLOAD_TIMEOUT_S = 20;
const MAX_DOWNLOAD_MB = 3;

const CONDITIONS = {
  0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog',
  51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 56: 'freezing drizzle', 57: 'freezing drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'light showers', 81: 'showers',
  82: 'violent showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm',
  96: 'thunderstorm with hail', 99: 'thunderstorm with heavy hail',
};

export async function weather(place) {
  const lang = language.split('-')[0];
  const geo = await getJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=${lang}`,
  );
  const spot = geo.results?.[0];
  if (!spot) return `No place called "${place}" was found.`;

  const forecast = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${spot.latitude}&longitude=${spot.longitude}` +
      '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=3',
  );
  const { current, daily } = forecast;
  return JSON.stringify({
    place: [spot.name, spot.admin1, spot.country].filter(Boolean).join(', '),
    now: {
      time: current.time,
      temperature_c: current.temperature_2m,
      feels_like_c: current.apparent_temperature,
      conditions: CONDITIONS[current.weather_code] ?? 'unknown',
      wind_kmh: current.wind_speed_10m,
      precipitation_mm: current.precipitation,
    },
    days: daily.time.map((date, i) => ({
      date,
      min_c: daily.temperature_2m_min[i],
      max_c: daily.temperature_2m_max[i],
      rain_chance_percent: daily.precipitation_probability_max[i],
      conditions: CONDITIONS[daily.weather_code[i]] ?? 'unknown',
    })),
  });
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather service error (HTTP ${res.status})`);
  return res.json();
}

export async function searchWeb(query) {
  const results = await findResults(query);
  return results.length ? JSON.stringify(results.slice(0, 6)) : `No results for "${query}".`;
}

export async function researchWeb(query, pages = MAX_RESULTS) {
  const results = (await findResults(query)).slice(0, Math.min(Math.max(1, pages), MAX_RESULTS));
  if (!results.length) return `No results for "${query}".`;

  const read = await mapLimited(results, PARALLEL_DOWNLOADS, async (result) => {
    try {
      const { text } = await pageText(result.url, RESEARCH_CHARS_PER_PAGE);
      return `## ${result.title}\n${result.url}\n${text || result.snippet}`;
    } catch {
      return `## ${result.title}\n${result.url}\n${result.snippet}`;
    }
  });
  return read.join('\n\n');
}

async function findResults(query) {
  const html = await download(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const results = [...doc.querySelectorAll('.result:not(.result--ad)')]
    .map((result) => {
      const link = result.querySelector('a.result__a');
      if (!link) return null;
      return {
        title: clean(link.textContent),
        url: realAddress(link.getAttribute('href')),
        snippet: clean(result.querySelector('.result__snippet')?.textContent ?? ''),
      };
    })
    .filter(Boolean)
    .slice(0, MAX_RESULTS);
  return results;
}

function realAddress(href = '') {
  const target = new URL(href, 'https://duckduckgo.com').searchParams.get('uddg');
  return target ?? href;
}

export async function readPage(url) {
  const { title, address, text } = await pageText(url, MAX_PAGE_CHARS);
  return `${title}\n${address}\n\n${text || '(no readable text on this page)'}`;
}

async function pageText(url, maxChars) {
  const address = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const html = (await download(address)).replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>|<br\s*\/?>/gi, '$&\n');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, noscript, svg, nav, footer, header, form, iframe, aside').forEach((el) => el.remove());

  const main = doc.querySelector('article, main, [role="main"]') ?? doc.body;
  const text = (main?.textContent ?? '')
    .split('\n')
    .map(clean)
    .filter(Boolean)
    .join('\n');
  return {
    title: clean(doc.title),
    address,
    text: text.length > maxChars ? `${text.slice(0, maxChars)}\n[page cut off here]` : text,
  };
}

const windowsDownload = (url) => `
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
try {
  $res = Invoke-WebRequest -UseBasicParsing -Uri ${psString(url)} -UserAgent ${psString(USER_AGENT)} -TimeoutSec ${DOWNLOAD_TIMEOUT_S}
  $bytes = $res.RawContentStream.ToArray()
  if ($bytes.Length -gt ${MAX_DOWNLOAD_MB}MB) { $cut = New-Object byte[] ${MAX_DOWNLOAD_MB}MB; [Array]::Copy($bytes, $cut, ${MAX_DOWNLOAD_MB}MB); $bytes = $cut }
  'B64:' + [Convert]::ToBase64String($bytes)
} catch { 'ERR:' + $_.Exception.Message }`;

const unixDownload = (url) => `
page=$(mktemp)
if problem=$(curl -sSfL --max-time ${DOWNLOAD_TIMEOUT_S} -A ${shString(USER_AGENT)} -o "$page" ${shString(url)} 2>&1)
then printf 'B64:'; head -c ${MAX_DOWNLOAD_MB * 1024 * 1024} "$page" | base64 | tr -d '\\n'
else printf 'ERR:%s' "$problem"; fi
rm -f "$page"`;

async function download(url) {
  const { output } = await runCommand(
    (isWindows ? windowsDownload : unixDownload)(url),
    { timeoutMs: 30000, maxOutput: 5_000_000 },
  );
  const line = output.split(/\r?\n/).find((l) => l.startsWith('B64:') || l.startsWith('ERR:'));
  if (!line || line.startsWith('ERR:')) throw new Error(line?.slice(4).trim() || `Could not load ${url}`);
  return decode(base64ToBytes(line.slice(4)));
}

function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

async function mapLimited(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const clean = (text) => text.replace(/\s+/g, ' ').trim();
