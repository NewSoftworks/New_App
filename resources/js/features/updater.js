import { isMac, isWindows, psString, shString } from '../platform.js';
import { runCommand } from '../system.js';

const REPOSITORY = 'NewSoftworks/New_App';
const VERSION_FILE = `https://raw.githubusercontent.com/${REPOSITORY}/main/new.ver`;
const RELEASE = `https://api.github.com/repos/${REPOSITORY}/releases/tags`;
const DOWNLOAD_TIMEOUT_MS = 15 * 60000;

export const RELEASES_PAGE = `https://github.com/${REPOSITORY}/releases/latest`;

const numbers = (version) => version.split('.').map(Number);

function isNewer(candidate, current) {
  const [a, b] = [numbers(candidate), numbers(current)];
  const i = a.findIndex((n, at) => n !== b[at]);
  return i >= 0 && a[i] > b[i];
}

export async function checkForUpdate() {
  const res = await fetch(VERSION_FILE, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const version = (await res.text()).trim();
  if (!/^\d+\.\d+\.\d+$/.test(version) || !isNewer(version, NL_APPVERSION)) return '';
  const { ok } = await fetch(`${RELEASE}/v${version}`);
  return ok ? version : '';
}

export async function installUpdate(version) {
  const script = isWindows ? windowsUpdate(version) : isMac ? macUpdate(version) : linuxUpdate(version);
  const { output } = await runCommand(script, { timeoutMs: DOWNLOAD_TIMEOUT_MS });
  if (output.endsWith('MANUAL')) return false;
  if (!output.endsWith('READY')) throw new Error(output);
  return true;
}

const addressOf = (version, file) => `https://github.com/${REPOSITORY}/releases/download/v${version}/${file}`;

function windowsUpdate(version) {
  const file = `New-${version}-windows-x64-portable.exe`;
  return `
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
$app = (Get-Process -Id ${NL_PID}).Path
$fresh = "$app.new"; $old = "$app.old"
try { [IO.File]::WriteAllText($fresh, '') } catch { 'MANUAL'; return }
$sums = (New-Object Net.WebClient).DownloadString(${psString(addressOf(version, 'SHA256SUMS.txt'))})
$line = $sums -split "\`n" | Where-Object { $_ -like ${psString(`*${file}*`)} } | Select-Object -First 1
if (-not $line) { Remove-Item $fresh; throw 'This version is not ready yet' }
(New-Object Net.WebClient).DownloadFile(${psString(addressOf(version, file))}, $fresh)
if ((Get-FileHash $fresh -Algorithm SHA256).Hash -ne ($line -split '\\s+')[0]) { Remove-Item $fresh; throw 'The download is damaged' }
Remove-Item $old -Force -ErrorAction SilentlyContinue
Move-Item $app $old
try { Move-Item $fresh $app } catch { Move-Item $old $app; throw }
$quoted = $app -replace "'", "''"
$restart = "Wait-Process -Id ${NL_PID} -Timeout 60 -ErrorAction SilentlyContinue; Start-Process '$quoted'; Start-Sleep 5; Remove-Item '$quoted.old' -Force"
Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($restart)))
'READY'`;
}

const unixDownload = (version, file) => `
set -e
work=$(mktemp -d)
curl -fsSL -o "$work/sums" ${shString(addressOf(version, 'SHA256SUMS.txt'))}
wanted=$(grep -F ${shString(file)} "$work/sums" | cut -d' ' -f1)
[ -n "$wanted" ] || { echo 'This version is not ready yet'; exit 1; }
curl -fsSL -o "$work/${file}" ${shString(addressOf(version, file))}
got=$( (sha256sum "$work/${file}" 2>/dev/null || shasum -a 256 "$work/${file}") | cut -d' ' -f1)
[ "$got" = "$wanted" ] || { echo 'The download is damaged'; exit 1; }`;

const restartWith = (command) =>
  `nohup sh -c ${shString(`while kill -0 ${NL_PID} 2>/dev/null; do sleep 0.3; done; ${command}; rm -rf "$0"`)} "$work" >/dev/null 2>&1 &
echo READY`;

function macUpdate(version) {
  const file = `New-${version}-mac-${NL_ARCH === 'arm64' ? 'arm64' : 'x64'}-portable.zip`;
  return `app=$(ps -o comm= -p ${NL_PID} | sed 's|/Contents/MacOS/.*||')
[ -w "$app" ] && [ -w "$(dirname "$app")" ] || { echo MANUAL; exit 0; }
${unixDownload(version, file)}
ditto -x -k "$work/${file}" "$work/app"
mv "$app" "$work/old"
mv "$work/app/New.app" "$app" || { mv "$work/old" "$app"; exit 1; }
export app
${restartWith('open "$app"')}`;
}

function linuxUpdate(version) {
  const arch = NL_ARCH === 'arm64' ? 'arm64' : 'x64';
  const image = `New-${version}-linux-${arch}.AppImage`;
  const archive = `New-${version}-linux-${arch}-portable.tar.gz`;
  return `running=$(readlink -f /proc/${NL_PID}/exe)
app=$(tr '\\0' '\\n' < /proc/${NL_PID}/environ | sed -n 's/^APPIMAGE=//p')
if [ -n "$app" ] && [ -w "$app" ]; then
  ${unixDownload(version, image)}
  chmod +x "$work/${image}"; mv -f "$work/${image}" "$app"; export app
  ${restartWith('("$app" &)')}
elif [ -w "$running" ] && [ -w "$(dirname "$running")" ]; then
  ${unixDownload(version, archive)}
  tar -xzf "$work/${archive}" -C "$work"
  app=$(dirname "$running"); cp --remove-destination "$work/New/"* "$app/"; export app
  ${restartWith('("$app/new-assistant" &)')}
else echo MANUAL; fi`;
}
