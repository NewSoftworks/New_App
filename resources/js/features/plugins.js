import { complete } from '../ai.js';
import { getSettings, logError, updateSettings } from '../config.js';
import { sendRequest } from '../native.js';
import { dataFolder } from '../platform.js';
import { openApp, runCommand } from '../system.js';

const SANDBOX = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:">
<script type="module">
  let port;
  let nextId = 1;
  const pending = new Map();
  const ask = (method, ...args) => new Promise((resolve, reject) => {
    pending.set(nextId, { resolve, reject });
    port.postMessage({ call: nextId++, method, args });
  });
  const app = new Proxy({}, { get: (_, method) => (...args) => ask(method, ...args) });
  let plugin;
  const jobs = {
    async load(code) {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      plugin = (await import(url)).default;
      return JSON.parse(JSON.stringify(plugin));
    },
    run: ({ tool, args }) => plugin.tools.find((t) => t.name === tool).run(args, app),
  };
  addEventListener('message', ({ ports }) => {
    port = ports[0];
    port.onmessage = async ({ data }) => {
      if (data.reply) {
        const { resolve, reject } = pending.get(data.reply);
        pending.delete(data.reply);
        return data.error === undefined ? resolve(data.value) : reject(new Error(data.error));
      }
      try {
        port.postMessage({ reply: data.job, value: await jobs[data.kind](data.input) });
      } catch (err) {
        port.postMessage({ reply: data.job, error: String(err?.message ?? err) });
      }
    };
    port.postMessage({ ready: true });
  }, { once: true });
