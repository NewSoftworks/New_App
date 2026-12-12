import { dataFolder, isWindows, psString, shString } from '../platform.js';
import { runCommand } from '../system.js';

const DOWNLOAD_TIMEOUT_MS = 20 * 60000;
const ADDRESS = '/speech';

let mounted = null;

export const modelsFolder = async () => `${await dataFolder()}/speech`;

export const sizeOf = async (name) =>
  Neutralino.filesystem.getStats(`${await modelsFolder()}/${name}`).then(({ size }) => size, () => 0);

export async function inModelsFolder({ windows, unix }) {
  const folder = await modelsFolder();
  const script = isWindows
    ? `$ErrorActionPreference = 'Stop'\nSet-Location (New-Item -ItemType Directory -Force -Path ${psString(folder)})\n${windows}\n'READY'`
    : `set -e\nmkdir -p ${shString(folder)}; cd ${shString(folder)}\n${unix}\necho READY`;
  const { output } = await runCommand(script, { timeoutMs: DOWNLOAD_TIMEOUT_MS });
  if (!output.endsWith('READY')) throw new Error(output);
}

export const download = (url, name) =>
  inModelsFolder({
    windows: `Invoke-WebRequest -UseBasicParsing ${psString(url)} -OutFile ${psString(name)}`,
    unix: `curl -fsSL -o ${shString(name)} ${shString(url)}`,
  });

export async function modelAddress(name) {
  mounted ??= modelsFolder()
    .then((folder) => Neutralino.server.mount(ADDRESS, folder))
    .catch((err) => {
      mounted = null;
      throw err;
    });
  await mounted;
  return `${ADDRESS}/${name}`;
}
