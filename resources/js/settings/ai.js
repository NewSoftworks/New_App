import { hasSpeechModel, installOfflineAi, installSpeechModel, ollamaModels } from '../features/offline.js';
import { t } from '../i18n.js';
import { AI_PROVIDERS, OFFLINE_MODEL, SPEECH_PROVIDERS, listModels } from '../providers.js';
import { openApp } from '../system.js';
import { $, fillSelect } from './fields.js';

export function setupAi(settings) {
  const ai = structuredClone(settings.ai);
  const provider = $('ai-provider');
  const key = $('ai-key');
  const model = $('ai-model');
  const url = $('ai-url');
  fillSelect(provider, Object.entries(AI_PROVIDERS).map(([id, { name }]) => [id, name || t('aiCustom')]), ai.provider);
  fillSelect(
    $('ai-speech'),
    [['auto', t('speechAuto')], ...SPEECH_PROVIDERS.map((id) => [id, AI_PROVIDERS[id].name]), ['local', t('speechLocal')]],
    ai.speech,
  );
  url.value = ai.customUrl;

  let shown = provider.value;
  const store = () => {
    ai.keys[shown] = key.value.trim();
    ai.models[shown] = model.value.trim();
    ai.customUrl = url.value.trim();
  };
  const show = () => {
    shown = provider.value;
    const { chatModel, keysPage, keyless } = AI_PROVIDERS[shown];
    key.value = ai.keys[shown] ?? '';
    model.value = ai.models[shown] ?? '';
    model.placeholder = chatModel;
    $('ai-models').replaceChildren();
    $('ai-url-row').hidden = shown !== 'custom';
    $('ai-key-row').hidden = shown === 'ollama';
    $('ai-key-page').hidden = !keysPage;
    $('ai-key-page').textContent = t(keyless ? 'getOllama' : 'getKey');
    key.placeholder = keyless ? t('optional') : '';
  };
  provider.onchange = () => {
    store();
    show();
  };
  show();
  $('ai-key-page').onclick = () => openApp(AI_PROVIDERS[shown].keysPage);
  model.onfocus = async () => {
    if ($('ai-models').children.length) return;
    store();
    const asked = shown;
    const ids = await listModels({ ...ai, provider: asked }).catch(() => []);
    if (asked === shown) $('ai-models').replaceChildren(...ids.map((id) => new Option(id, id)));
  };
  setupOffline(settings);

  return {
    read() {
      store();
      return { ai: { ...ai, provider: provider.value, speech: $('ai-speech').value }, offline: $('offline').checked };
    },
    problem() {
      if ($('offline').checked || key.value.trim()) return null;
      if (shown === 'custom') return url.value.trim() ? null : { input: url };
      return AI_PROVIDERS[shown].keyless ? null : { input: key };
    },
  };
}

function setupOffline({ offline }) {
  const button = $('offline-setup');
  const note = $('offline-note');
  $('offline').checked = offline;

  const check = async () => {
    const [models, speech] = await Promise.all([ollamaModels(), hasSpeechModel()]);
    const ready = models?.includes(OFFLINE_MODEL) && speech;
    note.textContent = t(ready ? 'offlineReady' : models ? 'offlineMissing' : 'offlineNoOllama');
    button.hidden = ready;
    button.textContent = t(models ? 'offlineDownload' : 'getOllama');
    button.onclick = models ? install : () => openApp(AI_PROVIDERS.ollama.keysPage);
  };
  const install = async () => {
    button.disabled = true;
    try {
      note.textContent = t('offlineSpeech');
      await installSpeechModel();
      await installOfflineAi((percent) => (note.textContent = t('offlineProgress', { percent })));
      await check();
    } catch (err) {
      note.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
  $('offline').onchange = check;
  check();
}
