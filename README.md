# My Reading Assistant

A PDF reader that reads books aloud, sentence by sentence, and shows the page and the sentence being read. It runs entirely in the browser: no account, no server, no API keys.

**Open it:** https://nimageran.github.io/my-reading-assistant/

## What it does
- Reads a PDF aloud with the browser's built-in voices (any language your device has, including Persian if installed)
- Shows the sentence being read and follows it on the page
- Tap the left/right edge of the page to turn pages
- Contents (from the PDF's outline), bookmarks, jump to page
- Speed, voice, pause between sentences, themes (Dark, Sepia, Paper), Drive mode
- Remembers your place, bookmarks and settings for each book (saved in your browser only)

## Files
| Path | What it is |
|---|---|
| `index.html` | The reader. One self-contained file. |
| `legacy/ai-reading-assistant.html` | The earlier AI Reading Assistant (text column, select-to-hear, AI summary box), kept for reference. Older versions are in the git history. |
| `tests/` | Browser tests with sample PDFs: `cd tests && npm install && npm test` (needs Playwright with Chromium). |

## Using it inside Streamlit
Copy `index.html` into the Streamlit app as `static/reader.html` and load it with `components.html(...)`, as the existing `Audio_Reader.py` page does.
