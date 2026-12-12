# Hey New

A voice assistant for Windows that lives in the tray. Say **"Hey New"** or **"OK New"** (or your own phrase), ask your
question, and the AI answers out loud in a bubble that floats over the screen. "Close New" ends the conversation.

- **Wake word:** offline, with [Vosk](https://alphacephei.com/vosk/) compiled to WebAssembly, bundled in the app.
- **AI:** Groq (default `openai/gpt-oss-120b`, Whisper) or OpenAI, with your own key. When the main model reaches its
  limit, New waits, then falls back to a smaller model.
- **Voice:** a Windows voice (offline), [ElevenLabs](https://elevenlabs.io) or [Fish Audio](https://fish.audio).
- **Interrupting:** talk over New and it stops to listen. After a noise or "continue", it picks up where it was.
- **Acting on the PC:** commands, files, apps, mouse and keyboard, clipboard, web. Each has a switch in Settings, and New
  asks before each action unless "Ask before acting" is off.
- **Other News:** assistants with their own name, role and voice. New gives them tasks or has them talk together.
- **Google:** YouTube stats and Google Calendar (see below).
- **Bubble:** colors, shape, font, size, text effect, position and screen, in Settings or by asking. Light mode is for
  slow PCs.

On first launch, a welcome screen asks for what New needs: an AI key (Groq has free ones) and a voice.

Settings, chat history and keys are in `config.json` next to the app, in plain text, on this PC only: never share that
file. Problems are written to `log.txt`. The repository contains no keys, and `.gitignore` keeps these files out.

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
  js/native.js        window modes, mouse, keyboard, screen elements (PowerShell helper)
  js/system.js        commands, files, apps, clipboard
  js/web.js           weather, search, web pages
  js/google.js        Google sign-in and requests
  js/youtube.js       channel stats
  js/calendar.js      calendar events

  js/overlay.js       what the bubble shows
  js/bubble.js        how it looks and where it is (choices in bubble-styles.js)
  js/cursor.js        New's own cursor
  js/setup*.js        the settings screen
  js/wakeword.js      microphone and wake-word detection
  js/recorder.js      records the user until they stop talking
  js/speech.js        Windows voices, elevenlabs.js, fish.js
scripts/setup.mjs     fetches binaries, font and the wake-word model
```

The app runs on a fixed local port (`46711` in `neutralino.config.json`) so Windows remembers the microphone
permission between launches. Only one copy can run at a time.
