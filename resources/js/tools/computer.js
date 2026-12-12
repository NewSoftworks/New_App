import { STEP_KINDS, describeSteps, lookAtScreen, openAndLook, previewSteps, runSteps } from '../computer.js';
import { getSettings } from '../config.js';
import { seeScreen } from '../features/vision.js';
import { t } from '../i18n.js';
import { platform } from '../platform.js';
import { listFolder, openApp, readClipboard, readTextFile, runCommand, writeClipboard, writeTextFile } from '../system.js';
import { preview, string } from './define.js';

export const COMPUTER_TOOLS = [
  {
    name: 'run_command',
    permission: 'commands',
    description: `Run a command with ${platform.shell} in the user's home folder and get its output. Use it for anything the other tools cannot do.`,
    params: { command: string('The command or script.') },
    action: () => t('actRunCommand'),
    detail: (a) => a.command,
    run: async (a) => {
      const { code, output } = await runCommand(a.command);
      return `Exit code ${code}\n${output || '(no output)'}`;
    },
  },
  {
    name: 'read_file',
    permission: 'files',
    description: 'Read a text file.',
    params: { path: string('Absolute path, or relative to the home folder.') },
    action: () => t('actReadFile'),
    detail: (a) => a.path,
    run: (a) => readTextFile(a.path),
  },
  {
    name: 'write_file',
    permission: 'files',
    description: 'Create or overwrite a text file (code, notes...). Missing folders are created.',
    params: {
      path: string('Absolute path, or relative to the home folder.'),
      content: string('The whole new content of the file.'),
    },
    action: () => t('actWriteFile'),
    detail: (a) => `${a.path}\n\n${preview(a.content)}`,
    run: (a) => writeTextFile(a.path, a.content),
  },
  {
    name: 'list_folder',
    permission: 'files',
    description: 'List the files and folders in a folder.',
    params: { path: string('Absolute path, or relative to the home folder. Empty for the home folder.') },
    required: [],
    action: () => t('actListFolder'),
    detail: (a) => a.path || '~',
    run: (a) => listFolder(a.path),
  },
  {
    name: 'open_app',
    permission: 'apps',
    description: 'Open an app by its name (for example "Spotify"), or a file, folder or web address.',
    params: { target: string('App name, path or URL.') },
    action: (a) => t('actOpenApp', { name: a.target }),
    detail: (a) => a.target,
    run: (a) => (getSettings().permissions.mouse ? openAndLook(a.target, () => openApp(a.target)) : openApp(a.target)),
  },
  {
    name: 'look_at_screen',
    permission: 'mouse',
    description: 'List what is in the window in front: buttons, fields, links, items, each with a number.',
    params: {
      find: string('Only list elements whose name contains this.'),
      read_text: { type: 'boolean', description: 'Also list plain text, like messages. Default false.' },
    },
    required: [],
    action: () => t('actLookScreen'),
    detail: (a) => a.find ?? '',
    run: (a) => lookAtScreen(a),
  },
  {
    name: 'see_screen',
    permission: 'screen',
    description: 'Take a picture of the screen and look at it: images, games, videos, or apps where look_at_screen finds nothing. Can also say where something is.',
    params: { question: string('What to find out from the picture.') },
    required: [],
    action: () => t('actSeeScreen'),
    detail: (a) => a.question ?? '',
    run: (a, { signal, onWait }) => seeScreen(a.question, { signal, onWait }),
  },
  {
    name: 'use_computer',
    permission: 'mouse',
    description:
      'Use the mouse and keyboard in the window in front. Does the steps in order, waits for the screen to settle after each, and returns what is on screen at the end.',
    params: {
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            do: { type: 'string', enum: STEP_KINDS },
            target: string('For clicks and scroll: an element number like "#12", its name, or a place "@x,y" given by see_screen. It may appear only after an earlier step.'),
            text: string('For type: the text (a newline presses Enter). For open: the app. For keys: a shortcut like "enter", "ctrl+k", "alt+tab", "win+d", "volumeup". On a Mac use cmd, like "cmd+c".'),
            amount: { type: 'number', description: 'For scroll: wheel notches, negative is down. For wait: seconds.' },
          },
          required: ['do'],
        },
      },
    },
    action: () => t('actUseComputer'),
    detail: (a) => describeSteps(a.steps),
    preview: (a) => previewSteps(a.steps),
    run: (a, { signal }) => runSteps(a.steps, signal),
  },
  {
    name: 'read_clipboard',
    permission: 'clipboard',
    description: 'Read the text the user has copied.',
    params: {},
    required: [],
    action: () => t('actReadClipboard'),
    run: () => readClipboard(),
  },
  {
    name: 'write_clipboard',
    permission: 'clipboard',
    description: 'Put text on the clipboard so the user can paste it.',
    params: { text: string('Text to copy.') },
    action: () => t('actWriteClipboard'),
    detail: (a) => preview(a.text),
    run: async (a) => {
      await writeClipboard(a.text);
      return 'Copied.';
    },
  },
];
