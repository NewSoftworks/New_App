import { t } from './i18n.js';

export const OFFLINE_MODEL = 'new-offline';
export const OLLAMA = 'http://127.0.0.1:11434';

export const AI_PROVIDERS = {
  groq: {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keysPage: 'https://console.groq.com/keys',
    chatModel: 'openai/gpt-oss-120b',
    backupModel: 'openai/gpt-oss-20b',
    visionModel: 'qwen/qwen3.8-27b',
    speechModel: 'whisper-large-v3',
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keysPage: 'https://platform.openai.com/api-keys',
    chatModel: 'gpt-6-luna',
    speechModel: 'gpt-transcribe',
  },
  anthropic: {
    name: 'Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    keysPage: 'https://platform.claude.com/settings/keys',
    chatModel: 'claude-sonnet-5-5',
    backupModel: 'claude-haiku-5-5',
    headers: { 'anthropic-dangerous-direct-browser-access': 'true' },
  },
  gemini: {
    name: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keysPage: 'https://aistudio.google.com/apikey',
    chatModel: 'gemini-4-hydrogen',
    backupModel: 'gemini-3.5-flash-lite',
  },
  mistral: {
    name: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    keysPage: 'https://console.mistral.ai/api-keys',
    chatModel: 'mistral-small-latest',
    speechModel: 'voxtral-mini-transcribe-latest',
  },
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    keysPage: 'https://platform.deepseek.com/api_keys',
    chatModel: 'deepseek-flash',
  },
  xai: {
    name: 'Grok',
    baseUrl: 'https://api.x.ai/v1',
    keysPage: 'https://console.x.ai',
    chatModel: 'grok-4.7',
    backupModel: 'grok-4.3',
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keysPage: 'https://openrouter.ai/settings/keys',
    chatModel: 'openai/gpt-6-luna',
    backupModel: 'qwen/qwen3.8-flash',
  },
  ollama: {
    name: 'Ollama',
    baseUrl: `${OLLAMA}/v1`,
    keysPage: 'https://ollama.com/download',
    chatModel: OFFLINE_MODEL,
    keyless: true,
  },
  custom: { name: '', baseUrl: '', keysPage: '', chatModel: '', keyless: true },
};

export const SPEECH_PROVIDERS = Object.keys(AI_PROVIDERS).filter((id) => AI_PROVIDERS[id].speechModel);

export function connection(ai, provider = ai.provider) {
  const preset = AI_PROVIDERS[provider];
  const apiKey = ai.keys[provider] ?? '';
  const baseUrl = (preset?.baseUrl || ai.customUrl).trim().replace(/\/+$/, '');
  if (!preset || !baseUrl || (!apiKey && !preset.keyless)) throw new Error(t('needAiKey'));
  const chatModel = ai.models[provider] || preset.chatModel;
  return {
    baseUrl,
    chatModel,
    backupModel: preset.backupModel ?? chatModel,
    visionModel: preset.visionModel ?? chatModel,
    speechModel: preset.speechModel,
    headers: { ...(apiKey && { Authorization: `Bearer ${apiKey}` }), ...preset.headers },
  };
}

export function speechProvider(ai) {
  if (ai.speech === 'local') return null;
  if (ai.speech !== 'auto') return ai.speech;
  return [ai.provider, ...SPEECH_PROVIDERS].find((id) => SPEECH_PROVIDERS.includes(id) && ai.keys[id]) ?? null;
}

export async function listModels(ai) {
  const { baseUrl, headers } = connection(ai);
  const res = await fetch(`${baseUrl}/models`, { headers });
  if (!res.ok) return [];
  const { data = [] } = await res.json();
  return data.map(({ id }) => id.replace(/^models\//, '')).sort();
}
