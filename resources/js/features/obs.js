import { getSettings } from '../config.js';
import { normalize } from '../interrupt.js';
import { bytesToBase64 } from '../platform.js';

const TIMEOUT_MS = 6000;
const REQUESTS = {
  start_recording: 'StartRecord',
  stop_recording: 'StopRecord',
  start_stream: 'StartStream',
  stop_stream: 'StopStream',
  save_clip: 'SaveReplayBuffer',
};
export const OBS_ACTIONS = ['status', ...Object.keys(REQUESTS), 'scene', 'mute'];

const hash = async (text) => bytesToBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

async function connect() {
  const { address, password } = getSettings().obs;
  const socket = new WebSocket(`ws://${address}`);
  const waiting = new Map();
  let failed;
  const failure = new Promise((_, reject) => (failed = reject));
  failure.catch(() => {});
  const timer = setTimeout(() => failed(new Error('OBS is not answering.')), TIMEOUT_MS);
  socket.onerror = () => failed(new Error('OBS cannot be reached. It must be open, with its WebSocket server on (Tools menu).'));
  socket.onclose = ({ code }) => failed(new Error(code === 4009 ? 'The OBS password in Settings is wrong.' : 'OBS closed the connection.'));

  const ready = new Promise((resolve) => {
    socket.onmessage = async ({ data }) => {
      const { op, d } = JSON.parse(data);
      if (op === 0) {
        const { challenge, salt } = d.authentication ?? {};
        const authentication = challenge && (await hash((await hash(password + salt)) + challenge));
        socket.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, authentication } }));
      } else if (op === 2) resolve();
      else if (op === 7) waiting.get(d.requestId)?.(d);
    };
  });
  await Promise.race([ready, failure]);

  return {
    async request(requestType, requestData = {}) {
      const requestId = crypto.randomUUID();
      const answer = new Promise((resolve) => waiting.set(requestId, resolve));
      socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
      const { requestStatus, responseData } = await Promise.race([answer, failure]);
      if (!requestStatus.result) throw new Error(requestStatus.comment ?? `OBS refused (${requestStatus.code}).`);
      return responseData;
    },
    close() {
      clearTimeout(timer);
      socket.close();
    },
  };
}

const closest = (names, wanted) =>
  names.find((name) => normalize(name) === normalize(wanted)) ?? names.find((name) => normalize(name).includes(normalize(wanted)));

export async function controlObs({ action, name = '' }) {
  const obs = await connect();
  try {
    if (action in REQUESTS) {
      const { outputPath } = (await obs.request(REQUESTS[action])) ?? {};
      return outputPath ? `Done. The file is ${outputPath}` : 'Done.';
    }
    if (action === 'mute') {
      const { inputs } = await obs.request('GetInputList');
      const inputName = closest(inputs.map((i) => i.inputName), name);
      if (!inputName) return `No source has that name. The sources are: ${inputs.map((i) => i.inputName).join(', ')}.`;
      const { inputMuted } = await obs.request('ToggleInputMute', { inputName });
      return `${inputName} is now ${inputMuted ? 'muted' : 'on'}.`;
    }
    const { scenes, currentProgramSceneName: current } = await obs.request('GetSceneList');
    const names = scenes.map((s) => s.sceneName);
    if (action === 'scene') {
      const sceneName = closest(names, name);
      if (!sceneName) return `No scene has that name. The scenes are: ${names.join(', ')}.`;
      await obs.request('SetCurrentProgramScene', { sceneName });
      return `Now on the scene ${sceneName}.`;
    }
    const [recording, stream] = await Promise.all([obs.request('GetRecordStatus'), obs.request('GetStreamStatus')]);
    return `Scene: ${current}. Scenes: ${names.join(', ')}. Recording: ${recording.outputActive ? recording.outputTimecode : 'no'}. Streaming: ${stream.outputActive ? stream.outputTimecode : 'no'}.`;
  } finally {
    obs.close();
  }
}
