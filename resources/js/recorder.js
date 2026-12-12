const START_TIMEOUT_MS = 6000;
const END_SILENCE_MS = 1000;
const MAX_LENGTH_MS = 60000;
const PRE_ROLL_MS = 300;
const OUTPUT_RATE = 16000;

export function recordUtterance(
  listener,
  onLevel,
  signal,
  { earlier = [], patienceMs = START_TIMEOUT_MS, silenceMs = END_SILENCE_MS, maxMs = MAX_LENGTH_MS } = {},
) {
  return new Promise((resolve) => {
    const chunks = [...earlier];
    const openedAt = performance.now();
    let sampleRate = 48000;
    let noiseFloor = 0.005;
    let speechStartedAt = earlier.length ? openedAt : 0;
    let lastVoiceAt = speechStartedAt;

    const finish = (result) => {
      listener.removeEventListener('audio', onAudio);
      signal?.removeEventListener('abort', cancel);
      resolve(result);
    };
    const cancel = () => finish(null);
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel, { once: true });

    function onAudio({ detail }) {
      const now = performance.now();
      sampleRate = detail.sampleRate;
      onLevel?.(detail.level);
      chunks.push(detail.samples);

      if (!speechStartedAt) {
        noiseFloor = noiseFloor * 0.9 + detail.level * 0.1;
        const preRollChunks = Math.ceil(((PRE_ROLL_MS / 1000) * sampleRate) / detail.samples.length);
        if (chunks.length > preRollChunks) chunks.shift();

        if (detail.level > Math.max(0.02, noiseFloor * 3)) speechStartedAt = lastVoiceAt = now;
        else if (now - openedAt > patienceMs) finish(null);
        return;
      }

      if (detail.level > Math.max(0.012, noiseFloor * 2)) lastVoiceAt = now;
      if (now - lastVoiceAt > silenceMs || now - speechStartedAt > maxMs) {
        finish(encodeWav(resample(joinSamples(chunks), sampleRate, OUTPUT_RATE), OUTPUT_RATE));
      }
    }

    listener.addEventListener('audio', onAudio);
  });
}

export function joinSamples(chunks) {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function resample(samples, fromRate, toRate) {
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

function encodeWav(samples, sampleRate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));

  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: 'audio/wav' });
}

export function decodeWav(buffer) {
  const view = new DataView(buffer);
  const samples = new Float32Array((buffer.byteLength - 44) / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(44 + i * 2, true) / 32768;
  return { samples, sampleRate: view.getUint32(24, true) };
}
