const { chromium } = require('playwright');
const path = require('path');
// Browser tests for index.html. Run: cd tests && npm install && npm test
// Optional: node run-tests.js [path-to-html] [screen-height]   (default ../index.html, 500)
// Uses a local PDF.js copy (pdfjs-dist) and a fake, Safari-like speech engine.
const T = __dirname;
const READER = path.resolve(process.argv[2] || path.join(T, '..', 'index.html'));
const FIX = path.join(T, 'fixtures');

const fakeSpeech = () => {
  // Safari-like fake: speaking takes 60ms; cancel() also fires 'end' on the current utterance.
  window.__spoken = [];
  const voices = [
    { name: 'Samantha', lang: 'en-US', voiceURI: 'sam', default: true, localService: true },
    { name: 'Dariush', lang: 'fa-IR', voiceURI: 'dar', default: false, localService: true },
    { name: 'Anna', lang: 'de-DE', voiceURI: 'anna', default: false, localService: true },
  ];
  let cur = null, timer = null;
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  const synth = {
    paused: false, onvoiceschanged: null,
    getVoices: () => voices,
    speak(u) {
      if (cur) return; // keep it simple: one at a time
      cur = u; window.__spoken.push(u.text);
      timer = setTimeout(() => { const x = cur; cur = null; x && x.onend && x.onend({}); }, 60);
    },
    cancel() {
      clearTimeout(timer);
      const x = cur; cur = null;
      if (x && x.onend) x.onend({});   // Safari behaviour
    },
    pause() {}, resume() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: +(process.argv[3] || 500) } });
  await ctx.addInitScript(fakeSpeech);
  await ctx.route(/cdnjs\.cloudflare\.com.*pdf\.min\.js$/, r => r.fulfill({ path: path.join(T, 'node_modules/pdfjs-dist/build/pdf.min.js'), contentType: 'text/javascript' }));
  await ctx.route(/cdnjs\.cloudflare\.com.*pdf\.worker\.min\.js$/, r => r.fulfill({ path: path.join(T, 'node_modules/pdfjs-dist/build/pdf.worker.min.js'), contentType: 'text/javascript' }));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('http://local/reader.html', r => r.fulfill({ path: READER, contentType: 'text/html' }));

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()); });
  let failed = 0;
  const ok = (cond, msg) => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + msg); };

  await page.goto('http://local/reader.html');

  // 1. password PDF shows an error instead of hanging
  await page.setInputFiles('#fileInput', path.join(FIX, 'locked.pdf'));
  await page.waitForTimeout(1500);
  const err = await page.evaluate(() => (document.getElementById('uploadError') || {}).textContent || '');
  const stuck = await page.evaluate(() => document.getElementById('loadingScreen').style.display);
  ok(/password/i.test(err), 'locked PDF shows message: ' + JSON.stringify(err) + ' loading=' + stuck);

  // 2. load the book
  await page.setInputFiles('#fileInput', path.join(FIX, 'book.pdf'));
  await page.waitForFunction(() => document.getElementById('app').style.display === 'flex', null, { timeout: 15000 });
  const sents = await page.evaluate(() => sentences.map(s => `[p${s.page}] ${s.text}`));
  console.log(sents.join('\n'));
  const all = sents.join(' ');
  ok(all.includes('Dr. Smith paid $3.50 for it.'), 'abbreviation + decimal kept');
  ok(sents.some(s => s.includes('This sentence continues onto the next line and then onto the next page and ends here.')), 'sentence across page break kept whole');
  ok(all.includes('information you need'), 'hyphenated word joined');
  ok(all.includes('See Fig. 2 for'), 'Fig. 2 not split');
  ok(sents.some(s => s.endsWith('No.')), '"No." kept as its own sentence');
  ok(all.includes('The last words have no full stop'), 'final text without full stop kept');
  ok(sents.every(s => s.length < 300 + 6), 'long sentence chunked');
  const toc = await page.evaluate(() => [...document.querySelectorAll('.toc-item')].map(e => e.textContent));
  ok(toc.length === 2 && toc[1].endsWith('4'), 'TOC shows page numbers: ' + JSON.stringify(toc));
  const voiceOpts = await page.evaluate(() => [...document.querySelectorAll('#voiceSelect option')].map(o => o.textContent));
  ok(voiceOpts.some(v => v.includes('fa-IR')), 'non-English voices listed: ' + JSON.stringify(voiceOpts));

  // 3. play through with Safari-like cancel: no skips or repeats
  await page.evaluate(() => { settings.pauseMs = 0; });
  await page.click('#playBtn');
  await page.waitForTimeout(250);
  await page.evaluate(() => skipSentence(1));   // skip mid-sentence
  await page.waitForTimeout(250);
  await page.evaluate(() => changeSpeed('1.25'));
  await page.waitForTimeout(1500);
  const spoken = await page.evaluate(() => window.__spoken);
  const total = sents.length;
  // expected: sequence where each item is same or next of previous (restart allowed on speed change), never jumping by 2
  const ids = spoken.map(t => sents.findIndex(s => s.endsWith(t)));
  let jumps = [];
  for (let i = 1; i < ids.length; i++) if (ids[i] - ids[i - 1] > 1 || ids[i] < ids[i - 1]) jumps.push([ids[i - 1], ids[i]]);
  console.log('spoken order:', ids.join(','));
  ok(jumps.length === 0 && ids[ids.length - 1] === total - 1, 'no skipped/doubled sentences; reached end');
  const playing = await page.evaluate(() => isPlaying);
  ok(!playing, 'stops at the end');

  // 4. bookmark a specific sentence, move away, come back
  await page.evaluate(() => goToSentence(3));
  await page.click('#bmBtn');
  await page.evaluate(() => goToSentence(8));
  await page.evaluate(() => openPanel('bookmarks'));
  await page.click('.bookmark-item');
  ok(await page.evaluate(() => idx) === 3, 'bookmark returns to the exact sentence');

  // 5. blank page jump
  await page.evaluate(() => jumpToPage(3));
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => currentPage === 3 && shownPage === 3), 'blank page shows and stays');

  // 6. rapid zoom changes end on final value
  await page.evaluate(() => { for (const z of [1.1, 1.3, 1.9, 2.2, 1.7]) changeZoom(z); });
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => shownZoom === 1.7), 'last zoom value is rendered');

  // 7. reload: position, bookmarks and settings restored
  await page.evaluate(() => { goToSentence(5); setTheme('sepia'); });
  await page.reload();
  await page.setInputFiles('#fileInput', path.join(FIX, 'book.pdf'));
  await page.waitForFunction(() => document.getElementById('app').style.display === 'flex', null, { timeout: 15000 });
  const r = await page.evaluate(() => ({ idx, bm: bookmarks.length, theme: document.body.className, rate: settings.rate, speed: document.getElementById('speedSelect').value }));
  ok(r.idx === 5 && r.bm === 1 && r.theme === 'sepia' && r.speed === '1.25', 'restored after reload: ' + JSON.stringify(r));

  // 8. auto-scroll moves the view at high zoom
  await page.evaluate(() => { changeZoom(2.5); });
  await page.waitForTimeout(500);
  await page.evaluate(() => goToSentence(sentences.length - 1));
  await page.waitForTimeout(500);
  const st = await page.evaluate(() => document.getElementById('viewerWrap').scrollTop);
  ok(st > 0, 'auto-scroll moved view, scrollTop=' + st);
  
  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
  await browser.close();
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})();
