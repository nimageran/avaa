# My Reading Assistant

A PDF reader that reads books aloud, sentence by sentence, and shows the page and the sentence being read. It runs entirely in the browser: no account, no server, no API keys.

**Open it:** https://nimageran.github.io/my-reading-assistant/

## What it does
- **Paste any text** and tap Listen, or **open a file**: PDF, Word (.docx) or text
- Shows the text in large type, tints the sentence being read and highlights each word as it is spoken
- Tap any sentence to read from there; for PDFs, switch between the text and the original pages
- **Hands-free mode** for the car or the kitchen: one huge sentence, tap anywhere to pause, swipe to skip, and the screen stays on
- Big controls, a one-tap speed button and time left
- Six themes: Auto, Light, Dark, and three glowing neon themes (Synthwave, Circuit, Arcade)
- Everything you open is kept in **Continue listening** with your place, bookmarks and settings (saved in your browser only)
- Any voice your device has, including Persian; Persian text is read with a Persian voice automatically

## Files
| Path | What it is |
|---|---|
| `index.html` | The whole tool, in one file. |
| `tests/` | Browser tests with sample files: `cd tests && npm install && npm test` (needs Playwright with Chromium). Add `--shots` to save screenshots. |

## Using it inside Streamlit
Copy `index.html` into the Streamlit app as `static/reader.html` and load it with `components.html(...)`, as the existing `Audio_Reader.py` page does.
