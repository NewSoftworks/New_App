import { getSettings } from '../config.js';
import { normalize } from '../interrupt.js';
import { sendRequest } from '../native.js';

const MAX_LISTED = 60;
const USEFUL = ['light', 'switch', 'climate', 'cover', 'fan', 'media_player', 'scene', 'script', 'lock', 'vacuum', 'sensor', 'binary_sensor', 'input_boolean'];

export const hasHome = ({ home }) => Boolean(home.url && home.token);

async function homeAssistant(path, body) {
  const { url, token } = getSettings().home;
  const { status, body: text } = await sendRequest({
    method: body ? 'POST' : 'GET',
    url: `${url.replace(/\/+$/, '')}/api/${path}`,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (status === 401) throw new Error('Home Assistant refused the token in Settings.');
  if (status >= 400) throw new Error(`Home Assistant: HTTP ${status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

export async function listDevices(find = '') {
  const states = await homeAssistant('states');
  const matching = states
    .map(({ entity_id: id, state, attributes }) => ({ id, state, name: attributes.friendly_name ?? id, unit: attributes.unit_of_measurement ?? '' }))
    .filter(({ id, name }) => USEFUL.includes(id.split('.')[0]) && normalize(`${name} ${id}`).includes(normalize(find)));
  const lines = matching.slice(0, MAX_LISTED).map(({ id, name, state, unit }) => `${id} "${name}": ${state}${unit}`);
  if (matching.length > MAX_LISTED) lines.push(`(${matching.length - MAX_LISTED} more: use find)`);
  return lines.join('\n') || 'No device matches.';
}

export async function controlDevice({ device = '', service = '', data = {} }) {
  const [domain] = device.split('.');
  if (!/^[a-z_]+\.[a-z0-9_]+$/.test(device) || !/^[a-z_]+$/.test(service)) return 'Error: give a device id from list_devices and a service like turn_on.';
  await homeAssistant(`services/${domain}/${service}`, { ...data, entity_id: device });
  return 'Done.';
}
