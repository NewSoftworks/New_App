const RATE = 16000;
const FRAME = 400;
const HOP = 160;
const FFT = 512;
export const BANDS = 80;
const LOWEST_HZ = 20;
const EMPHASIS = 0.97;
const SCALE = 32768;
const TINY = 1.1920928955078125e-7;

const mel = (hz) => 1127 * Math.log(1 + hz / 700);
const hamming = Float32Array.from({ length: FRAME }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));

const filters = (() => {
  const low = mel(LOWEST_HZ);
  const width = (mel(RATE / 2) - low) / (BANDS + 1);
  return Array.from({ length: BANDS }, (_, band) => {
    const [left, centre, right] = [band, band + 1, band + 2].map((i) => low + i * width);
    const weights = [];
    for (let bin = 0; bin < FFT / 2; bin++) {
      const at = mel((bin * RATE) / FFT);
      if (at > left && at < right) weights.push([bin, at <= centre ? (at - left) / (centre - left) : (right - at) / (right - centre)]);
    }
    return weights;
  });
})();

function transform(real, imaginary) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [real[i], real[j]] = [real[j], real[i]];
  }
  for (let size = 2; size <= FFT; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    for (let start = 0; start < FFT; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const [cos, sin] = [Math.cos(angle * k), Math.sin(angle * k)];
        const [a, b] = [start + k, start + k + size / 2];
        const re = real[b] * cos - imaginary[b] * sin;
        const im = real[b] * sin + imaginary[b] * cos;
        real[b] = real[a] - re;
        imaginary[b] = imaginary[a] - im;
        real[a] += re;
        imaginary[a] += im;
      }
    }
  }
}

export function filterBank(samples) {
  const frames = Math.max(0, 1 + Math.floor((samples.length - FRAME) / HOP));
  const features = new Float32Array(frames * BANDS);
  for (let frame = 0; frame < frames; frame++) {
    const real = new Float64Array(FFT);
    const imaginary = new Float64Array(FFT);
    const part = samples.subarray(frame * HOP, frame * HOP + FRAME);
    const mean = part.reduce((sum, s) => sum + s, 0) / FRAME;
    for (let i = 0; i < FRAME; i++) {
      const now = part[i] - mean;
      const before = part[Math.max(0, i - 1)] - mean;
      real[i] = (now - EMPHASIS * before) * SCALE * hamming[i];
    }
    transform(real, imaginary);
    filters.forEach((weights, band) => {
      let energy = 0;
      for (const [bin, weight] of weights) energy += weight * (real[bin] ** 2 + imaginary[bin] ** 2);
      features[frame * BANDS + band] = Math.log(Math.max(energy, TINY));
    });
  }
  for (let band = 0; band < BANDS; band++) {
    let mean = 0;
    for (let frame = 0; frame < frames; frame++) mean += features[frame * BANDS + band] / frames;
    for (let frame = 0; frame < frames; frame++) features[frame * BANDS + band] -= mean;
  }
  return { features, frames };
}
