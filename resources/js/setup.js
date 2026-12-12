import { listMicrophones } from './microphone.js';
import { closePhrases, parsePhrases } from './wakeword.js';
import { unknownWords } from './vocab.js';
import { PERMISSIONS } from './tools.js';
import { listLocalVoices, pickDefaultVoice, speak } from './speech.js';
import { AI_PROVIDERS } from './ai.js';
import { getSettings } from './config.js';
import { openApp } from './system.js';
import { t } from './i18n.js';
import { setupBubble } from './setup-bubble.js';
import { setupGoogle } from './setup-google.js';
import { setupTeam } from './setup-team.js';

const $ = (id) => document.getElementById(id);
const DEFAULT_PHRASES_HINT = 'hey new, okay new';

export async function runSetup({ listener, userName }) {
  const settings = getSettings();
  const ui = {
    mic: $('mic-select'),
    level: $('mic-level'),
    windowsVoice: $('windows-voice'),
    elevenKey: $('eleven-key'),
    elevenVoice: $('eleven-voice'),
    fishKey: $('fish-key'),
    fishVoice: $('fish-voice'),
    greet: $('greet'),
    name: $('user-name'),
    city: $('city'),
    askFirst: $('ask-first'),
    interrupt: $('interrupt'),
    wake: $('wake-phrases'),
    wakeNote: $('wake-note'),
    tryHint: $('try-hint'),
    aiKey: $('ai-key'),
    aiModel: $('ai-model'),
    aiKeyPage: $('ai-key-page'),
    heard: $('setup-heard'),
    status: $('setup-status'),
    test: $('voice-test'),
    save: $('setup-save'),
    close: $('close'),
  };
  const status = (text) => (ui.status.textContent = text);
  const ai = structuredClone(settings.ai);
  let mic = settings.mic;

  const welcome = !settings.configured;
  $('setup').classList.toggle('welcome', welcome);
  $('setup-title').textContent = t(welcome ? 'welcome' : 'settings');
  ui.save.textContent = t(welcome ? 'start' : 'save');
  $('setup').scrollTop = 0;

  let phrases = parsePhrases(settings.wakePhrases);
  ui.wake.value = settings.wakePhrases;
  ui.city.value = settings.city;
  ui.wake.placeholder = DEFAULT_PHRASES_HINT;

  const checkWake = async () => {
    const typed = parsePhrases(ui.wake.value);
    let problem = '';
    if (!typed.length || typed.some((p) => p.split(' ').length < 2)) problem = t('wakeTwoWords');
    else {
      const [unknown] = await unknownWords(typed);
      if (unknown) problem = t(unknown.ideas.length ? 'wakeUnknown' : 'wakeUnknownNoIdea', { word: unknown.word, ideas: unknown.ideas.join(', ') });
    }
    ui.wakeNote.textContent = problem || t('wakeClose', { phrases: closePhrases(typed).join(', ') });
    ui.wakeNote.classList.toggle('problem', Boolean(problem));
    return problem ? null : typed;
  };
  const showTryHint = () => {
    const strong = document.createElement('b');
    strong.textContent = phrases[0];
    ui.tryHint.replaceChildren(...t('tryHint', { phrase: '{phrase}' }).split('{phrase}').flatMap((part, i) => (i ? [strong, part] : [part])));
  };
  let typing;
  ui.wake.oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(checkWake, 300);
  };
  ui.wake.onchange = async () => {
    const valid = await checkWake();
    if (!valid || valid.join() === phrases.join()) return;
    phrases = valid;
    showTryHint();
    startMic();
  };
  await checkWake();
  showTryHint();

  const switches = [...document.querySelectorAll('[data-permission]')];
  for (const s of switches) s.checked = settings.permissions[s.dataset.permission];
  ui.askFirst.checked = settings.askFirst;
  ui.interrupt.checked = settings.interrupt;
  const pace = segmented('pace', settings.pace);
  const readBubble = setupBubble(settings);
  setupGoogle();
  const readPermissions = () => Object.fromEntries(PERMISSIONS.map((p) => [p, switches.find((s) => s.dataset.permission === p).checked]));

  const voices = await listLocalVoices();
  fillVoices(ui.windowsVoice, voices, settings.voice.windowsVoice || pickDefaultVoice(voices)?.name);
  ui.greet.checked = settings.greet;
  ui.name.value = settings.name || userName;
  ui.name.placeholder = userName;
  const readName = () => ui.name.value.trim() || userName;
  ui.elevenKey.value = settings.voice.elevenKey;
  ui.elevenVoice.value = settings.voice.elevenVoiceId;
  ui.fishKey.value = settings.voice.fishKey;
  ui.fishVoice.value = settings.voice.fishVoiceId;
  const voiceProvider = segmented('voice-provider', settings.voice.provider, (provider) => {
    togglePanels(provider);
    team.refresh();
  });
  togglePanels(voiceProvider());
  const team = setupTeam(settings.team, { windowsVoices: voices, provider: voiceProvider });

  const readVoice = () => ({
    provider: voiceProvider(),
    windowsVoice: ui.windowsVoice.value,
    elevenKey: ui.elevenKey.value.trim(),
    elevenVoiceId: ui.elevenVoice.value.trim(),
    fishKey: ui.fishKey.value.trim(),
    fishVoiceId: ui.fishVoice.value.trim(),
  });

  const storeAiFields = (provider) => {
    ai.keys[provider] = ui.aiKey.value.trim();
    ai.models[provider] = ui.aiModel.value.trim();
  };
  const loadAiFields = (provider) => {
    ui.aiKey.value = ai.keys[provider];
    ui.aiModel.value = ai.models[provider];
    ui.aiModel.placeholder = AI_PROVIDERS[provider].chatModel;
  };
  let shownAi = settings.ai.provider;
  const aiProvider = segmented('ai-provider', settings.ai.provider, (provider) => {
    storeAiFields(shownAi);
    loadAiFields((shownAi = provider));
  });
  loadAiFields(shownAi);
  ui.aiKeyPage.onclick = () => openApp(AI_PROVIDERS[aiProvider()].keysPage);

  const missingField = () => {
    const needed = { windows: [], elevenlabs: [ui.elevenKey, ui.elevenVoice], fish: [ui.fishKey, ui.fishVoice] }[voiceProvider()];
    return [ui.aiKey, ...needed].find((input) => !input.value.trim());
  };
  const askFor = (input) => {
    const row = input.closest('.row');
    row.classList.add('missing');
    input.addEventListener('input', () => row.classList.remove('missing'), { once: true });
    row.scrollIntoView({ block: 'center' });
    input.focus();
    status(t('fillThis', { field: row.querySelector('span').textContent }));
  };

  const startMic = async () => {
    status(t('startingMic'));
    try {
      await listener.start(mic, phrases);
      status(t('listening'));
    } catch (err) {
      status(t('micError', { error: err.message }));
    }
  };

  await startMic();
  await fillMics(ui.mic, mic);

  ui.mic.onchange = () => {
    const option = ui.mic.selectedOptions[0];
    mic = { id: option.value, label: option.textContent };
    startMic();
  };

  const onAudio = ({ detail }) => (ui.level.style.width = `${Math.min(100, detail.level * 400)}%`);
  const onWake = () => {
    ui.heard.textContent = t('heard');
    setTimeout(() => (ui.heard.textContent = ''), 2000);
  };
  listener.addEventListener('audio', onAudio);
  listener.addEventListener('wake', onWake);

  const testVoice = () => speak(t('hello', { name: readName() }), readVoice());
  ui.test.onclick = () => busy(ui, testVoice).catch((err) => status(err.message));

  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const cancel = () => finish(null);
  ui.save.onclick = async () => {
    if (!(await checkWake())) {
      status(ui.wakeNote.textContent);
      ui.wake.focus();
      return;
    }
    const missing = missingField();
    if (missing) return askFor(missing);
    storeAiFields(shownAi);
    finish({
      ...getSettings(),
      ...readBubble(),
      configured: true,
      team: team.read(),
      pace: pace(),
      interrupt: ui.interrupt.checked,
      greet: ui.greet.checked,
      name: readName() === userName ? '' : readName(),
      city: ui.city.value.trim(),
      wakePhrases: parsePhrases(ui.wake.value).join(', '),
      permissions: readPermissions(),
      askFirst: ui.askFirst.checked,
      mic,
      voice: readVoice(),
      ai: { ...ai, provider: aiProvider() },
    });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') cancel();
  };
  ui.close.onclick = cancel;
  addEventListener('keydown', onKey);
  Neutralino.events.on('windowClose', cancel);

  const result = await done;

  Neutralino.events.off('windowClose', cancel);
  removeEventListener('keydown', onKey);
  ui.save.onclick = ui.close.onclick = ui.test.onclick = ui.aiKeyPage.onclick = ui.wake.oninput = ui.wake.onchange = null;
  clearTimeout(typing);
  listener.removeEventListener('audio', onAudio);
  listener.removeEventListener('wake', onWake);
  ui.level.style.width = '0';
  for (const row of document.querySelectorAll('.missing')) row.classList.remove('missing');
  status('');
  return result;
}

