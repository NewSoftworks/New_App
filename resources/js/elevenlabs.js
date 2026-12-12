import { request } from './http.js';

const MODEL = 'eleven_v3';

export async function synthesize({ apiKey, voiceId, text }) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
  const res = await request(url, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: MODEL }),
  });
  return new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' });
}
