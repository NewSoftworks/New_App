import { readAsset } from './files.js';

let dictionary = null;

const load = () => (dictionary ??= readAsset('/models/words.txt').then((text) => new Set(text.split('\n'))));

export async function unknownWords(phrases) {
  const words = await load();
  const unknown = [...new Set(phrases.flatMap((p) => p.split(' ')))].filter((w) => !words.has(w));
  return unknown.map((word) => ({ word, ideas: closest(word, words) }));
}

function closest(word, words) {
  const scored = [];
  for (const candidate of words) {
    if (candidate[0] !== word[0] || Math.abs(candidate.length - word.length) > 2) continue;
    const distance = editDistance(word, candidate);
    if (distance <= 2) scored.push([distance, candidate]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 3).map(([, w]) => w);
}

function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[b.length];
}