function segmented(name, value, onChange) {
  const radios = [...document.querySelectorAll(`input[name="${name}"]`)];
  const selected = () => radios.find((r) => r.checked).value;
  for (const radio of radios) {
    radio.checked = radio.value === value;
    radio.onchange = () => onChange?.(selected());
  }
  if (!radios.some((r) => r.checked)) radios[0].checked = true;
  return selected;
}

function togglePanels(provider) {
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== provider;
}

async function busy(ui, action) {
  ui.test.disabled = ui.save.disabled = true;
  try {
    return await action();
  } finally {
    ui.test.disabled = ui.save.disabled = false;
  }
}

async function fillMics(select, current) {
  const mics = await listMicrophones();
  select.replaceChildren(
    ...mics.map((d, i) => new Option(d.label || t('micFallback', { n: i + 1 }), d.deviceId)),
  );
  const match = mics.find((d) => d.deviceId === current.id) ?? mics.find((d) => d.label === current.label);
  if (match) select.value = match.deviceId;
}

function fillVoices(select, voices, currentName) {
  if (!voices.length) {
    select.replaceChildren(new Option(t('noVoices'), ''));
    return;
  }
  select.replaceChildren(...voices.map((v) => new Option(`${v.name} (${v.lang})`, v.name)));
  if (currentName) select.value = currentName;
}
