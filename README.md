# Hey New

A voice assistant for Windows, Linux and macOS that lives in the tray. Say **"Hey New"** or **"OK New"** (or your own phrase), ask your
question, and the AI answers out loud in a bubble that floats over the screen. "Close New" ends the conversation.

- **Wake word:** offline, with [Vosk](https://alphacephei.com/vosk/) compiled to WebAssembly, bundled in the app.
- **AI:** Groq (default `openai/gpt-oss-120b`, Whisper) or OpenAI, with your own key. When the main model reaches its
  limit, New waits, then falls back to a smaller model.
- **Voice:** a voice of your computer (offline), [ElevenLabs](https://elevenlabs.io) or [Fish Audio](https://fish.audio).
- **Interrupting:** talk over New and it stops to listen. After a noise or "continue", it picks up where it was.
- **Acting on the PC:** commands, files, apps, mouse and keyboard, clipboard, web. Each has a switch in Settings, and New
  asks before each action unless "Ask before acting" is off.
- **Other News:** assistants with their own name, role and voice. New gives them tasks or has them talk together.
- **Google:** YouTube stats and Google Calendar (see below).
- **Bubble:** colors, shape, font, size, text effect, position and screen, in Settings or by asking. Light mode is for
  slow PCs.

On first launch, a welcome screen asks for what New needs: an AI key (Groq has free ones) and a voice.

Settings, chat history and keys are in `config.json`, in plain text, on this computer only: never share that file. It is
next to the app on Windows and in the portable Linux version, in `~/.config/New` when installed on Linux, and in
`~/Library/Application Support/New` on macOS. Problems are written to `log.txt` beside it. The repository contains no keys, and `.gitignore` keeps these files out.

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
  for Accessibility if you want it to use the mouse and keyboard.

On Linux, the `.deb` and `.rpm` install what New needs. The AppImage and the portable version say what is missing. New uses
X11 or XWayland; under Wayland it can only control apps that run through XWayland.

## Connecting Google

Google only lets an app in through a client that you create yourself, once:

1. In [Google Cloud](https://console.cloud.google.com), create a project and enable **YouTube Data API v3**,
   **YouTube Analytics API** and **Google Calendar API**.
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

`npm run build` produces a single self-contained exe at `build/New.exe` (resources embedded, ~50 MB).

The installers are made by `packaging/windows/build.ps1`, `packaging/linux/build.sh` and `packaging/mac/build.sh`, each on
its own system. Pushing a `v*` tag makes GitHub build them all and publish a release.

## Code

```
resources/
  index.html          overlay + settings window
  styles.css
  js/main.js          app flow: tray, overlay / settings modes, wake word
  js/config.js        config.json and log.txt

  js/assistant.js     a conversation: listen, ask, act, speak
  js/talk.js          speaking while listening for the user to cut in
  js/interrupt.js     hearing that, and what they meant
  js/consent.js       asking yes or no before an action
  js/ai.js            speech-to-text, chat with tools, the system prompt
  js/team.js          the other News
  js/tools.js         everything the AI can do

  js/computer.js      using apps: look, click, type, wait for the screen to settle
  js/native.js        talks to the helper: window modes, mouse, keyboard, screen elements, sound
  js/platform.js      what differs between Windows, Linux and macOS
  helpers/            the helpers for Windows (PowerShell) and Linux (Python)
  js/system.js        commands, files, apps, clipboard
  js/web.js           weather, search, web pages
  js/google.js        Google sign-in and requests
  js/youtube.js       channel stats
  js/calendar.js      calendar events

  js/overlay.js       what the bubble shows
  js/bubble.js        how it looks and where it is (choices in bubble-styles.js)
  js/cursor.js        New's own cursor
  js/setup*.js        the settings screen
  js/bubble-window.js the window around the bubble, where it cannot cover the screen
  js/microphone.js    the microphone, from the page or from the helper
  js/sound.js         playing audio, from the page or from the helper
  js/wakeword.js      wake-word detection
  js/recorder.js      records the user until they stop talking
  js/speech.js        local voices, elevenlabs.js, fish.js
scripts/setup.mjs     fetches binaries, font and the wake-word model
packaging/            installers, and the macOS helper (Swift)
```

The app runs on a fixed local port (`46711` in `neutralino.config.json`) so Windows remembers the microphone
permission between launches. Only one copy can run at a time.

## License

[MIT](LICENSE)
