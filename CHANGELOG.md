# Changelog

## 1.1.0 (2026-12-12)

### Talking with New

- **Keyboard shortcuts:** talk to New (Ctrl+Alt+N), type to it (T), dictate (D), or use the selected text (X).
- **Dictation:** say "take dictation" and New types what you say in any app.
- **Selected text:** "translate this", "fix this", "explain this".
- **Live translation:** out loud between two people, or as subtitles for a video (Windows and Linux).
- **Voice recognition:** New can answer only to your voice. It is not a lock.
- **Memory:** New remembers what you tell it about yourself. Read, change or erase it in Settings.

### Doing things

- **Sees the screen:** looks at a real picture of it, for games, images and apps that list nothing.
- **Routines:** several things in one sentence, or every day at a set time. **Learn by watching:** do it once, New repeats it.
- **Watch and tell:** "tell me when the download is done". It checks with a small command, without using the AI.
- **Morning brief:** weather, calendar, emails, news and YouTube.
- **Music**, **Discord**, **OBS** and **Home Assistant**.
- **Gmail:** reads emails, and sends one only after you say yes.
- **YouTube helper:** titles, descriptions and ideas from your best videos.
- **Game mode:** a tiny bubble and short answers when an app fills the screen.

### More

- **Plugins:** import one, write one, or ask New to make it. The guide is in Settings.
- **Phone remote:** scan a code to talk to New from your phone, on your own Wi-Fi.
- **More AI services:** Anthropic, Gemini, Mistral, DeepSeek, xAI, OpenRouter, Ollama, or any OpenAI compatible address.
- **Fully offline mode** with Ollama: hearing, thinking and speaking on your computer.
- **Automatic updates:** New offers new versions, checks the download and restarts.
- **Safer keys:** encrypted by Windows, or with the keychain on macOS and the keyring on Linux.
- Settings has tabs.

### Fixed

- The default OpenAI model of 1.0 was shut down by OpenAI. New now uses a current one.
- New could stay open in the background after Quit.
- On macOS, New sometimes started without its icon and did nothing.

### Good to know

- For Gmail, enable the Gmail API in Google Cloud and connect Google again.
- 1.0 cannot update itself: download 1.1 once, and the next ones come by themselves.

## 1.0.0 (2026-12-12)

The first full release. Everything below is new since the Beta.

### Everywhere

- **Linux and macOS versions**, next to Windows.
- **Real installers:** setup `.exe` and `.msi` for Windows, `.deb`, `.rpm` and `.AppImage` for Linux, `.dmg` and `.pkg` for
  macOS, and a portable version for each.
- Opening New again while it runs brings up Settings.
- **Open source**, under the MIT license.

### Talking with New

- **Interrupt New:** talk over it and it stops to listen. After a noise or "continue", it picks up where it was.
- **Other News:** add assistants with their own name, role and voice. New gives them tasks, or has them talk together.
- Waits and tries again when the AI reaches its limit, then falls back to a smaller model.

### Doing things

- **Better mouse:** New reads what is on screen, chains several steps, waits for apps to react, and shows its own cursor.
- **Google Calendar:** reads, creates, changes and deletes events.
- **YouTube:** channel stats compared with the period before, with the main numbers on screen.

### Look

- **Your own bubble:** color of the bubble, the text, the ball and the cursor, opacity, roundness, width, shape of the ball,
  font, size, text effect and shadow. In Settings, or by asking.
- Ready-made styles: dark, light, glass and text only.
- New can move to another place or another screen when asked.
- Long answers are shown in full and scroll as they are read.
- **Light mode** for slow PCs.

### Settings

- A **welcome screen** on first launch asks for what New needs, with a button to get an AI key.
- Fixed: Settings could be scrolled down until nothing was left on screen.

### Good to know

- The Windows and macOS files are not signed, so the system shows a warning the first time. The README says what to do.
- On Linux and macOS, "Interrupting" is off at first: without headphones New could hear itself.
- On Linux, New needs a desktop with X11 (or XWayland). Under Wayland it can only control apps that run through XWayland.
- Updating from the Beta: copy your `config.json` next to the new app to keep your settings.

## Beta (2026-12-12)

First public version, for Windows: wake word, voice conversations, Groq and OpenAI, Windows, ElevenLabs and Fish Audio
voices, weather, web search, files, clipboard, apps, commands, mouse and keyboard.
