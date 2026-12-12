import { isWindows } from './platform.js';
import { microphones, onHelperEvent, recordSystemSound, startMicrophone, stopMicrophone } from './native.js';

const HELPER_RATE = 16000;

export const openMicrophone = (mic) => (isWindows ? openPageMicrophone(mic) : openHelperMicrophone(mic));

export async function listMicrophones() {
  if (!isWindows) return microphones();
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput');
}

async function findDeviceId(mic) {
  if (!mic?.id && !mic?.label) return undefined;
  const mics = await listMicrophones();
  const match = mics.find((d) => d.deviceId === mic.id) ?? mics.find((d) => d.label && d.label === mic.label);
  return match?.deviceId;
}

async function openPageMicrophone(mic) {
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
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);

  return {
    sampleRate: context.sampleRate,
    listen(onSamples) {
      processor.onaudioprocess = ({ inputBuffer }) => onSamples(inputBuffer.getChannelData(0).slice());
      source.connect(processor);
      processor.connect(context.destination);
    },
    async close() {
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      await context.close();
    },
  };
}

async function openHelperMicrophone(mic) {
  await startMicrophone((await findDeviceId(mic)) ?? '');
  return {
    sampleRate: HELPER_RATE,
    listen: (onSamples) => onHelperEvent('audio', (data) => onSamples(decodeSamples(data))),
    async close() {
      onHelperEvent('audio', () => {});
      await stopMicrophone();
    },
  };
}

export async function openSystemSound() {
  const sound = new EventTarget();
  onHelperEvent('system', (data) => {
    const samples = decodeSamples(data);
    sound.dispatchEvent(new CustomEvent('audio', { detail: { samples, sampleRate: HELPER_RATE, level: loudness(samples) } }));
  });
  await recordSystemSound(true);
  sound.close = async () => {
    onHelperEvent('system', () => {});
    await recordSystemSound(false);
  };
  return sound;
}

export function loudness(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

function decodeSamples(data) {
  const binary = atob(data);
  const samples = new Float32Array(binary.length >> 1);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (((binary.charCodeAt(2 * i) | (binary.charCodeAt(2 * i + 1) << 8)) << 16) >> 16) / 32768;
  }
  return samples;
}
