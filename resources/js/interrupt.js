import { parsePhrases } from './wakeword.js';

const LEARN_CHUNKS = 8;
const PEAK_CHUNKS = 35;
const VOICE_CHUNKS = 4;
const MIN_LEVEL = 0.028;

export function watchForVoice(listener, caution = 1) {
  const recent = [];
  let onAudio, onWake;
  const heard = new Promise((resolve) => {
    onAudio = ({ detail }) => {
      recent.push(detail);
      if (recent.length > PEAK_CHUNKS) recent.shift();
      if (recent.length < LEARN_CHUNKS + VOICE_CHUNKS) return;
      const own = Math.max(...recent.slice(0, -VOICE_CHUNKS).map((c) => c.level));
      const threshold = Math.max(MIN_LEVEL, own * 1.4) * caution;
      const loud = recent.slice(-VOICE_CHUNKS).filter((c) => c.level > threshold).length;
      if (loud >= VOICE_CHUNKS - 1) resolve(recent.slice(-VOICE_CHUNKS - 2).map((c) => c.samples));
    };
    onWake = () => resolve([]);
  });
  listener.addEventListener('audio', onAudio);
  listener.addEventListener('wake', onWake);
  return {
    heard,
    stop() {
      listener.removeEventListener('audio', onAudio);
      listener.removeEventListener('wake', onWake);
    },
  };
}

const YES = ['ok', 'oui', 'ouais', 'd accord', 'yes', 'yeah'];
const GO_ON = [
  ...YES, 'continue', 'continues', 'vas y', 'vas y continue', 'reprends', 'non continue', 'oui continue', 'ok continue', 'pardon continue',
  'rien', 'non rien', 'hum', 'hmm', 'mhm', 'go on', 'go ahead', 'keep going', 'carry on', 'sigue', 'weiter', 'continua',
];
const HUSH = [
  'stop', 'attends', 'attend', 'attends attends', 'chut', 'tais toi', 'ta gueule', 'ferme la', 'c est bon', 'arrete', 'une seconde',
  'wait', 'shut up', 'be quiet', 'hold on', 'enough', 'para', 'espera', 'basta', 'warte',
];
const MADE_UP = /sous-?titr|amara\.org|merci d.avoir regard|thanks? (you )?for watching|subtitles by/i;

export const isNoise = (words) => MADE_UP.test(words);

export function judge(words, { said, full, wakePhrases }) {
  const plain = normalize(words);
  if (YES.includes(plain) && /\?\W*$/.test(full) && said.length > full.length * 0.7) return 'talk';
  if (!plain || isNoise(words) || GO_ON.includes(plain)) return 'goOn';
  if (HUSH.includes(plain) || parsePhrases(wakePhrases).includes(plain)) return 'hush';

  const own = new Set(normalize(said).split(' ').slice(-25));
  const heard = plain.split(' ');
  return heard.filter((word) => own.has(word)).length >= heard.length * 0.75 ? 'goOn' : 'talk';
}

export const normalize = (text = '') =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
