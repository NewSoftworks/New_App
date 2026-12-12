import { pressKeys } from '../native.js';
import { isMac } from '../platform.js';
import { writeClipboard } from '../system.js';

const COMMAND = isMac ? 'cmd' : 'ctrl';
const COPY_TIMEOUT_MS = 1000;
const PASTE_MS = 500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clipboardText = () => Neutralino.clipboard.readText().catch(() => '');

export async function readSelection() {
  const before = await clipboardText();
  const marker = `new-${crypto.randomUUID()}`;
  await writeClipboard(marker);
  await pressKeys(`${COMMAND}+c`);
  let copied = marker;
  for (let waited = 0; copied === marker && waited < COPY_TIMEOUT_MS; waited += 60) {
    await sleep(60);
    copied = await clipboardText();
  }
  await writeClipboard(before);
  return copied === marker ? '' : copied;
}

export async function replaceSelection(text) {
  const before = await clipboardText();
  await writeClipboard(text);
  await pressKeys(`${COMMAND}+v`);
  await sleep(PASTE_MS);
  await writeClipboard(before);
  return 'Replaced.';
}

export const withSelection = (text) => (question) =>
  `${question}\n\nThe user has selected this text in the app in front (put a new version in its place with replace_selection if they want it changed):\n"""\n${text}\n"""`;
