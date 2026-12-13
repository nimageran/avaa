# Avaa (آوا)

A read-aloud tool: paste any text or open a book, and it reads it to you while highlighting each word. Made for listening on the phone, in the car or while your hands are busy. It runs entirely in the browser: no account, no server, no API keys. Even the natural voices run on your own phone.

**Open it:** https://nimageran.github.io/avaa/

## What it does
- **Paste & listen** in one tap: copy text anywhere, open Avaa, tap once and it starts reading. Or type/paste into the box, or **open a file**: PDF, Word (.docx) or text
- Shows the text in large type, tints the sentence being read and highlights each word as it is spoken
- Copied something new while listening? The paste button at the top of the reader swaps to it and reads it, in one tap
- Tap any sentence to read from there; PDFs open on their real pages with the highlighter moving across them (switch to Text for large type; Avaa remembers your choice)
- **Hands-free mode** for the car or the kitchen: one huge sentence, tap anywhere to pause, swipe to skip, and the screen stays on
- Big controls, a one-tap speed button and time left
- Six themes: Auto, Light, Dark, and three glowing neon themes (Synthwave, Circuit, Arcade)
- Everything you open is kept in **Continue listening** with your place, bookmarks and settings (saved in your browser only)
- **Three kinds of voice**, chosen in Settings:
  - **Piper** (default): natural voice made on the phone itself. Keeps reading with the screen locked, with play/pause on the lock screen and in the car. Light on battery. Downloads once (about 60 MB) from Hugging Face and is kept on the phone. English and Persian voices.
  - **Kokoro**: the most natural voice, English only. Uses more battery and may warm the phone. Downloads once (about 90 MB).
  - **iPhone**: the phone's own voices. Instant, but stops when the screen locks.
- Persian text is read with a Persian voice automatically

## Files
| Path | What it is |
|---|---|
| `index.html` | The whole tool, in one file. |
| `apple-touch-icon.png`, `icon.svg` | The app icon (iPhone home screen and browser tab). |
| `ROADMAP.md` | Ideas for later improvements. |
| `tests/` | Browser tests with sample files: `cd tests && npm install && npm test` (needs Playwright with Chromium). Add `--shots` to save screenshots. |

## Version
The version is shown at the top of Settings. On every change, raise `APP_VERSION` and update `APP_UPDATED` near the top of the script in `index.html`: open copies compare their version with the live page and show a "Tap to update" banner when it is newer.
