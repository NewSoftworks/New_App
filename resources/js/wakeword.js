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

    const deviceId = await findDeviceId(mic);
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    const context = new AudioContext();
    await context.resume();

    const recognizer = new this.#model.KaldiRecognizer(context.sampleRate, grammarFor(this.#commands));
    recognizer.setWords(true);
    recognizer.on('result', (m) => this.#check(m.result.result ?? []));

    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = ({ inputBuffer }) => {
      recognizer.acceptWaveform(inputBuffer);
      const samples = inputBuffer.getChannelData(0).slice();
      this.dispatchEvent(
        new CustomEvent('audio', { detail: { samples, sampleRate: context.sampleRate, level: rms(samples) } }),
      );
    };
    source.connect(processor);
    processor.connect(context.destination);

    this.#audio = { context, stream, source, processor, recognizer };
  }

  async stop() {
    if (!this.#audio) return;
    const { context, stream, source, processor, recognizer } = this.#audio;
    this.#audio = null;

    processor.onaudioprocess = null;
    source.disconnect();
    processor.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    recognizer.remove();
    await context.close();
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

export async function listMicrophones() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput');
}

async function findDeviceId(mic) {
  if (!mic?.id && !mic?.label) return undefined;
  const mics = await listMicrophones();
  const match = mics.find((d) => d.deviceId === mic.id) ?? mics.find((d) => d.label && d.label === mic.label);
  return match?.deviceId;
}

function rms(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}
