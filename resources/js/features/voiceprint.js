import { getSettings, logError } from '../config.js';
import { retry } from '../files.js';
import { resample } from '../recorder.js';
import { BANDS, filterBank } from './fbank.js';
import { download, modelAddress, sizeOf } from './models.js';

const MODEL_URL = 'https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM/resolve/main/voxceleb_resnet34_LM.onnx';
const MODEL_FILE = 'voice.onnx';
const MODEL_BYTES = 26530309;
const RATE = 16000;
const SAMPLES_WANTED = 5;
const SAME_PERSON = 0.5;
const QUIET = 0.08;

let session = null;

async function findModel() {
  if ((await sizeOf(MODEL_FILE)) !== MODEL_BYTES) await download(MODEL_URL, MODEL_FILE);
  if ((await sizeOf(MODEL_FILE)) !== MODEL_BYTES) throw new Error('The voice model could not be downloaded.');
  return modelAddress(MODEL_FILE);
}

function openSession() {
  session ??= (async () => {
    const ort = await retry(() => import('/vendor/ort.wasm.min.mjs'));
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = '/vendor/';
    const model = await ort.InferenceSession.create(await findModel());
    return { ort, model };
  })().catch((err) => {
    session = null;
    throw err;
  });
  return session;
}

function withoutSilence(samples) {
  const step = RATE / 50;
  const levels = [];
  for (let i = 0; i + step <= samples.length; i += step) levels.push(Math.hypot(...samples.subarray(i, i + step)));
  const loud = Math.max(...levels) * QUIET;
  const first = levels.findIndex((level) => level > loud);
  const last = levels.findLastIndex((level) => level > loud);
  return samples.slice(Math.max(0, first - 5) * step, (last + 6) * step);
}

const unit = (vector) => {
  const length = Math.hypot(...vector);
  return vector.map((v) => v / length);
};

export async function voiceOf({ samples, sampleRate }) {
  const { ort, model } = await openSession();
  const { features, frames } = filterBank(withoutSilence(resample(samples, sampleRate, RATE)));
  const output = await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', features, [1, frames, BANDS]) });
  return unit([...output[model.outputNames[0]].data]);
}

export const likeness = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);

export async function learnVoice(listener, { signal, onSample }) {
  await openSession();
  const voices = [];
  onSample(0, SAMPLES_WANTED);
  await new Promise((resolve, reject) => {
    signal.addEventListener('abort', resolve, { once: true });
    listener.addEventListener(
      'wake',
      async () => {
        try {
          voices.push(await voiceOf(listener.recentAudio()));
          onSample(voices.length, SAMPLES_WANTED);
          if (voices.length === SAMPLES_WANTED) resolve();
        } catch (err) {
          reject(err);
        }
      },
      { signal },
    );
  });
  if (voices.length < SAMPLES_WANTED) return [];
  return unit(voices[0].map((_, i) => voices.reduce((sum, voice) => sum + voice[i], 0))).map((v) => Number(v.toFixed(5)));
}

export async function isMyVoice(listener) {
  const { onlyMyVoice, voiceprint } = getSettings();
  if (!onlyMyVoice || !voiceprint.length) return true;
  try {
    return likeness(await voiceOf(listener.recentAudio()), voiceprint) >= SAME_PERSON;
  } catch (err) {
    logError('voice', err);
    return true;
  }
}
