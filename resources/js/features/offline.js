import { language } from '../i18n.js';
import { OFFLINE_MODEL, OLLAMA } from '../providers.js';
import { decodeWav } from '../recorder.js';
import { createModel } from '../wakeword.js';
import { inModelsFolder, modelAddress, sizeOf } from './models.js';

const BASE_MODEL = 'qwen3-vl:4b-instruct';
const CONTEXT_SIZE = 16384;
const SPEECH_MODELS = {
  fr: 'vosk-model-small-fr-0.22',
  de: 'vosk-model-small-de-0.15',
  es: 'vosk-model-small-es-0.42',
  it: 'vosk-model-small-it-0.22',
  pt: 'vosk-model-small-pt-0.3',
};

const spoken = language.split('-')[0].toLowerCase();
const needsModel = spoken in SPEECH_MODELS;
let model = null;

const MODEL_FILE = `${spoken}.tar.gz`;

export const hasSpeechModel = async () => !needsModel || (await sizeOf(MODEL_FILE)) > 0;

export async function installSpeechModel() {
  if (await hasSpeechModel()) return;
  const name = SPEECH_MODELS[spoken];
  const url = `https://alphacephei.com/vosk/models/${name}.zip`;
  await inModelsFolder({
    windows: `
Remove-Item model, ${name}, model.zip -Recurse -Force -ErrorAction SilentlyContinue
Invoke-WebRequest -UseBasicParsing '${url}' -OutFile model.zip
& "$env:SystemRoot\\System32\\tar.exe" -xf model.zip
Rename-Item ${name} model
& "$env:SystemRoot\\System32\\tar.exe" -czf ${spoken}.part model
Remove-Item model, model.zip -Recurse -Force
Move-Item ${spoken}.part ${MODEL_FILE} -Force`,
    unix: `
rm -rf model ${name} model.zip
curl -fsSL -o model.zip '${url}'
python3 -c "import zipfile; zipfile.ZipFile('model.zip').extractall()" 2>/dev/null || unzip -q model.zip
mv ${name} model; tar -czf ${spoken}.part model; rm -rf model model.zip; mv ${spoken}.part ${MODEL_FILE}`,
  });
}

async function speechModel() {
  if (!needsModel) return createModel();
  await installSpeechModel();
  return createModel(await modelAddress(MODEL_FILE));
}

export async function transcribeHere(audio) {
  model ??= speechModel().catch((err) => {
    model = null;
    throw err;
  });
  const { samples, sampleRate } = decodeWav(await audio.arrayBuffer());
  const recognizer = new (await model).KaldiRecognizer(sampleRate);
  const heard = [];
  const finished = new Promise((resolve) => {
    let answers = 0;
    const onAnswer = (text = '') => {
      heard.push(text);
      if (++answers === 2) resolve();
    };
    recognizer.on('result', ({ result }) => onAnswer(result.text));
    recognizer.on('partialresult', () => onAnswer());
  });
  recognizer.acceptWaveformFloat(samples, sampleRate);
  recognizer.retrieveFinalResult();
  await finished;
  recognizer.remove();
  return heard.filter(Boolean).join(' ').trim();
}

export async function ollamaModels() {
  try {
    const { models } = await (await fetch(`${OLLAMA}/api/tags`)).json();
    return models.map(({ name }) => name.replace(/:latest$/, ''));
  } catch {
    return null;
  }
}

export async function installOfflineAi(onProgress) {
  await readProgress(await post('pull', { model: BASE_MODEL }), onProgress);
  await readProgress(await post('create', { model: OFFLINE_MODEL, from: BASE_MODEL, parameters: { num_ctx: CONTEXT_SIZE } }), () => {});
}

async function post(action, body) {
  const res = await fetch(`${OLLAMA}/api/${action}`, { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Ollama: HTTP ${res.status}`);
  return res;
}

async function readProgress(res, onProgress) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let partial = '';
  for (let { done, value } = await reader.read(); !done; { done, value } = await reader.read()) {
    const lines = (partial + value).split('\n');
    partial = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const { error, total, completed } = JSON.parse(line);
      if (error) throw new Error(error);
      if (total) onProgress(Math.round(((completed ?? 0) / total) * 100));
    }
  }
}
