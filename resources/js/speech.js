import { language as systemLanguage, t } from './i18n.js';
import * as elevenlabs from './elevenlabs.js';
import * as fish from './fish.js';

export { systemLanguage };

export const VOICE_TAGS = {
  windows: null,
  elevenlabs: '[laughs], [chuckles], [sighs], [whispers], [excited], [curious], [sarcastic]',
  fish: '[laughing], [chuckling], [sighing], [whispering], [excited], [happy], [surprised]',
};

const CUES = /\[[^\]]*\]|<\/?[a-z]+>/gi;
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;

export function displayText(text) {
  return tidy(text.replace(CUES, ''));
}

function spokenText(text, provider) {
  return tidy(VOICE_TAGS[provider] ? text : text.replace(CUES, ''));
}

function tidy(text) {
  return text.replace(EMOJI, '').replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/\s{2,}/g, ' ').trim();
}

const audioCache = new Map();

export function startSpeaking(text, voice, { cache = false, signal } = {}) {
  const spoken = spokenText(text, voice.provider);
  const player =
    voice.provider === 'windows'
      ? windowsPlayer(spoken, voice.windowsVoice)
      : audioPlayer(spoken, () => cloudAudio(spoken, voice, cache));
  if (signal?.aborted) player.stop();
  signal?.addEventListener('abort', player.stop, { once: true });
  return player;
}

export const speak = (text, voice, options) => startSpeaking(text, voice, options).done;

async function cloudAudio(text, voice, cache) {
  const key = JSON.stringify([voice.provider, voice.elevenVoiceId, voice.fishVoiceId, text]);
  const audio = audioCache.get(key) ?? (await synthesize(text, voice));
  if (cache) audioCache.set(key, audio);
  return audio;
}

function synthesize(text, voice) {
  if (voice.provider === 'elevenlabs') {
    requireKeys(voice.elevenKey, voice.elevenVoiceId);
    return elevenlabs.synthesize({ apiKey: voice.elevenKey, voiceId: voice.elevenVoiceId, text });
  }
  requireKeys(voice.fishKey, voice.fishVoiceId);
  return fish.synthesize({ apiKey: voice.fishKey, voiceId: voice.fishVoiceId, text, language: systemLanguage });
}

function requireKeys(...values) {
  if (values.some((v) => !v)) throw new Error(t('needVoiceKey'));
}

function sentenceStart(text, position) {
  const before = text.slice(0, position);
  const breaks = [...before.matchAll(/[.!?…:]\s+/g)];
  const last = breaks.at(-1);
  return last ? last.index + last[0].length : 0;
}

function audioPlayer(text, load) {
  const audio = new Audio();
  let paused = false;
  let stopped = false;
  let finish, fail;
  const ended = new Promise((resolve, reject) => ([finish, fail] = [resolve, reject]));
  audio.onended = finish;
  audio.onerror = () => fail(new Error(t('playbackError')));
  const play = () => audio.play().catch((err) => paused || stopped || fail(err));
  const progress = () => (audio.duration > 0 ? audio.currentTime / audio.duration : 0);

  const run = async () => {
    const blob = await load();
    if (stopped) return;
    audio.src = URL.createObjectURL(blob);
    if (!paused) play();
    await ended.finally(() => URL.revokeObjectURL(audio.src));
  };

  return {
    done: run(),
    said: () => text.slice(0, Math.round(progress() * text.length)),
    pause() {
      paused = true;
      audio.pause();
    },
    resume() {
      paused = false;
      if (!audio.src) return;
      audio.currentTime = (sentenceStart(text, progress() * text.length) / text.length) * audio.duration || 0;
      play();
    },
    stop() {
      stopped = true;
      audio.pause();
      finish();
    },
  };
}

function windowsPlayer(text, voiceName) {
  let run = 0;
  let position = 0;
  let finish;
  const done = new Promise((resolve) => (finish = resolve));

  const play = async (from) => {
    const mine = ++run;
    const voice = await findVoice(voiceName);
    if (mine !== run) return;
    const utterance = new SpeechSynthesisUtterance(text.slice(from));
    utterance.lang = voice?.lang ?? systemLanguage;
    if (voice) utterance.voice = voice;
    utterance.onboundary = (e) => mine === run && (position = from + e.charIndex);
    utterance.onend = utterance.onerror = () => {
      if (mine !== run) return;
      position = text.length;
      finish();
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  };
  const silence = () => {
    run++;
    speechSynthesis.cancel();
  };

  play(0);
  return {
    done,
    said: () => text.slice(0, position),
    pause: silence,
    resume: () => play(sentenceStart(text, position)),
    stop() {
      silence();
      finish();
    },
  };
}

const baseLanguage = (tag) => tag.split('-')[0].toLowerCase();

export async function listLocalVoices() {
  const local = () => speechSynthesis.getVoices().filter((v) => v.localService);
  if (local().length) return local();

  await new Promise((resolve) => {
    speechSynthesis.addEventListener('voiceschanged', resolve, { once: true });
    setTimeout(resolve, 1500);
  });
  return local();
}

export function pickDefaultVoice(voices, lang = systemLanguage) {
  return (
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
    voices.find((v) => baseLanguage(v.lang) === baseLanguage(lang)) ??
    voices.find((v) => v.default) ??
    voices[0]
  );
}

async function findVoice(name) {
  const voices = await listLocalVoices();
  return voices.find((v) => v.name === name) ?? pickDefaultVoice(voices);
}
