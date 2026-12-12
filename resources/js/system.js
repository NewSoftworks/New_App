const COMMAND_TIMEOUT_MS = 120000;
const MAX_OUTPUT = 8000;

const handlers = new Map();
const early = new Map();
let spawning = 0;
let listening = false;

function listen() {
  if (listening) return;
  listening = true;
  Neutralino.events.on('spawnedProcess', ({ detail }) => {
    const handler = handlers.get(detail.id);
    if (handler) return handler(detail);
    if (spawning) early.set(detail.id, [...(early.get(detail.id) ?? []), detail]);
  });
}

export async function runPowerShell(script, { timeoutMs = COMMAND_TIMEOUT_MS, maxOutput = MAX_OUTPUT } = {}) {
  const full = [
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    'Set-Location $env:USERPROFILE',
    script,
  ].join('\n');

  listen();
  spawning++;
  let process;
  try {
    process = await Neutralino.os.spawnProcess(`powershell -NoProfile -NonInteractive -EncodedCommand ${utf16Base64(full)}`);
  } finally {
    spawning--;
  }

  return new Promise((resolve) => {
    let output = '';
    const timer = setTimeout(() => {
      Neutralino.os.updateSpawnedProcess(process.id, 'exit').catch(() => {});
      finish(-1, `${output}\n[stopped after ${timeoutMs / 1000} seconds]`);
    }, timeoutMs);

    function finish(code, text) {
      clearTimeout(timer);
      handlers.delete(process.id);
      resolve({ code, output: clip(text.trim(), maxOutput) });
    }

    const handle = (detail) => {
      if (detail.action === 'stdOut' || detail.action === 'stdErr') output += detail.data;
      if (detail.action === 'exit') finish(Number(detail.data), output);
    };
    handlers.set(process.id, handle);
    for (const detail of early.get(process.id) ?? []) handle(detail);
    early.delete(process.id);
    if (!spawning) early.clear();
  });
}

export async function openApp(target) {
  const { output } = await runPowerShell(`
$target = ${psString(target)}
if ($target -match '^[a-z][a-z0-9+.-]*:' -or (Test-Path -LiteralPath $target)) { Start-Process $target; "Opened $target"; return }
$app = Get-StartApps | Where-Object { $_.Name -like "*$target*" } | Sort-Object { $_.Name.Length } | Select-Object -First 1
if ($app) { Start-Process "shell:AppsFolder\\$($app.AppID)"; "Opened $($app.Name)"; return }
try { Start-Process $target -ErrorAction Stop; "Opened $target" } catch { "Could not find an app called $target" }`);
  return output;
}

const MAX_FILE_CHARS = 20000;
const MAX_FOLDER_ENTRIES = 200;

let home = '';
async function homeFolder() {
  home ||= await Neutralino.os.getEnv('USERPROFILE');
  return home;
}

export async function resolvePath(path) {
  const trimmed = path.trim().replace(/^["']|["']$/g, '');
  if (/^[a-z]:[\\/]/i.test(trimmed) || trimmed.startsWith('\\\\')) return trimmed;
  return `${await homeFolder()}\\${trimmed.replace(/^~[\\/]?/, '')}`;
}

export async function readTextFile(path) {
  const text = await Neutralino.filesystem.readFile(await resolvePath(path));
  return text.length > MAX_FILE_CHARS ? `${text.slice(0, MAX_FILE_CHARS)}\n[file cut off here]` : text;
}

export async function writeTextFile(path, content) {
  const full = await resolvePath(path);
  try {
    await Neutralino.filesystem.writeFile(full, content);
  } catch {
    const folder = full.replace(/[\\/][^\\/]*$/, '');
    await runPowerShell(`New-Item -ItemType Directory -Force -Path ${psString(folder)} | Out-Null`);
    await Neutralino.filesystem.writeFile(full, content);
  }
  return `Saved ${full}`;
}

export async function listFolder(path) {
  const full = await resolvePath(path || '~');
  const entries = await Neutralino.filesystem.readDirectory(full);
  const lines = entries
    .filter((e) => e.entry !== '.' && e.entry !== '..')
    .slice(0, MAX_FOLDER_ENTRIES)
    .map((e) => `${e.type === 'DIRECTORY' ? '[folder] ' : ''}${e.entry}`);
  return `${full}\n${lines.join('\n') || '(empty)'}`;
}

export const readClipboard = async () => clip((await Neutralino.clipboard.readText()) || '(the clipboard is empty)');
export const writeClipboard = (text) => Neutralino.clipboard.writeText(text);

export const psString = (text) => `'${String(text).replace(/['\u2018-\u201B]/g, '$&$&')}'`;

const clip = (text, max = MAX_OUTPUT) => (text.length > max ? `${text.slice(0, max)}\n[output cut off here]` : text);

function utf16Base64(text) {
  let binary = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    binary += String.fromCharCode(code & 0xff, code >> 8);
  }
  return btoa(binary);
}
