// Browser tests for index.html. Run: cd tests && npm install && npm test
// Optional: node run-tests.js [path-to-html] [--shots]   (--shots saves screenshots in tests/shots/)
// Uses local copies of PDF.js and mammoth, and a fake speech engine that behaves like
// Safari (cancel() also fires "end") and reports word boundaries.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const T = __dirname;
const FIX = path.join(T, 'fixtures');
const args = process.argv.slice(2);
const READER = path.resolve(args.find(a => !a.startsWith('--')) || path.join(T, '..', 'index.html'));
const SHOTS = args.includes('--shots');

const fakeSpeech = () => {
  window.__spoken = [];
  const voices = [
    { name: 'Samantha', lang: 'en-US', voiceURI: 'sam', default: true, localService: true },
    { name: 'Dariush', lang: 'fa-IR', voiceURI: 'dar', default: false, localService: true },
    { name: 'Anna', lang: 'de-DE', voiceURI: 'anna', default: false, localService: true },
  ];
  let cur = null, timers = [], queue = [];
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const synth = {
    paused: false, onvoiceschanged: null,
    getVoices: () => voices,
    speak(u) {
      if (cur) { queue.push(u); return; }    // like real engines: later sentences wait their turn
      cur = u;
      if (u.onstart) setTimeout(() => cur === u && u.onstart({}), 0);
      window.__spoken.push({ text: u.text, voice: u.voice ? u.voice.name : null, rate: u.rate });
      const words = [...u.text.matchAll(/\S+/g)];
      const step = window.__wordMs || 8;
      words.forEach((m, k) => timers.push(setTimeout(() => { if (cur === u && u.onboundary) u.onboundary({ name: 'word', charIndex: m.index }); }, k * step)));
      timers.push(setTimeout(() => { if (cur !== u) return; cur = null; clear(); u.onend && u.onend({}); const n = queue.shift(); if (n) synth.speak(n); }, Math.max(40, words.length * step + 10)));
    },
    cancel() { clear(); queue = []; const x = cur; cur = null; if (x && x.onend) x.onend({}); },   // Safari behaviour
    pause() {}, resume() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.__wake = 0;
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
    request: async () => { window.__wake++; return { release: async () => {}, addEventListener() {} }; } } });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    readText: async () => { if (window.__clipDenied) throw new Error('denied'); return window.__clip || ''; },
    writeText: async v => { window.__clip = v; } } });
  // Fake natural voice (Piper/Kokoro): silent WAV, about 60 ms per word, plus the pause
  window.__aiCalls = [];
  window.AvaaFakeVoice = async (engine, voice, text, pauseMs) => {
    window.__aiCalls.push({ engine, voice, text, pauseMs });
    await new Promise(r => setTimeout(r, 15));
    if (window.__aiFail === engine) throw new Error('offline');
    const rate = 8000, speech = text.split(/\s+/).length * 0.06, n = Math.round(rate * (speech + pauseMs / 1000));
    const v = new DataView(new ArrayBuffer(44 + n * 2));
    const w = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    return { url: URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' })), speech };
  };
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: false });
  await ctx.addInitScript(fakeSpeech);
  const local = (re, file) => ctx.route(re, r => r.fulfill({ path: path.join(T, 'node_modules', file), contentType: 'text/javascript' }));
  await local(/pdf\.js\/3\.11\.174\/pdf\.min\.js$/, 'pdfjs-dist/build/pdf.min.js');
  await local(/pdf\.js\/3\.11\.174\/pdf\.worker\.min\.js$/, 'pdfjs-dist/build/pdf.worker.min.js');
  await local(/mammoth@1\.8\.0\/mammoth\.browser\.min\.js$/, 'mammoth/mammoth.browser.min.js');
  if (!SHOTS) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());   // real fonts only for screenshots
  let serveVersion = null;   // when set, update checks see this newer version
  await ctx.route(/^http:\/\/local\/(\?.*)?$/, r => {
    if (serveVersion && /[?&]check=/.test(r.request().url())) {
      const html = fs.readFileSync(READER, 'utf8').replace(/const APP_VERSION = '[^']+'/, `const APP_VERSION = '${serveVersion}'`);
      return r.fulfill({ body: html, contentType: 'text/html' });
    }
    return r.fulfill({ path: READER, contentType: 'text/html' });
  });

  await ctx.route(/^http:\/\/local\/[\w.-]+\.(png|svg)$/, r => r.fulfill({ path: path.join(path.dirname(READER), r.request().url().split('/').pop()) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()); });
  let failed = 0;
  const ok = (cond, msg) => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + msg); };
  const shot = async name => { if (SHOTS) { fs.mkdirSync(path.join(T, 'shots'), { recursive: true }); await page.screenshot({ path: path.join(T, 'shots', name + '.png') }); } };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const readerOpen = () => page.waitForFunction(() => !document.getElementById('reader').hidden, null, { timeout: 15000 });

  await page.goto('http://local/');
  ok(await page.isVisible('#pasteBox') && await page.isHidden('#recentSec'), 'home shows paste box, no recent list yet');
  await shot('1-home-empty');

  // ── Natural voice (Piper by default) ──
  ok(await ev(() => settings.engine === 'piper' && document.getElementById('voiceName').textContent === 'HFC'), 'Piper natural voice is the default');
  await page.fill('#pasteBox', 'The first sentence is here. A second one follows it. And the third one ends the text.');
  await page.click('#listenBtn');
  await readerOpen();
  await page.waitForFunction(() => !aiAudio.paused && aiAudio.currentTime > 0, null, { timeout: 5000 });
  ok(await ev(() => isPlaying && __aiCalls[0].engine === 'piper' && __aiCalls[0].voice === 'en_US-hfc_female-medium' && !__spoken.some(x => x.text)),
    'reads with Piper as real audio, not the phone voice');
  ok(await ev(() => __aiCalls.length === 3), 'next sentences are made ahead of time');
  await page.waitForTimeout(120);
  ok(await ev(() => !!document.querySelector('#textInner .s.on mark')), 'word highlight follows the natural voice');
  await page.click('#playBtn');
  const pausedAt = await ev(() => ({ i: idx, t: aiAudio.currentTime, src: aiAudio.src }));
  ok(await ev(() => !isPlaying && aiAudio.paused), 'pause stops the audio');
  await page.click('#playBtn');
  await page.waitForTimeout(60);
  ok(await ev(p => isPlaying && !aiAudio.paused && aiAudio.src === p.src && idx === p.i, pausedAt), 'play carries on mid-sentence');
  await page.click('#speedBtn');
  ok(await ev(() => aiAudio.playbackRate === 1.25), 'speed changes the natural voice at once');
  await page.click('#speedBtn'); await page.click('#speedBtn'); await page.click('#speedBtn'); await page.click('#speedBtn'); await page.click('#speedBtn');
  ok(await ev(() => settings.rate === 1), 'speed back to 1×');
  await ev(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => !isPlaying, null, { timeout: 8000 });
  ok(await ev(() => idx === 2 && !__spoken.some(x => x.text)), 'keeps reading to the end with the screen locked, using audio only');
  await ev(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await page.click('#homeBtn');

  // Persian and Kokoro
  await page.fill('#pasteBox', 'سلام دوست من. امروز هوا خوب است.');
  await page.click('#listenBtn');
  await readerOpen();
  await page.waitForTimeout(100);
  ok(await ev(() => __aiCalls[__aiCalls.length - 1].voice.startsWith('fa_IR')), 'Persian text uses the Persian Piper voice');
  await page.click('.player-extra [data-sheet="settings"]');
  await page.click('[data-engine="kokoro"]');
  ok(await ev(() => settings.engine === 'kokoro' && [...document.querySelectorAll('#voiceSelect option')].some(o => o.value === 'af_heart')
    && /English only/.test(document.getElementById('engineHint').textContent)), 'Kokoro can be chosen, with its own voices');
  await page.waitForTimeout(100);
  ok(await ev(() => __aiCalls[__aiCalls.length - 1].engine === 'piper'), 'Kokoro has no Persian, so Persian stays on Piper');
  await page.keyboard.press('Escape');
  await page.click('#homeBtn');
  await page.fill('#pasteBox', 'Kokoro reads this English text. It sounds very natural.');
  await page.click('#listenBtn');
  await readerOpen();
  await page.waitForTimeout(100);
  ok(await ev(() => __aiCalls[__aiCalls.length - 1].engine === 'kokoro' && __aiCalls[__aiCalls.length - 1].voice === 'af_heart'), 'English text reads with Kokoro');
  await ev(() => { window.__aiFail = 'kokoro'; aiClear(); goToSentence(0, true); });
  await page.waitForTimeout(200);
  ok(await ev(() => __aiCalls[__aiCalls.length - 1].engine === 'piper' && isPlaying) && /Kokoro could not start \(offline\)\. Reading with Piper/.test(await page.textContent('#toast')),
    'if Kokoro cannot start, Piper takes over and the reason is shown');
  await ev(() => { window.__aiFail = 'piper'; aiClear(); goToSentence(0, true); });
  await page.waitForTimeout(200);
  ok(await ev(() => __spoken.some(x => x.text) && isPlaying) && /phone’s voice/.test(await page.textContent('#toast')), 'if Piper cannot start either, the phone voice takes over');
  await ev(() => { aiFailed.kokoro = aiFailed.piper = false; });
  await ev(() => { window.__aiFail = null; if (isPlaying) togglePlay(); });
  await page.click('.player-extra [data-sheet="settings"]');
  await page.click('[data-engine="system"]');
  ok(await ev(() => settings.engine === 'system' && document.getElementById('voiceSelect').value === 'sam' && !document.getElementById('systemVoiceHint').hidden), 'iPhone voice can be chosen');
  await page.keyboard.press('Escape');
  await page.click('#homeBtn');
  for (let k = 0; k < 3; k++) await ev(() => forget(library()[0].id));
  await ev(() => { __spoken.length = 0; });

  // ── Pasted text (phone voice from here on) ──
  await page.click('#listenBtn');
  ok(/no text/i.test(await page.textContent('#homeError')), 'empty paste shows a clear message');

  // Paste & listen
  ok(await ev(() => document.getElementById('pasteBtn').classList.contains('btn-primary')), 'Paste & listen is the main button when the box is empty');
  await page.fill('#pasteBox', 'x');
  ok(await ev(() => document.getElementById('listenBtn').classList.contains('btn-primary')), 'Listen becomes the main button once the box has text');
  await page.fill('#pasteBox', '');
  await page.click('#pasteBtn');
  ok(/clipboard is empty/i.test(await page.textContent('#toast')), 'empty clipboard explains what to do');
  await ev(() => { window.__clipDenied = true; });
  await page.click('#pasteBtn');
  ok(/long-press/i.test(await page.textContent('#toast')) && await ev(() => document.activeElement.id === 'pasteBox'), 'blocked clipboard falls back to the box');
  await ev(() => { window.__clipDenied = false; window.__clip = 'Copied from somewhere else. It should start reading at once.'; });
  await page.click('#pasteBtn');
  await readerOpen();
  await page.waitForTimeout(60);
  ok(await ev(() => sentences.length === 2 && isPlaying && __spoken.some(s => s.text === 'Copied from somewhere else.')), 'one tap pastes and starts reading');
  await ev(() => { if (isPlaying) togglePlay(); });
  await page.click('#homeBtn');
  await ev(() => forget(library()[0].id));

  const pasted = 'This line was wrapped\nin the middle of a sentence. Here is another one!\n\nA second paragraph starts here. It has two sentences.';
  await ev(() => { window.__wordMs = 40; });
  await page.fill('#pasteBox', pasted);
  await page.click('#listenBtn');
  await readerOpen();
  const ps = await ev(() => sentences.map(s => (s.para ? '¶ ' : '') + s.text));
  console.log('  ' + ps.join('\n  '));
  ok(ps[0] === '¶ This line was wrapped in the middle of a sentence.', 'wrapped line re-joined into one sentence');
  ok(ps.filter(s => s.startsWith('¶')).length === 2 && (await page.$$('#textInner p')).length === 2, 'two paragraphs kept');
  await page.waitForTimeout(150);
  ok(await ev(() => !!document.querySelector('#textInner .s.on mark')), 'spoken word is highlighted');
  ok(await ev(() => isPlaying) && (await ev(() => __spoken.length)) >= 1, 'Listen starts reading right away');
  ok(await ev(() => __wake === 0), 'just listening does not keep the screen on');
  await shot('2-reader-text');

  await page.click('#speedBtn');
  ok((await page.textContent('#speedBtn')) === '1.25×' && await ev(() => settings.rate === 1.25), 'speed button cycles 1× → 1.25×');

  // swap to new copied text straight from the reader
  await ev(() => { window.__clip = 'Something new to read. It replaces the old text.'; });
  await page.click('#readerPasteBtn');
  await page.waitForTimeout(100);
  ok(await ev(() => sentences[0].text === 'Something new to read.' && isPlaying && !document.getElementById('reader').hidden), 'paste button in the reader swaps to the new text and reads it');
  await page.click('#homeBtn');
  await ev(() => forget(library()[0].id));
  await page.fill('#pasteBox', pasted);
  await page.click('#listenBtn');
  await readerOpen();

  // tap a sentence to read from there
  await page.click('#textInner .s[data-i="3"]');
  ok(await ev(() => idx === 3 && isPlaying), 'tapping a sentence reads from there');

  // hands-free
  await ev(() => { window.__wordMs = 400; });
  await page.click('#handsBtn');
  ok(await page.isVisible('#hands'), 'hands-free opens');
  ok(await ev(() => __wake > 0), 'hands-free mode keeps the screen on');
  await ev(() => goToSentence(1));
  await page.waitForTimeout(100);
  await shot('3-hands-free');
  const box = await page.locator('#hands').boundingBox();
  await page.mouse.click(box.width / 2, box.height / 2);
  ok(!(await ev(() => isPlaying)) && (await page.textContent('#handsState')) === 'Paused', 'tap anywhere pauses');
  await page.mouse.move(300, 400); await page.mouse.down(); await page.mouse.move(80, 410, { steps: 5 }); await page.mouse.up();
  ok(await ev(() => idx === 2), 'swipe left skips to the next sentence');
  await page.keyboard.press('Escape');
  ok(await page.isHidden('#hands'), 'Escape leaves hands-free');
  await ev(() => { window.__wordMs = 8; });

  await page.click('#homeBtn');
  ok(await page.isVisible('#recentSec') && (await page.textContent('#recentList')).includes('Pasted text'), 'pasted text appears in Continue listening');
  await page.click('.recent-open');
  await readerOpen();
  ok(await ev(() => idx === 2), 'reopening resumes at the same sentence');
  await page.click('#homeBtn');

  // ── Persian text picks a Persian voice ──
  await page.fill('#pasteBox', 'سلام دوست من. امروز هوا خوب است.');
  await page.click('#listenBtn');
  await readerOpen();
  await page.waitForTimeout(100);
  const last = await ev(() => __spoken[__spoken.length - 1]);
  ok(last && last.voice === 'Dariush', 'Persian text is read with the Persian voice: ' + JSON.stringify(last));
  ok(await ev(() => sentences.length === 2), 'Persian text split into 2 sentences');
  await ev(() => { if (isPlaying) togglePlay(); });
  await page.click('#homeBtn');

  // ── Locked PDF ──
  await page.setInputFiles('#fileInput', path.join(FIX, 'locked.pdf'));
  await page.waitForFunction(() => document.getElementById('homeError').textContent.length > 0, null, { timeout: 15000 });
  ok(/password/i.test(await page.textContent('#homeError')) && await page.isHidden('#loading'), 'locked PDF shows a message');

  // ── PDF ──
  await page.setInputFiles('#fileInput', path.join(FIX, 'book.pdf'));
  await readerOpen();
  const sents = await ev(() => sentences.map(s => `[p${s.page}]${s.para ? '¶' : ''} ${s.text}`));
  console.log('  ' + sents.map(s => s.slice(0, 100)).join('\n  '));
  const all = sents.join(' ');
  ok(all.includes('Dr. Smith paid $3.50 for it.'), 'abbreviation + decimal kept');
  ok(sents.some(s => s.includes('This sentence continues onto the next line and then onto the next page and ends here.')), 'sentence across page break kept whole');
  ok(all.includes('information you need'), 'hyphenated word joined');
  ok(all.includes('See Fig. 2 for'), 'Fig. 2 not split');
  ok(sents.some(s => s.endsWith('No.')), '"No." kept as its own sentence');
  ok(sents.some(s => s.startsWith('[p2]¶ A new paragraph')), 'paragraph gap detected in PDF');
  ok(all.includes('The last words have no full stop'), 'final text without full stop kept');
  ok(sents.every(s => s.length < 300 + 8), 'long sentence chunked');
  ok(await page.isVisible('#viewSwitch'), 'Text/Page switch shown for PDF');
  ok((await page.$$('.page-label')).length === 3, 'page labels in text view');
  await page.waitForTimeout(600);
  ok(await ev(() => view === 'page' && document.getElementById('pdfCanvas').width > 300), 'a PDF opens on its real page by default');
  await ev(() => setView('text'));

  // Safari-like cancel: no skipped or doubled sentences
  await ev(() => { settings.pauseMs = 0; goToSentence(0, true); });
  await page.waitForTimeout(200);
  await ev(() => skip(1));
  await page.waitForTimeout(3000);
  const spoken = await ev(() => __spoken.map(s => s.text));
  const pdfSents = await ev(() => sentences.map(s => s.text));
  const start = spoken.lastIndexOf(pdfSents[0]);
  const ids = spoken.slice(start).map(t => pdfSents.indexOf(t));
  const jumps = ids.filter((v, k) => k > 0 && (v - ids[k - 1] > 1 || v < ids[k - 1]));
  console.log('  spoken order: ' + ids.join(','));
  ok(jumps.length === 0 && ids[ids.length - 1] === pdfSents.length - 1 && !(await ev(() => isPlaying)), 'no skipped/doubled sentences; stops at the end');

  // phone locks while reading: the rest is handed to the speech engine at once
  const setHidden = h => ev(h => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await ev(() => { __spoken.length = 0; goToSentence(2, true); });
  await page.waitForTimeout(30);
  await setHidden(true);
  await page.waitForTimeout(40);
  const queued = await ev(() => background ? background.utts.length : 0);
  ok(queued === (await ev(() => sentences.length - 2)), 'on lock, all the rest is queued for the speech engine (' + queued + ')');
  await page.waitForTimeout(500);
  const bgIdx = await ev(() => idx);
  ok(bgIdx > 3, 'reading continues while locked, now at sentence ' + bgIdx);
  await setHidden(false);
  await page.waitForTimeout(30);
  ok(await ev(() => background === null && isPlaying), 'unlocking returns to normal reading');
  const sp = await ev(() => __spoken.map(s => s.text));
  const sIds = sp.map(x => pdfSents.indexOf(x));
  ok(sIds.every((v, k) => k === 0 || v >= sIds[k - 1]) && sIds[sIds.length - 1] === bgIdx, 'no going backwards; resumes from the sentence being read: ' + sIds.join(','));
  await ev(() => { if (isPlaying) togglePlay(); });
  ok(!(await ev(() => isPlaying)) && await ev(() => background === null), 'pause works after unlocking');

  // page view
  await page.click('#viewSwitch [data-view="page"]');
  await page.waitForTimeout(600);
  ok(await ev(() => view === 'page' && document.getElementById('pdfCanvas').width > 300), 'page view draws the PDF page');
  await ev(() => goToSentence(0));
  await page.waitForTimeout(300);
  await page.click('#nextPageBtn');
  await page.waitForTimeout(400);
  ok(await ev(() => currentPage === 2 && sentences[idx].page === 2), 'next page button moves to page 2');
  await shot('4-reader-page');

  // highlighter on the real PDF page
  await ev(() => { window.__wordMs = 300; goToSentence(1, true); });
  await page.waitForTimeout(450);
  const hl = await ev(() => {
    const c = document.getElementById('pdfCanvas').getBoundingClientRect();
    const rel = d => { const r = d.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; };
    return { s: [...document.querySelectorAll('#hlLayer .hl-s')].map(rel), w: [...document.querySelectorAll('#hlLayer .hl-w')].map(rel), scale: c.width / 612,
             spanPages: [...new Set(sentences[2].segs.map(g => g.p))] };
  });
  console.log('  page highlight: ' + JSON.stringify(hl).slice(0, 200));
  const top = 72 * hl.scale;   // the first line sits 72pt from the top of the page
  ok(hl.s.length === 1 && hl.s[0].x > 72 * hl.scale && Math.abs(hl.s[0].y + hl.s[0].h * 0.8 - top) < 6, 'sentence highlighted at its place on the page');
  ok(hl.w.length === 1 && hl.w[0].x > hl.s[0].x + 5 && hl.w[0].x + hl.w[0].w <= hl.s[0].x + hl.s[0].w + 1, 'spoken word highlighted inside the sentence');
  ok(hl.spanPages.join() === '1,2', 'sentence running onto the next page has boxes on both pages');
  await shot('4b-page-highlight');
  await ev(() => { if (isPlaying) togglePlay(); window.__wordMs = 8; });

  // PDFs saved before this feature get their boxes worked out on first Page view
  await ev(() => { sentences.forEach(x => delete x.segs); });
  await page.click('#viewSwitch [data-view="text"]');
  await page.click('#viewSwitch [data-view="page"]');
  await page.waitForTimeout(800);
  ok(await ev(() => sentences.every(x => Array.isArray(x.segs)) && document.querySelectorAll('#hlLayer .hl-s').length > 0), 'older saved PDFs get page highlights too');
  await page.click('#viewSwitch [data-view="text"]');

  // contents + bookmarks
  await ev(() => goToSentence(4));
  await page.click('#bookmarkBtn');
  await ev(() => goToSentence(8));
  await page.click('[data-sheet="contents"]');
  const outline = await page.$$eval('#outlineList li', els => els.map(e => e.textContent));
  ok(outline.length === 2 && outline[1].includes('p. 4'), 'chapters listed with pages: ' + JSON.stringify(outline));
  await page.click('#contentsTabs [data-tab="bookmarks"]');
  await shot('5-bookmarks');
  await page.click('#bookmarkList .main');
  ok(await ev(() => idx === 4) && await page.isHidden('#contentsSheet'), 'bookmark returns to the exact sentence');

  // settings
  await page.click('.player-extra [data-sheet="settings"]');
  ok(/^Avaa version \d+\.\d+, updated \d{1,2} \w{3} \d{4}$/.test(await page.textContent('#appVersion')), 'version shown at the top of Settings: ' + await page.textContent('#appVersion'));
  await page.waitForTimeout(300);
  await shot('6a-settings-top');
  await page.click('[data-theme-btn="dark"]');
  await ev(() => setTextSize(24));
  await shot('6-settings-dark');
  await page.keyboard.press('Escape');
  ok(await page.isHidden('#settingsSheet'), 'Escape closes settings');
  await shot('7-reader-dark');

  // neon theme
  await page.click('.player-extra [data-sheet="settings"]');
  await page.click('[data-theme-btn="synthwave"]');
  ok(await ev(() => document.documentElement.dataset.theme === 'synthwave' && getComputedStyle(document.documentElement).getPropertyValue('--marker').trim() === '#FF2FD1'
    && document.getElementById('themeColor').content === '#160B26'), 'Synthwave theme applies its colors');
  await page.waitForTimeout(400);
  await page.locator('.themes').scrollIntoViewIfNeeded();
  await shot('9-settings-synthwave');
  await page.keyboard.press('Escape');
  await ev(() => goToSentence(5, true));
  await page.waitForTimeout(120);
  await shot('10-reader-synthwave');
  for (const th of ['circuit', 'arcade']) {
    await ev(t => setTheme(t), th);
    await page.waitForTimeout(80);
    await shot('11-reader-' + th);
  }
  await ev(() => { if (isPlaying) togglePlay(); goToSentence(4); setTheme('dark'); });

  // ── Word file ──
  await page.click('#homeBtn');
  await page.setInputFiles('#fileInput', path.join(FIX, 'notes.docx'));
  await readerOpen();
  const ws = await ev(() => sentences.map(s => (s.para ? '¶ ' : '') + s.text));
  ok(ws.length === 4 && ws[0] === '¶ Field notes' && ws[3] === '¶ A second paragraph follows here.', 'Word file read with paragraphs: ' + JSON.stringify(ws));
  await page.click('#homeBtn');
  ok((await page.textContent('#recentList')).includes('Word'), 'Word file listed as Word');
  await shot('8-home-recent');

  // ── Update banner ──
  await page.waitForTimeout(100);
  ok(await page.isHidden('#updatePill'), 'no update banner when already up to date');
  await page.click('[data-sheet="settings"]');
  await page.click('#checkUpdateBtn');
  await page.waitForTimeout(200);
  ok(/latest version/i.test(await page.textContent('#toast')), 'Check for updates says it is the latest');
  await page.keyboard.press('Escape');
  serveVersion = '9.9';
  await ev(() => checkForUpdate());
  await page.waitForTimeout(200);
  ok(await page.isVisible('#updatePill') && (await page.textContent('#updatePill')).includes('9.9'), 'newer version shows the update banner');
  await shot('12-update-banner');
  serveVersion = null;
  await Promise.all([page.waitForNavigation(), page.click('#updatePill')]);
  await page.waitForTimeout(200);
  ok(await ev(() => location.search === '' && document.getElementById('updatePill').hidden), 'tapping the banner reloads the page and tidies the address');

  // ── Reload: everything restored from storage, PDF pages too ──
  await page.reload();
  const titles = await page.$$eval('.recent-title', els => els.map(e => e.textContent));
  ok(titles.length === 4 && titles[0] === 'notes' && titles[1] === 'book', 'library restored after reload: ' + JSON.stringify(titles));
  ok(await ev(() => document.documentElement.dataset.theme === 'dark' && settings.textSize === 24 && settings.rate === 1.25), 'settings restored');
  await page.click('.recent-open >> nth=1');
  await readerOpen();
  ok(await ev(() => idx === 4 && bookmarks.length === 1), 'PDF position and bookmark restored');
  await page.click('#viewSwitch [data-view="page"]');
  await page.waitForTimeout(800);
  ok(await ev(() => view === 'page' && document.getElementById('pdfCanvas').width > 300), 'saved PDF pages open without picking the file again');
  await page.click('#viewSwitch [data-view="text"]');
  await page.click('#homeBtn');
  await page.click('.recent-open >> nth=0');
  await page.click('#homeBtn');
  await page.click('.recent-open >> nth=1');
  await readerOpen();
  await page.waitForTimeout(300);
  ok(await ev(() => view === 'text' && settings.pdfView === 'text'), 'choosing Text for a PDF is remembered');

  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
  await browser.close();
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})();
