import { getSettings, logError, updateSettings } from '../config.js';
import { isConnected, signIn } from '../google.js';
import { t } from '../i18n.js';
import { openApp } from '../system.js';
import { getChannel } from '../youtube.js';
import { $ } from './fields.js';

const CLOUD_CONSOLE = 'https://console.cloud.google.com/auth/clients';

export function setupGoogle() {
  const clientId = $('google-id');
  const clientSecret = $('google-secret');
  const button = $('google-connect');
  const note = $('google-note');
  ({ clientId: clientId.value, clientSecret: clientSecret.value } = getSettings().google);

  const save = (google) => updateSettings({ google: { ...getSettings().google, ...google } });
  const show = (message) => {
    const connected = isConnected(getSettings());
    const { channel } = getSettings().google;
    for (const row of document.querySelectorAll('[data-google]')) row.hidden = (row.dataset.google === 'on') !== connected;
    button.textContent = t(connected ? 'googleDisconnect' : 'googleConnect');
    note.textContent = message ?? (connected ? `${t('googleConnected', { channel: channel || t('noChannel') })} ${getSettings().google.mail ? '' : t('googleNoMail')}` : t('googleHelp'));
  };

  const connect = async () => {
    const id = clientId.value.trim();
    const secret = clientSecret.value.trim();
    if (!id || !secret) return show(t('googleNeedClient'));

    show(t('googleWaiting'));
    const { refreshToken, mail } = await signIn({ clientId: id, clientSecret: secret });
    await save({ clientId: id, clientSecret: secret, refreshToken, mail, channel: '' });
    const channel = await getChannel().catch((err) => void logError('youtube', err));
    await save({ channel: channel?.snippet.title ?? '' });
    show();
  };

  button.onclick = async () => {
    button.disabled = true;
    try {
      if (!isConnected(getSettings())) return await connect();
      await save({ refreshToken: '', mail: false, channel: '' });
      show();
    } catch (err) {
      logError('google', err);
      show(err.message);
    } finally {
      button.disabled = false;
    }
  };
  $('google-console').onclick = () => openApp(CLOUD_CONSOLE);
  show();
}
