import { pluginTools } from './features/plugins.js';
import { COMPUTER_TOOLS } from './tools/computer.js';
import { choice } from './tools/define.js';
import { FEATURE_TOOLS } from './tools/features.js';
import { INTERNET_TOOLS } from './tools/internet.js';
import { SELF_TOOLS } from './tools/self.js';

const BUILT_IN = [...COMPUTER_TOOLS, ...INTERNET_TOOLS, ...FEATURE_TOOLS, ...SELF_TOOLS];
const OPEN_TOOLS = 'open_tools';

const usableTools = (settings, { onPhone = false } = {}) =>
  [...BUILT_IN, ...pluginTools(settings)].filter(
    (tool) =>
      (!tool.permission || settings.permissions[tool.permission]) &&
      !(settings.offline && ['web', 'youtube', 'calendar', 'email'].includes(tool.permission)) &&
      !(onPhone && tool.voice) &&
      (tool.available?.(settings) ?? true),
  );

const groupsOf = (tools) => [...new Set(tools.map((tool) => tool.group).filter(Boolean))];

export const groupSummaries = (settings, options) => groupsOf(usableTools(settings, options));

const openTools = (groups) => ({
  name: OPEN_TOOLS,
  description: 'Get the tools for one of these areas before using it.',
  params: { area: choice(groups) },
  run: ({ area }, { open, tools }) => {
    if (!groups.includes(area)) return `Error: the areas are ${groups.join(', ')}.`;
    open(area);
    return `Ready. Your tools are now: ${tools().map((tool) => tool.function.name).join(', ')}.`;
  },
});

export function toolDefinitions(settings, { opened, onPhone }) {
  const usable = usableTools(settings, { onPhone });
  const closed = groupsOf(usable).filter((group) => !opened.has(group));
  const shown = usable.filter((tool) => !tool.group || opened.has(tool.group));
  return [...shown, ...(closed.length ? [openTools(closed)] : [])].map(({ name, description, params, required }) => ({
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties: params, required: required ?? Object.keys(params) } },
  }));
}

export function findTool(name, settings, options) {
  const usable = usableTools(settings, options);
  return name === OPEN_TOOLS ? openTools(groupsOf(usable)) : usable.find((tool) => tool.name === name);
}
