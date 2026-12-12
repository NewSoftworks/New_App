# Plugins

A plugin gives New new abilities. It is one JavaScript file. Import it in Settings, Plugins, or ask New: "make me a plugin
that converts currencies".

```js
export default {
  name: 'Currencies',
  description: 'Converts money with today\'s rates.',
  version: '1.0',
  permissions: ['web'],
  tools: [
    {
      name: 'convert',
      description: 'Convert an amount of money from one currency to another.',
      params: {
        amount: { type: 'number', description: 'How much.' },
        from: { type: 'string', description: 'Three letters, like EUR.' },
        to: { type: 'string', description: 'Three letters, like USD.' },
      },
      async run({ amount, from, to }, app) {
        const { body } = await app.fetch(`https://api.frankfurter.dev/v1/latest?amount=${amount}&base=${from}&symbols=${to}`);
        return `${amount} ${from} is ${JSON.parse(body).rates[to]} ${to}.`;
      },
    },
  ],
};
```

More examples are in [plugins](../plugins).

## Fields

- `name`, `description`, `version`: shown in Settings.
- `permissions`: what the plugin needs. The user sees the list before importing, and the same switches in Settings apply.
- `tools`: 1 to 8. New reads `description` and `params` (JSON Schema) to know when and how to use each one. `required` lists
  the parameters that must be given; by default, all of them.
- `run(args, app)`: does the work and returns the text that New reads. New asks the user first, like for its own actions.

## What a plugin can do

The code runs in a sandbox. It has no access to the page, the network, files or New's settings, only to `app`. Every
function is asynchronous.

| Function | Permission |
| --- | --- |
| `app.fetch(url, { method, headers, body })` gives `{ status, body }` | `web` |
| `app.command(script)` runs a command (PowerShell on Windows, sh elsewhere) and gives `{ code, output }` | `commands` |
| `app.open(target)` opens an app, a file or a page | `apps` |
| `app.ask(question)` asks the AI and gives its answer | |
| `app.get(key)`, `app.set(key, value)` keep data between uses | |

Only import plugins you trust: one with the `commands` permission can do anything on the computer.
