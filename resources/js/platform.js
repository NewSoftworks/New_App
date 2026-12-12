export const isWindows = NL_OS === 'Windows';
export const isMac = NL_OS === 'Darwin';

const DETAILS = {
  Windows: { computer: 'Windows PC', localVoice: 'Windows', shell: 'Windows PowerShell 5.1', newConsole: 'Start-Process cmd -ArgumentList "/k python script.py"', canLearn: true },
  Darwin: { computer: 'Mac', localVoice: 'Mac', shell: 'sh on macOS', newConsole: "osascript -e 'tell app \"Terminal\" to do script \"python3 script.py\"'", canLearn: true },
  Linux: { computer: 'Linux PC', localVoice: 'Linux', shell: 'sh on Linux', newConsole: 'x-terminal-emulator -e sh -c "python3 script.py; read _"', canLearn: false },
};
export const platform = DETAILS[NL_OS] ?? DETAILS.Linux;

let home = '';
export async function homeFolder() {
  home ||= await Neutralino.os.getEnv(isWindows ? 'USERPROFILE' : 'HOME');
  return home;
}

export async function dataFolder() {
  return isMac ? `${await homeFolder()}/Library/Application Support/New` : NL_PATH;
}

export const psString = (text) => `'${String(text).replace(/['\u2018-\u201B]/g, '$&$&')}'`;
export const shString = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;

export function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export const base64ToBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
