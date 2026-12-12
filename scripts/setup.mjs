import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MODEL_NAME = 'vosk-model-small-en-us-0.15';
const MODEL_URL = `https://alphacephei.com/vosk/models/${MODEL_NAME}.zip`;
const MODEL_OUT = 'resources/models/wake-model.tar.gz';
const WORDS_OUT = 'resources/models/words.txt';
const TMP = '.tmp';

const TAR = process.platform === 'win32' ? `"${process.env.SystemRoot}\\System32\\tar.exe"` : 'tar';

const run = (cmd, cwd) => execSync(cmd, { stdio: 'inherit', cwd });
const step = (msg) => console.log(`\n> ${msg}`);

step('Neutralino binaries');
run('npx neu update');

step('Libraries and font');
mkdirSync('resources/vendor', { recursive: true });
const LIBRARIES = {
  'vosk-browser/dist/vosk.js': 'vosk.js',
  'qrcode-generator/dist/qrcode.js': 'qrcode.js',
  'onnxruntime-web/dist/ort.wasm.min.mjs': 'ort.wasm.min.mjs',
  'onnxruntime-web/dist/ort-wasm-simd-threaded.mjs': 'ort-wasm-simd-threaded.mjs',
  'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm': 'ort-wasm-simd-threaded.wasm',
};
for (const [from, to] of Object.entries(LIBRARIES)) copyFileSync(`node_modules/${from}`, `resources/vendor/${to}`);
for (const subset of ['latin', 'latin-ext']) {
  const file = `montserrat-${subset}-wght-normal.woff2`;
  copyFileSync(`node_modules/@fontsource-variable/montserrat/files/${file}`, `resources/vendor/${file}`);
}

if (existsSync(MODEL_OUT)) {
  step('Speech model already present');
} else {
  step(`Speech model (${MODEL_NAME}, ~40 MB)`);
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP);

  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
  writeFileSync(join(TMP, 'model.zip'), Buffer.from(await res.arrayBuffer()));

  run(process.platform === 'win32' ? `${TAR} -xf model.zip` : 'unzip -q model.zip', TMP);
  renameSync(join(TMP, MODEL_NAME), join(TMP, 'model'));
  mkdirSync('resources/models', { recursive: true });
  run(`${TAR} -czf ../${MODEL_OUT} model`, TMP);
  rmSync(TMP, { recursive: true, force: true });
}

if (!existsSync(WORDS_OUT)) {
  step('Wake phrase dictionary');
  mkdirSync(TMP, { recursive: true });
  run(`${TAR} -xzf ../${MODEL_OUT} model/graph/Gr.fst`, TMP);
  writeFileSync(WORDS_OUT, readSymbols(readFileSync(join(TMP, 'model/graph/Gr.fst'))).join('\n'));
  rmSync(TMP, { recursive: true, force: true });
}

function readSymbols(fst) {
  const MAGIC = 2125658996;
  let p = fst.indexOf(Buffer.from(new Int32Array([MAGIC]).buffer));
  if (p < 0) throw new Error('No word list found in the speech model');
  p += 4;
  p += 4 + fst.readInt32LE(p);
  p += 8;
  const size = Number(fst.readBigInt64LE(p));
  p += 8;
  const words = [];
  for (let i = 0; i < size; i++) {
    const length = fst.readInt32LE(p);
    words.push(fst.toString('utf8', p + 4, p + 4 + length));
    p += 4 + length + 8;
  }
  return words.filter((w) => /^[a-z']+$/.test(w));
}

console.log('\nDone. Run "npm run dev" to start, or "npm run build" to package.');
