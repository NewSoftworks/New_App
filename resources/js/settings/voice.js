import { t } from '../i18n.js';
import { listLocalVoices, pickDefaultVoice } from '../speech.js';
import { $, fillSelect, oneOf } from './fields.js';

const FIELDS = { elevenKey: 'eleven-key', elevenVoiceId: 'eleven-voice', fishKey: 'fish-key', fishVoiceId: 'fish-voice' };
const NEEDED = { windows: [], elevenlabs: ['eleven-key', 'eleven-voice'], fish: ['fish-key', 'fish-voice'] };

export async function setupVoice({ voice }, onProvider) {
  const localVoices = await listLocalVoices();
  const options = localVoices.length ? localVoices.map((v) => [v.name, `${v.name} (${v.lang})`]) : [['', t('noVoices')]];
  fillSelect($('windows-voice'), options, voice.windowsVoice || pickDefaultVoice(localVoices)?.name);
  for (const [field, id] of Object.entries(FIELDS)) $(id).value = voice[field];

  const showPanel = (provider) => {
    for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== provider;
  };
  const provider = oneOf('voice-provider', voice.provider, (chosen) => {
    showPanel(chosen);
    onProvider();
  });
  showPanel(provider());

  const current = () => ({
    provider: provider(),
    windowsVoice: $('windows-voice').value,
    ...Object.fromEntries(Object.entries(FIELDS).map(([field, id]) => [field, $(id).value.trim()])),
  });
  return {
    localVoices,
    provider,
    current,
    read: () => ({ voice: current() }),
    problem() {
      const input = NEEDED[provider()].map($).find((field) => !field.value.trim());
      return input && { input };
    },
  };
}
