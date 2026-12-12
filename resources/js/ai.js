import { getHistory, saveHistory } from './config.js';
import { SCREEN_MARK } from './computer.js';
import { transcribeHere } from './features/offline.js';
import { request } from './http.js';
import { language, t } from './i18n.js';
import { systemPrompt } from './prompt.js';
import { connection, speechProvider } from './providers.js';

const CONTEXT_MESSAGES = 12;
const MAX_ROUNDS = 20;
const VOCABULARY = 'New, script, Python, fichier, dossier, bureau, console, terminal, CMD, PowerShell, commande, code, application, presse-papiers.';

export async function transcribe(ai, audio, { context = '', anyLanguage = false } = {}) {
  const provider = speechProvider(ai);
  if (!provider) return transcribeHere(audio);

  const { baseUrl, headers, speechModel } = connection(ai, provider);
  const form = new FormData();
  form.append('file', audio, 'speech.wav');
  form.append('model', speechModel);
  if (!anyLanguage) {
    form.append('language', language.split('-')[0]);
    if (provider !== 'mistral') form.append('prompt', `${VOCABULARY} ${context}`.slice(0, 600));
  }
  const res = await request(`${baseUrl}/audio/transcriptions`, { method: 'POST', headers, body: form });
  return (await res.json()).text.trim();
}

async function chat({ baseUrl, headers }, body, options) {
  const res = await request(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...options,
  });
  return (await res.json()).choices[0].message;
}

export async function complete(ai, messages, { tools = () => [], runTool, signal, onWait, helper = false } = {}) {
  const service = connection(ai);
  const { chatModel, backupModel } = service;
  let model = helper ? backupModel : chatModel;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    forgetOldResults(messages);
    const available = tools();
    let message;
    try {
      message = await chat(
        service,
        {
          model,
          messages,
          ...(available.length && { tools: available, tool_choice: round < MAX_ROUNDS ? 'auto' : 'none' }),
          ...(model.includes('gpt-oss') && { reasoning_effort: available.length ? 'medium' : 'low' }),
        },
        { signal, onWait },
      );
    } catch (err) {
      if (err.status === 400 && /tool call validation/i.test(err.message)) {
        const names = available.map((tool) => tool.function.name).join(', ');
        messages.push({ role: 'system', content: `That tool call is not valid. The only tools are: ${names}.` });
        continue;
      }
      if (err.status === 413 && shorten(messages)) continue;
      if (err.status === 429 && model !== backupModel) {
        model = backupModel;
        continue;
      }
      throw err;
    }

    if (!message.tool_calls?.length) return withoutThoughts(message.content) || t('tooManySteps');

    messages.push({ role: 'assistant', content: message.content ?? null, tool_calls: message.tool_calls });
    for (const call of message.tool_calls) {
      const result = await runTool(call.function.name, parseArguments(call.function.arguments));
      messages.push({ role: 'tool', tool_call_id: call.id, content: String(result) });
    }
  }
  return t('tooManySteps');
}

export async function describeImage(ai, image, question, { signal, onWait } = {}) {
  const service = connection(ai);
  const message = await chat(
    service,
    {
      model: service.visionModel,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: question },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image}` } },
          ],
        },
      ],
    },
    { signal, onWait },
  );
  return withoutThoughts(message.content);
}

export async function ask(ai, { text, cutOff = '', about, ...options }) {
  const question = { role: 'user', content: text, at: new Date().toISOString() };
  const messages = [
    { role: 'system', content: systemPrompt({ ...about, toolNames: options.tools().map((tool) => tool.function.name) }) },
    ...getHistory().slice(-CONTEXT_MESSAGES).map(({ role, content }) => ({ role, content })),
    ...(cutOff ? [{ role: 'system', content: cutOffNote(cutOff) }] : []),
    { role: 'user', content: text },
  ];
  const reply = await complete(ai, messages, options);
  await saveHistory([...getHistory(), question, { role: 'assistant', content: reply, at: new Date().toISOString() }]);
  return reply;
}

const withoutThoughts = (content) => (content ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();

const cutOffNote = (said) =>
  `The user cut you off while you were talking. They only heard up to: "${said.slice(-300)}". Answer what they say now. If they want you to go on, continue from there without repeating yourself.`;

const FULL_RESULTS = 4;
const OLD_RESULT_CHARS = 300;

function forgetOldResults(messages) {
  const results = messages.filter((m) => m.role === 'tool');
  const lastScreen = results.findLast((m) => m.content.includes(SCREEN_MARK));
  for (const [i, message] of results.entries()) {
    const screenAt = message.content.indexOf(SCREEN_MARK);
    if (screenAt >= 0 && message !== lastScreen) message.content = `${message.content.slice(0, screenAt)}(old screen)`;
    if (i < results.length - FULL_RESULTS) message.content = cut(message.content, OLD_RESULT_CHARS);
  }
}

function shorten(messages) {
  const longest = messages
    .filter((m) => m.role !== 'system' && m.content)
    .reduce((a, b) => (b.content.length > (a?.content.length ?? 0) ? b : a), null);
  if (!longest || longest.content.length < 1000) return false;
  longest.content = cut(longest.content, longest.content.length / 2);
  return true;
}

const cut = (text, max) => (text.length > max + 20 ? `${text.slice(0, max)} (cut here)` : text);

function parseArguments(json) {
  try {
    return JSON.parse(json || '{}') ?? {};
  } catch {
    return {};
  }
}