</script>`;

const LOAD_TIMEOUT_MS = 5000;
const RUN_TIMEOUT_MS = 120000;
const MAX_TOOLS = 8;
const MAX_RESULT_CHARS = 6000;
export const PLUGIN_PERMISSIONS = { web: 'web', commands: 'commands', apps: 'apps' };

export const PLUGIN_GUIDE = `A plugin is one JavaScript file:
export default {
  name: 'Dice', description: 'Rolls dice.', version: '1.0', permissions: [],
  tools: [{
    name: 'roll', description: 'Roll a die.', params: { sides: { type: 'integer', description: 'Default 6.' } }, required: [],
    async run({ sides = 6 }, app) { return String(1 + Math.floor(Math.random() * sides)); },
  }],
};
It runs in a sandbox: no DOM, no fetch, no imports. "app" offers, all async: app.fetch(url, { method, headers, body }) -> { status, body } (permission "web"), app.command(script) -> { code, output } (permission "commands"), app.open(target) (permission "apps"), app.ask(question) -> text from the AI, app.get(key), app.set(key, value) to keep data. "run" returns the text New reads.`;

const loaded = new Map();

const folder = async () => `${await dataFolder()}/plugins`;
const fileOf = async (id) => `${await folder()}/${id}.js`;
const cleanId = (name) => name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);

export const listPlugins = () => [...loaded.values()];

export async function loadPlugins() {
  await Neutralino.filesystem.createDirectory(await folder()).catch(() => {});
  const files = await Neutralino.filesystem.readDirectory(await folder()).catch(() => []);
  const ids = files.filter((f) => f.entry.endsWith('.js')).map((f) => f.entry.slice(0, -3));
  await Promise.all(
    ids.map(async (id) => {
      try {
        await start(id, await Neutralino.filesystem.readFile(await fileOf(id)));
      } catch (err) {
        logError(`plugin ${id}`, err);
      }
    }),
  );
}

export async function inspectPlugin(code) {
  const { plugin, close } = await openSandbox('check', code);
  close();
  return plugin;
}

export async function installPlugin(code) {
  const { name } = await inspectPlugin(code);
  const id = cleanId(name);
  await Neutralino.filesystem.createDirectory(await folder()).catch(() => {});
  await Neutralino.filesystem.writeFile(await fileOf(id), code);
  loaded.get(id)?.close();
  await updateSettings({ plugins: { ...getSettings().plugins, [id]: { on: true, data: getSettings().plugins[id]?.data ?? {} } } });
  return start(id, code);
}

export async function removePlugin(id) {
  loaded.get(id)?.close();
  loaded.delete(id);
  const { [id]: _, ...plugins } = getSettings().plugins;
  await updateSettings({ plugins });
  await Neutralino.filesystem.remove(await fileOf(id));
}

export const turnPlugin = (id, on) =>
  updateSettings({ plugins: { ...getSettings().plugins, [id]: { data: {}, ...getSettings().plugins[id], on } } });

async function start(id, code) {
  const { plugin, run, close } = await openSandbox(id, code);
  loaded.set(id, { id, ...plugin, run, close });
  return loaded.get(id);
}

export const pluginTools = ({ plugins }) =>
  listPlugins()
    .filter(({ id }) => plugins[id]?.on)
    .flatMap(({ id, name, tools, run }) =>
      tools.map((tool) => ({
        name: `${id}_${tool.name}`.slice(0, 60),
        group: `plugin ${name}`,
        permission: null,
        description: tool.description,
        params: tool.params,
        required: tool.required,
        action: () => `${name}: ${tool.name.replaceAll('_', ' ')}`,
        detail: (args) => Object.entries(args).map(([key, value]) => `${key}: ${value}`).join('\n'),
        run: (args) => run(tool.name, args),
      })),
    );

function check(plugin) {
  const fail = (text) => {
    throw new Error(`This is not a valid plugin: ${text}`);
  };
  if (!plugin || !cleanId(String(plugin.name ?? ''))) fail('it has no name.');
  if (!Array.isArray(plugin.tools) || !plugin.tools.length || plugin.tools.length > MAX_TOOLS) fail(`it needs 1 to ${MAX_TOOLS} tools.`);
  for (const tool of plugin.tools) if (!/^[a-z][a-z0-9_]{0,30}$/.test(tool.name)) fail(`"${tool.name}" is not a valid tool name.`);
  const permissions = (plugin.permissions ?? []).filter((p) => p in PLUGIN_PERMISSIONS);
  return {
    name: String(plugin.name).slice(0, 40),
    description: String(plugin.description ?? '').slice(0, 200),
    version: String(plugin.version ?? '').slice(0, 12),
    permissions,
    tools: plugin.tools.map(({ name, description = '', params = {}, required }) => ({
      name,
      description: String(description).slice(0, 400),
      params,
      required: Array.isArray(required) ? required : undefined,
    })),
  };
}

async function openSandbox(id, code) {
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.sandbox = 'allow-scripts';
  frame.srcdoc = SANDBOX;
  const { port1: port, port2 } = new MessageChannel();
  const close = () => {
    port.close();
    frame.remove();
  };

  const waiting = new Map();
  let nextJob = 1;
  let allowed = [];
  let ready;
  const isReady = new Promise((resolve) => (ready = resolve));
  port.onmessage = async ({ data }) => {
    if (data.ready) return ready();
    if (data.reply) {
      const { resolve, reject } = waiting.get(data.reply) ?? {};
      waiting.delete(data.reply);
      return data.error === undefined ? resolve?.(data.value) : reject?.(new Error(data.error));
    }
    try {
      const { needs, run } = API[data.method] ?? {};
      if (!run) throw new Error(`app.${data.method} does not exist`);
      if (needs && !(allowed.includes(needs) && getSettings().permissions[needs])) throw new Error(`The permission "${needs}" is missing or turned off`);
      port.postMessage({ reply: data.call, value: await run(id, ...data.args) });
    } catch (err) {
      port.postMessage({ reply: data.call, error: err.message });
    }
  };
  const job = (kind, input, timeoutMs) =>
    new Promise((resolve, reject) => {
      waiting.set(nextJob, { resolve, reject });
      setTimeout(() => reject(new Error('The plugin is taking too long.')), timeoutMs);
      port.postMessage({ job: nextJob++, kind, input });
    });

  frame.onload = () => frame.contentWindow.postMessage('start', '*', [port2]);
  document.body.append(frame);
  try {
    await isReady;
    const plugin = check(await job('load', code, LOAD_TIMEOUT_MS));
    allowed = plugin.permissions;
    const run = async (tool, args) => String((await job('run', { tool, args }, RUN_TIMEOUT_MS)) ?? 'Done.').slice(0, MAX_RESULT_CHARS);
    return { plugin, run, close };
  } catch (err) {
    close();
    throw err;
  }
}

const API = {
  fetch: {
    needs: 'web',
    run: (_, url, { method = 'GET', headers = {}, body = '' } = {}) => {
      if (!/^https?:\/\//i.test(url)) throw new Error('Only http and https addresses work');
      return sendRequest({ method, url, headers, body });
    },
  },
  command: { needs: 'commands', run: (_, script) => runCommand(String(script)) },
  open: { needs: 'apps', run: (_, target) => openApp(String(target)) },
  ask: { run: (_, question) => complete(getSettings().ai, [{ role: 'user', content: String(question) }], { helper: true }) },
  get: { run: (id, key) => getSettings().plugins[id]?.data?.[key] },
  set: {
    run: (id, key, value) => {
      const plugin = getSettings().plugins[id] ?? { on: true };
      return updateSettings({ plugins: { ...getSettings().plugins, [id]: { ...plugin, data: { ...plugin.data, [key]: value } } } });
    },
  },
};
