import { ask } from './ai.js';
import { getSettings } from './config.js';
import { hideCursor } from './cursor.js';
import { t } from './i18n.js';
import { showOverlay } from './overlay.js';
import { findTool, groupSummaries, toolDefinitions } from './tools.js';

const capitalized = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export function createAgent({ signal, askUser, say, listener, userName, homeFolder, playing = false, onPhone = false }) {
  const opened = new Set();
  const tools = () => toolDefinitions(getSettings(), { opened, onPhone });
  const onWait = (seconds) => showOverlay('thinking', t('waitingLimit', { seconds }));

  const mayRun = async (tool, args) => {
    const action = tool.action(args);
    const mustAsk = getSettings().askFirst || tool.always?.(args);
    await tool.preview?.(args);
    if (mustAsk && !(await askUser({ action, detail: tool.detail?.(args) ?? '' }))) return false;
    showOverlay('thinking', mustAsk ? t('working') : capitalized(action));
    return true;
  };

  const runTool = async (name, args) => {
    const tool = findTool(name, getSettings(), { onPhone });
    if (!tool) return `The tool ${name} does not exist or is turned off in Settings.`;
    signal.throwIfAborted();
    if (tool.group) opened.add(tool.group);
    try {
      if (tool.action && !(await mayRun(tool, args))) {
        signal.throwIfAborted();
        hideCursor();
        return 'The user said no. Do not do it.';
      }
      return await tool.run(args, context);
    } catch (err) {
      signal.throwIfAborted();
      return `Error: ${err.message}`;
    }
  };

  const context = { signal, onWait, say, listener, userName, homeFolder, tools, runTool, open: (group) => opened.add(group) };

  return (text, cutOff) => {
    const settings = getSettings();
    const about = { userName, homeFolder, settings, groups: groupSummaries(settings, { onPhone }), playing, onPhone };
    return ask(settings.ai, { text, cutOff, about, tools, runTool, signal, onWait });
  };
}
