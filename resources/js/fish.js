import { request } from './http.js';

const ENDPOINT = 'https://api.fish.audio/v1/tts';

const MODELS = ['s3-pro', 's3-pro-free'];

export async function synthesize({ apiKey, voiceId, text, language }) {
  for (const model of MODELS) {
    try {
      const res = await request(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', model },
        body: JSON.stringify({ text, reference_id: voiceId, format: 'mp3', language }),
      });
      return new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' });
    } catch (err) {
      if (err.status !== 402 || model === MODELS.at(-1)) throw err;
    }
  }
}
