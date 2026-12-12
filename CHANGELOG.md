# Changelog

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
