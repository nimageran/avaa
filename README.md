# Avaa (آوا)

A read-aloud tool: paste any text or open a book, and it reads it to you while highlighting each word. Made for listening on the phone, in the car or while your hands are busy. It runs entirely in the browser: no account, no server, no API keys.

**Open it:** https://nimageran.github.io/avaa/

## What it does
- **Paste & listen** in one tap: copy text anywhere, open Avaa, tap once and it starts reading. Or type/paste into the box, or **open a file**: PDF, Word (.docx) or text
- Shows the text in large type, tints the sentence being read and highlights each word as it is spoken
- Tap any sentence to read from there; for PDFs, switch to the original pages and watch the highlighter move across the real page
- **Hands-free mode** for the car or the kitchen: one huge sentence, tap anywhere to pause, swipe to skip, and the screen stays on
- Lets the phone lock while it reads, and tries to keep reading with the screen off (to be confirmed on iPhone)
- Big controls, a one-tap speed button and time left
- Six themes: Auto, Light, Dark, and three glowing neon themes (Synthwave, Circuit, Arcade)
- Everything you open is kept in **Continue listening** with your place, bookmarks and settings (saved in your browser only)
- Any voice your device has, including Persian; Persian text is read with a Persian voice automatically

## Files
| Path | What it is |
|---|---|
| `index.html` | The whole tool, in one file. |
| `apple-touch-icon.png`, `icon.svg` | The app icon (iPhone home screen and browser tab). |
| `ROADMAP.md` | Ideas for later improvements. |
| `tests/` | Browser tests with sample files: `cd tests && npm install && npm test` (needs Playwright with Chromium). Add `--shots` to save screenshots. |

## Version
The version is shown at the top of Settings. On every change, raise `APP_VERSION` and update `APP_UPDATED` near the top of the script in `index.html`: open copies compare their version with the live page and show a "Tap to update" banner when it is newer.
