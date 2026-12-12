import { getSettings, updateSettings } from '../config.js';
import { listDevices } from '../features/home.js';
import { controlObs } from '../features/obs.js';
import { remoteLinks, renewRemote, startRemote, stopRemote } from '../features/remote.js';
import { t } from '../i18n.js';
import { writeClipboard } from '../system.js';
import { $ } from './fields.js';

export function setupConnections({ obs, home }, { person }) {
  setupPhone(person);
  $('obs-address').value = obs.address;
  $('obs-password').value = obs.password;
  $('home-url').value = home.url;
  $('home-token').value = home.token;
  const read = () => ({
    obs: { address: $('obs-address').value.trim() || '127.0.0.1:4455', password: $('obs-password').value },
    home: { url: $('home-url').value.trim(), token: $('home-token').value.trim() },
  });

  const test = (button, note, action) => {
    $(button).onclick = async () => {
      $(button).disabled = true;
      $(note).textContent = t('testing');
      try {
        await updateSettings(read());
        $(note).textContent = await action();
      } catch (err) {
        $(note).textContent = err.message;
      } finally {
        $(button).disabled = false;
      }
    };
  };
  $('obs-note').textContent = t('obsNote');
  $('home-note').textContent = t('homeNote');
  test('obs-test', 'obs-note', async () => (await controlObs({ action: 'status' })) && t('works'));
  test('home-test', 'home-note', async () => (await listDevices()) && t('works'));
  return { read };
}

function setupPhone(person) {
  const on = $('remote');
  on.checked = getSettings().remote.on;

  const show = (problem) => {
    const [link] = remoteLinks();
    $('remote-panel').hidden = !on.checked || !link;
    $('remote-note').textContent = problem ?? t(on.checked ? (link ? 'remoteScan' : 'remoteNoNetwork') : 'remoteNote');
    if (link) drawCode($('remote-code'), link);
  };
  on.onchange = async () => {
    on.disabled = true;
    try {
      await updateSettings({ remote: { ...getSettings().remote, on: on.checked } });
      await (on.checked ? startRemote(person) : stopRemote());
      show();
    } catch (err) {
      show(err.message);
    } finally {
      on.disabled = false;
    }
  };
  $('remote-copy').onclick = () => writeClipboard(remoteLinks()[0]);
  $('remote-renew').onclick = async () => {
    await renewRemote();
    show();
  };
  show();
}

function drawCode(image, text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  image.src = code.createDataURL(5, 10);
}
