# Hey New

A voice assistant for Windows, Linux and macOS that lives in the tray. Say **"Hey New"** or **"OK New"** (or your own phrase), ask your
question, and the AI answers out loud in a bubble that floats over the screen. "Close New" ends the conversation.

- **Wake word:** offline, with [Vosk](https://alphacephei.com/vosk/) compiled to WebAssembly, bundled in the app.
- **AI:** Groq, OpenAI, Anthropic, Gemini, Mistral, DeepSeek, xAI, OpenRouter or any OpenAI compatible address, with your own
  key. Or fully offline, with [Ollama](https://ollama.com).
- **Voice:** a voice of your computer (offline), [ElevenLabs](https://elevenlabs.io) or [Fish Audio](https://fish.audio).
- **Interrupting:** talk over New and it stops to listen. After a noise or "continue", it picks up where it was.
- **Acting on the PC:** commands, files, apps, mouse and keyboard, clipboard, web. Each has a switch in Settings, and New
  asks before each action unless "Ask before acting" is off.
- **Other News:** assistants with their own name, role and voice. New gives them tasks or has them talk together.
- **Everyday:** routines, learning by watching, a morning brief, "tell me when...", dictation, selected text, live
  translation, memory, keyboard shortcuts, game mode.
- **Connected to:** Google (YouTube, Calendar, Gmail, see below), music players, Discord, OBS, Home Assistant, and your phone.
- **Plugins:** import one, write one, or ask New to make it. See [docs/PLUGINS.md](docs/PLUGINS.md).
- **Updates:** New offers new versions and installs them when you say yes.
- **Bubble:** colors, shape, font, size, text effect, position and screen, in Settings or by asking. Light mode is for
  slow PCs.

On first launch, a welcome screen asks for what New needs: an AI key (Groq has free ones) and a voice.

Settings and chat history are in `config.json`, on this computer only: never share that file. Keys in it are encrypted (by
Windows for your account, with the keychain on macOS, or kept in the keyring on Linux); where none of these is available,
they are saved as plain text. The file is next to the app on Windows and in the portable Linux version, in `~/.config/New` when
installed on Linux, and in `~/Library/Application Support/New` on macOS. Problems are written to `log.txt` beside it. The
repository contains no keys, and `.gitignore` keeps these files out.

## Download

Everything is on the [releases page](https://github.com/NewSoftworks/New_App/releases/latest).

| System | Installer | Portable |
| --- | --- | --- |
| Windows 10 and 11 (x64) | `setup.exe` or `.msi` | `portable.exe` |
| Linux (x64, arm64) | `.deb` (Debian, Ubuntu), `.rpm` (Fedora) or `.AppImage` | `portable.tar.gz` |
| macOS 12 and later (arm64 for Apple chips, x64 for Intel) | `.dmg` or `.pkg` | `portable.zip` |

The apps are not signed, so the first launch shows a warning:

- **Windows:** More info, then Run anyway.
- **macOS:** open New once, then System Settings, Privacy & Security, Open Anyway. New also asks for the microphone, and
  for Accessibility if you want it to use the mouse and keyboard, and Screen Recording if you want it to see the screen.

On Linux, the `.deb` and `.rpm` install what New needs. The AppImage and the portable version say what is missing. New uses
X11 or XWayland; under Wayland it can only control apps that run through XWayland.

## Connecting Google

Google only lets an app in through a client that you create yourself, once:

1. In [Google Cloud](https://console.cloud.google.com), create a project and enable **YouTube Data API v3**,
   **YouTube Analytics API**, **Google Calendar API** and **Gmail API**.
2. Fill in the consent screen. While the app is in "Testing", add yourself as a test user; Google then asks you to
   connect again every 7 days. Publishing the app removes that.
3. Create an OAuth client of type **Desktop app**, paste its ID and secret in Settings, and press Connect.

## Setup (once, needs internet)

```powershell
npm install
```

```powershell
npm run setup
```

The setup step downloads the Neutralino binaries, the Montserrat font and the small English wake-word model (~40 MB).

## Run / build

```powershell
npm run dev
```

```powershell
npm run build
```

`npm run build` produces a single self-contained exe at `build/New.exe` (resources embedded, ~65 MB).

The installers are made by `packaging/windows/build.ps1`, `packaging/linux/build.sh` and `packaging/mac/build.sh`, each on
its own system. Pushing a `v*` tag makes GitHub build them all and publish a release.
`npm run version-to 1.2.3` sets the version everywhere, including `new.ver`, the file the app reads to know that there is an
update.

## Code

```
resources/
  index.html          overlay, typing box and settings window
  remote.html         the page shown on the phone
  styles.css
  js/main.js          app flow: tray, shortcuts, wake word, settings
  js/config.js        config.json (keys encrypted) and log.txt

  js/assistant.js     a conversation: listen, ask, act, speak
  js/agent.js         one question: the AI, its tools and your consent
  js/ai.js            speech-to-text, chat with tools (services in providers.js, instructions in prompt.js)
  js/tools.js         what the AI can do; each tool is in tools/
  js/features/        dictation, translation, routines, brief, watching, music, Discord, OBS, home, email,
                      plugins, phone remote, voice recognition, offline mode, updates
  js/settings/        the tabs of the settings window (opened by setup.js)
  js/strings/         texts in each language
  js/files.js         reads the app's own files, again if one fails

  js/computer.js      using apps: look, click, type, wait for the screen to settle
  js/native.js        talks to the helper: windows, mouse, keyboard, screen, sound, shortcuts
  js/platform.js      what differs between Windows, Linux and macOS
  helpers/            the helpers for Windows (PowerShell and C#) and Linux (Python)

  js/overlay.js       what the bubble shows (its look is in bubble.js)
  js/wakeword.js      wake-word detection
  js/recorder.js      records the user until they stop talking
  js/talk.js          speaking while listening for the user to cut in (interrupt.js)
plugins/              example plugins
docs/PLUGINS.md       how to make one
new.ver               the latest version
scripts/              setup, and changing the version
packaging/            installers, and the macOS helper (Swift)
```

The app runs on a fixed local port (`46711` in `neutralino.config.json`) so Windows remembers the microphone
permission between launches. Only one copy can run at a time.

## Credits

Voice recognition uses the [WeSpeaker](https://github.com/wenet-e2e/wespeaker) ResNet34-LM model, downloaded on first use and
licensed under CC BY 4.0. Speech is recognised with [Vosk](https://alphacephei.com/vosk/).

## License

[MIT](LICENSE)
