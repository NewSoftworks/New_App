import { openMicrophone } from './microphone.js';

const MODEL_URL = '/models/wake-model.tar.gz';

export const DEFAULT_WAKE_PHRASES = 'hey new, okay new';
const CLOSE_WORDS = ['close', 'stop', 'bye'];

export function parsePhrases(text) {
  return text
    .split(',')
    .map((p) => p.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function closePhrases(wakePhrases) {
  const name = wakePhrases[0]?.split(' ').pop() ?? 'new';
  return CLOSE_WORDS.map((word) => `${word} ${name}`);
}

const COMMON_DECOYS = ['you', 'now', 'no', 'hello', 'so', 'hey', 'okay'];

function grammarFor(commands) {
  const phrases = commands.flatMap((c) => c.phrases);
  const words = phrases.flatMap((p) => p.split(' '));
  return JSON.stringify([...new Set([...phrases, ...words, ...COMMON_DECOYS]), '[unk]']);
}

const MIN_CONFIDENCE = 0.9;
const COOLDOWN_MS = 2500;

export class WakeWordListener extends EventTarget {
  #model = null;
  #audio = null;
  #lastHeard = {};
  #commands = [];

  async start(mic, wakePhrases = parsePhrases(DEFAULT_WAKE_PHRASES)) {
    await this.stop();
    this.#commands = [
      { event: 'wake', phrases: wakePhrases },
      { event: 'close', phrases: closePhrases(wakePhrases) },
    ];
    this.#model ??= await Vosk.createModel(MODEL_URL);

    const microphone = await openMicrophone(mic);
    const { sampleRate } = microphone;
    const recognizer = new this.#model.KaldiRecognizer(sampleRate, grammarFor(this.#commands));
    recognizer.setWords(true);
    recognizer.on('result', (m) => this.#check(m.result.result ?? []));

    microphone.listen((samples) => {
      recognizer.acceptWaveformFloat(samples, sampleRate);
      this.dispatchEvent(new CustomEvent('audio', { detail: { samples, sampleRate, level: rms(samples) } }));
    });
    this.#audio = { microphone, recognizer };
  }

  async stop() {
    if (!this.#audio) return;
    const { microphone, recognizer } = this.#audio;
    this.#audio = null;
    await microphone.close();
    recognizer.remove();
  }

  #check(words) {
    const now = Date.now();
    for (const { event, phrases } of this.#commands) {
      const heard = phrases.some((phrase) => containsSurely(words, phrase.split(' ')));
      if (!heard || now - (this.#lastHeard[event] ?? 0) < COOLDOWN_MS) continue;
      this.#lastHeard[event] = now;
      this.dispatchEvent(new Event(event));
    }
  }
}

function containsSurely(words, phrase) {
  for (let i = 0; i + phrase.length <= words.length; i++) {
    if (phrase.every((word, j) => words[i + j].word === word && words[i + j].conf >= MIN_CONFIDENCE)) return true;
  }
  return false;
}

function rms(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}
