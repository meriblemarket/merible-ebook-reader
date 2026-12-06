// Smoke test for Merible Reader: opens a generated EPUB and PDF in headless Chromium,
// then exercises every layout, color scheme, page-turn control and animation setting,
// plus comics (CBZ), text files (TXT), bookmarks, highlights, notes, dictionary, search,
// read aloud and reading stats.
// Run: npm install && npx playwright install chromium && node tests/smoke.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'www');

// ---------- sample books ----------
async function makeEpub() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  const para = 'The quick brown fox jumps over the lazy dog while the reader turns another page of this long and winding sample chapter. ';
  const chapters = [];
  for (let c = 1; c <= 6; c++) {
    const body = Array.from({ length: 40 }, (_, i) => `<p>${c}.${i + 1} ${para.repeat(3)}</p>`).join('');
    zip.file(`OEBPS/ch${c}.xhtml`, `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${c}</title></head><body><h1>Chapter ${c}</h1>${body}</body></html>`);
    chapters.push(c);
  }
  zip.file('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol>${chapters.map(c => `<li><a href="ch${c}.xhtml">Chapter ${c}</a></li>`).join('')}</ol></nav></body></html>`);
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">merible-test</dc:identifier><dc:title>Smoke Test Book</dc:title><dc:creator>Merible QA</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${chapters.map(c => `<item id="c${c}" href="ch${c}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map(c => `<itemref idref="c${c}"/>`).join('')}</spine></package>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

function makePdf(pages) {
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = [];
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let i = 0; i < pages; i++) {
    const p = 4 + i * 2, c = p + 1;
    kids.push(`${p} 0 R`);
    const stream = `BT /F1 48 Tf 72 700 Td (Page ${i + 1}) Tj ET`;
    objs[p] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${c} 0 R >>`;
    objs[c] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  for (let i = 1; i < objs.length; i++) { offs[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

// ---------- static server ----------
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/`;

// ---------- test helpers ----------
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
// Uncaught errors are reported with their stack; for the minified libraries, the code around the error is shown too
const libSnippet = stack => (stack || '').split('\n').slice(1, 6).map(l => {
  const m = l.match(/lib\/([\w.]+\.js):(\d+):(\d+)/);
  if (!m) return l.trim();
  try { const src = fs.readFileSync(path.join(root, 'lib', m[1]), 'utf8').split('\n')[+m[2] - 1]; return `${l.trim()}  ⟶  ${src.slice(Math.max(0, +m[3] - 120), +m[3] + 60)}`; } catch { return l.trim(); }
}).join('\n      ');
page.on('pageerror', e => errors.push('pageerror: ' + e.message + '\n      ' + libSnippet(e.stack)));
page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) errors.push('console: ' + m.text()); });
// Dictionary lookups are answered locally so the test never depends on the network
await page.route('https://api.dictionaryapi.dev/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify([{ word: 'quick', phonetic: '/kwɪk/', meanings: [{ partOfSpeech: 'adjective', definitions: [{ definition: 'Moving fast or doing something in a short time.', example: 'a quick learner' }] }] }]) }));
await page.goto(url);
await page.waitForFunction(() => window.JSZip && window.ePub && window.pdfjsLib);

const epub = (await makeEpub()).toString('base64');
const pdf = makePdf(12).toString('base64');
await page.evaluate(async ({ epub, pdf }) => {
  const mk = (b64, name, type) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new File([u], name, { type }); };
  // a 6-page comic made of colored PNG pages
  const cv = document.createElement('canvas'); cv.width = 400; cv.height = 600; const ctx = cv.getContext('2d');
  const zip = new JSZip();
  for (let i = 1; i <= 6; i++) {
    ctx.fillStyle = `hsl(${i * 50},70%,60%)`; ctx.fillRect(0, 0, 400, 600);
    ctx.fillStyle = '#000'; ctx.font = '60px sans-serif'; ctx.fillText('Page ' + i, 80, 300);
    zip.file(`pages/${String(i).padStart(3, '0')}.png`, await new Promise(r => cv.toBlob(r, 'image/png')));
  }
  zip.file('ComicInfo.xml', '<ComicInfo><Series>Smoke Comic</Series><Number>1</Number><Writer>QA</Writer></ComicInfo>');
  const cbz = new File([await zip.generateAsync({ type: 'blob' })], 'smoke.cbz');
  // a hard-wrapped plain-text novel with 5 chapters
  const line = 'It was a bright cold day in the sample text, and the\nclocks were striking thirteen as the reader went on.';
  const txtBody = Array.from({ length: 5 }, (_, c) => `Chapter ${c + 1}\n\n` + Array.from({ length: 30 }, (_, i) => `${c + 1}.${i + 1} ${line}`).join('\n\n')).join('\n\n');
  const txt = new File(['A Plain Tale\n\n' + txtBody], 'smoke.txt', { type: 'text/plain' });
  const junk = new File(['x'.repeat(5000)], 'README.txt', { type: 'text/plain' });
  const files = [mk(epub, 'smoke.epub', 'application/epub+zip'), mk(pdf, 'smoke.pdf', 'application/pdf'), cbz, txt, junk];
  await loadBooks(files.map(f => ({ name: f.name, path: 'Test/' + f.name, getFile: async () => f })));
}, { epub, pdf });
await page.waitForFunction(() => state.books.every(b => b.metaDone), null, { timeout: 30000 });

console.log('Library');
ok(await page.evaluate(() => state.books.length === 4), 'EPUB, PDF, CBZ and TXT added (README.txt skipped)');
ok(await page.evaluate(() => state.books.find(b => b.type === 'epub').title === 'Smoke Test Book'), 'EPUB title read from metadata');
ok(await page.evaluate(() => !!state.books.find(b => b.type === 'pdf').cover), 'PDF cover rendered from page 1');
ok(await page.evaluate(() => { const b = state.books.find(b => b.type === 'cbz'); return b.title === 'Smoke Comic #1' && b.author === 'QA' && !!b.cover; }), 'comic title, writer and cover read from the CBZ');
ok(await page.evaluate(() => state.books.find(b => b.type === 'txt').title === 'smoke'), 'TXT book listed');
await page.click('#typeSeg button[data-t="cbz"]');
ok(await page.locator('#grid .book').count() === 1, 'Comics filter shows the comic');
await page.click('#typeSeg button[data-t="all"]');
await page.selectOption('#status', 'new');
ok(await page.locator('#grid .book').count() === 4, '"Not started" filter shows all new books');
await page.selectOption('#status', 'all');

console.log('Settings panel');
await page.click('#openSettingsLib');
ok(await page.isVisible('#settings.open'), 'opens from the library');
ok(await page.locator('#settingsBody [data-k="layout"]').count() === 4, 'layout options shown');
await page.click('#settingsBody button[data-k="theme"][data-v="dark"]');
ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() === '#121316'), 'dark theme recolors the app');
await page.click('#closeSettings');

const wait = ms => page.waitForTimeout(ms);
const epubCfi = () => page.evaluate(() => R.rendition?.currentLocation()?.start?.cfi);
const set = (k, v) => page.evaluate(([k, v]) => setSetting(k, v), [k, v]);

// ---------- EPUB ----------
console.log('EPUB');
await page.evaluate(() => openBook(state.books.find(b => b.type === 'epub')));
await page.waitForFunction(() => R.rendition && R.rendition.currentLocation()?.start, null, { timeout: 20000 });
await wait(400);
ok(true, 'opened');
for (const layout of ['single', 'double', 'auto', 'scroll']) {
  await set('layout', layout); await wait(900);
  const info = await page.evaluate(() => {
    const ifr = document.querySelector('#epubView iframe');
    return { frames: document.querySelectorAll('#epubView iframe').length, text: ifr?.contentDocument?.body?.innerText.length || 0, spread: R.rendition.settings.spread, flow: R.rendition.settings.flow };
  });
  ok(info.frames > 0 && info.text > 100, `layout "${layout}" shows text (flow=${info.flow}, spread=${info.spread})`);
}
await set('layout', 'auto'); await wait(800);
for (const anim of ['none', 'slide', 'fade', 'flip', 'zoom']) {
  await set('anim', anim); await wait(500);
  const before = await epubCfi();
  await page.evaluate(() => turn(true)); await wait(700);
  const after = await epubCfi();
  ok(before && after && before !== after, `"${anim}" animation turns the page`);
}
await page.evaluate(() => turn(false)); await wait(600);
await set('rtl', true); const r0 = await epubCfi();
await page.click('#next'); await wait(700);
ok((await epubCfi()) !== r0, 'right-to-left: right button moves the page');
await set('rtl', false);
await set('wheel', true); const w0 = await epubCfi();
await page.mouse.move(700, 450); await page.mouse.wheel(0, 300); await wait(800);
ok((await epubCfi()) !== w0, 'mouse wheel turns the page');
for (const c of ['edges', 'keys', 'arrows']) {
  await set('controls', c);
  ok(await page.evaluate(c => document.querySelector('#reader').classList.contains('ctrl-' + c), c), `controls "${c}" applied`);
}
for (const theme of ['light', 'sepia', 'mint', 'dark', 'night', 'contrast']) {
  await set('theme', theme); await wait(300);
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('#epubView iframe').contentDocument.body).backgroundColor);
  const want = await page.evaluate(t => THEMES[t].rbg, theme);
  const hex = bg.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
  ok('#' + hex === want, `"${theme}" colors the book page (${bg})`);
}
await set('font', 'serif'); await set('lineHeight', 'loose'); await set('fontSize', 130); await wait(400);
const pf = await page.evaluate(() => { const p = document.querySelector('#epubView iframe').contentDocument.querySelector('p'); const cs = getComputedStyle(p); return { ff: cs.fontFamily, fs: parseFloat(cs.fontSize) }; });
ok(/Georgia|serif/i.test(pf.ff) && pf.fs > 16, `font, size and spacing applied (${pf.ff.split(',')[0]}, ${pf.fs}px)`);
await set('font', 'publisher'); await wait(300);
ok(!/Georgia/.test(await page.evaluate(() => getComputedStyle(document.querySelector('#epubView iframe').contentDocument.querySelector('p')).fontFamily)), 'switching back to the book font removes the serif override');
await set('theme', 'sepia'); await set('theme', 'dark'); await set('theme', 'sepia'); await wait(300);
ok((await page.evaluate(() => getComputedStyle(document.querySelector('#epubView iframe').contentDocument.body).backgroundColor)) === 'rgb(244, 236, 216)', 'switching back to an earlier color scheme works');
const pStyle = () => page.evaluate(() => { const cs = getComputedStyle(document.querySelector('#epubView iframe').contentDocument.querySelector('p')); return { ff: cs.fontFamily, ls: cs.letterSpacing, ta: cs.textAlign }; });
await set('font', 'hyper'); await set('spacing', 'wide'); await set('align', 'justify'); await wait(400);
let ps = await pStyle();
ok(/Atkinson/.test(ps.ff) && ps.ls !== 'normal' && ps.ls !== '0px' && ps.ta === 'justify', `easy-read font, wide spacing and justified text applied (${ps.ff.split(',')[0]}, ${ps.ls}, ${ps.ta})`);
await set('font', 'publisher'); await set('spacing', 'normal'); await set('align', 'publisher'); await wait(300);

console.log('Bookmarks, highlights, notes, dictionary');
await page.evaluate(() => R.rendition.display(R.epub.spine.get(0).href)); await wait(700);
await page.click('#bookmarkBtn'); await wait(200);
ok(await page.evaluate(() => Notes.data.bookmarks.length === 1 && document.querySelector('#bookmarkBtn').classList.contains('on')), 'bookmark button saves the page');
await page.evaluate(() => turn(true)); await wait(700);
ok(!(await page.evaluate(() => document.querySelector('#bookmarkBtn').classList.contains('on'))), 'bookmark button is off on the next page');
await page.click('#openNotes'); await page.click('.tabs button[data-tab="bookmarks"]');
await page.click('#panelBody [data-go-bm]'); await wait(700);
ok(await page.evaluate(() => !document.querySelector('#panel').classList.contains('open') && document.querySelector('#bookmarkBtn').classList.contains('on')), 'bookmark list jumps back to the page');
const selectWords = (start, end) => page.evaluate(([start, end]) => {
  const c = R.rendition.getContents()[0], p = c.document.querySelector('p'), r = c.document.createRange();
  r.setStart(p.firstChild, start); r.setEnd(p.firstChild, end);
  onEpubSelected(c.cfiFromRange(r), c);
}, [start, end]);
await selectWords(4, 23); await wait(200);
ok(await page.isVisible('#selPop.show'), 'selecting text shows the highlight menu');
await page.click('#selPop button[data-c="green"]'); await wait(400);
ok(await page.evaluate(() => Notes.data.highlights.length === 1 && Notes.data.highlights[0].color === 'green' && /quick brown fox/.test(Notes.data.highlights[0].text)), 'green highlight saved');
ok(await page.evaluate(() => document.querySelectorAll('#epubView .mhl, #epubView [ref="mhl"]').length > 0), 'highlight drawn on the page');
await page.evaluate(() => showPop({ hl: Notes.data.highlights[0].id }, { left: 300, top: 300, bottom: 320, width: 10 }, 'note'));
await page.fill('#noteText', 'Remember this line'); await page.click('#selPop [data-act="saveNote"]');
ok(await page.evaluate(() => Notes.data.highlights[0].note === 'Remember this line'), 'note added to the highlight');
await page.evaluate(() => updateHighlight(Notes.data.highlights[0].id, { color: 'pink' })); await wait(200);
ok(await page.evaluate(() => Notes.data.highlights[0].color === 'pink' && document.querySelectorAll('#epubView .mhl, #epubView [ref="mhl"]').length > 0), 'highlight color changed');
await set('layout', 'single'); await wait(900);
ok(await page.evaluate(() => document.querySelectorAll('#epubView .mhl, #epubView [ref="mhl"]').length > 0), 'highlights survive a layout change');
await selectWords(8, 13); await wait(200);
await page.click('#selPop [data-act="define"]');
await page.waitForFunction(() => /Moving fast/.test(document.querySelector('#dict')?.textContent || ''), null, { timeout: 5000 }).then(() => ok(true, 'dictionary shows the definition'), () => ok(false, 'dictionary shows the definition'));
await page.keyboard.press('Escape');
ok(!(await page.isVisible('#selPop.show')), 'Escape closes the popup');
await page.click('#openNotes'); await page.click('.tabs button[data-tab="highlights"]');
ok(await page.locator('#panelBody [data-go-hl]').count() === 1 && /Remember this line/.test(await page.textContent('#panelBody')), 'highlights list shows the highlight and note');
ok(await page.evaluate(() => exportNotes().includes('> ') && exportNotes().includes('Remember this line')), 'highlights export as text');
await page.click('#closePanel');

console.log('Search inside the book');
await page.keyboard.press('Control+f'); await wait(200);
ok(await page.isVisible('#panel.open #searchInput'), 'Ctrl+F opens search');
await page.fill('#searchInput', 'Chapter 4'); await page.press('#searchInput', 'Enter');
await page.waitForFunction(() => !R.searching && R.searchResults?.length, null, { timeout: 15000 });
ok(await page.evaluate(() => R.searchResults.length >= 1 && R.searchResults[0].chapter === 'Chapter 4'), `search finds the text (${await page.evaluate(() => R.searchResults.length)} result)`);
await page.click('#searchList [data-res="0"]'); await wait(900);
ok(await page.evaluate(() => R.rendition.currentLocation().start.href.includes('ch4') && !!R.searchMark), 'clicking a result opens that page');

console.log('Read aloud');
await page.evaluate(() => { window.__spoken = []; TTS.supported = () => true; TTS.speak = t => { __spoken.push(t); return new Promise(r => setTimeout(r, 15)); }; });
await page.evaluate(() => { document.querySelector('#ttsBtn').disabled = false; });
await page.click('#ttsBtn');
await page.waitForFunction(() => __spoken.length >= 6, null, { timeout: 10000 }).catch(() => {});
ok(await page.evaluate(() => __spoken.length >= 6 && document.querySelector('#tts').classList.contains('show')), `reads the book aloud (${await page.evaluate(() => __spoken.length)} pieces)`);
ok(await page.evaluate(() => /^4\.\d/.test(__spoken[0]) || /Chapter 4/.test(__spoken[0])), 'starts reading from the current page');
ok(await page.evaluate(() => !!R.ttsMark), 'highlights the paragraph being read');
await page.click('#ttsPlay'); await wait(150);
const paused = await page.evaluate(() => [TTS.paused, __spoken.length]);
await wait(200);
ok(paused[0] && (await page.evaluate(() => __spoken.length)) === paused[1], 'pause stops reading');
await page.click('#ttsPlay'); await wait(300);
ok(await page.evaluate(n => __spoken.length > n, paused[1]), 'resume continues reading');
await page.click('#ttsStop'); await wait(100);
ok(await page.evaluate(() => !TTS.active && !document.querySelector('#tts').classList.contains('show')), 'stop closes the player');
ok(await page.evaluate(() => chunkText('One. Two two. ' + 'word '.repeat(120)).every(c => c.length <= 221)), 'long text is split into short pieces');

console.log('Reading time');
await page.evaluate(() => { activity(); trackT = Date.now() - 8000; trackTick(); });
ok(await page.evaluate(() => (Stats.book('Test/smoke.epub').ms || 0) >= 8000), 'reading time is counted');
await page.click('#finishBtn');
ok(await page.evaluate(() => !!Stats.book('Test/smoke.epub').finished), '"Mark finished" marks the book');
await set('layout', 'auto');
await page.click('#closeReader'); await wait(300);
await page.selectOption('#status', 'done');
ok(await page.locator('#grid .book').count() === 1, '"Finished" filter shows the finished book');
await page.selectOption('#status', 'all');
ok(/Finished/.test(await page.textContent('#grid')), 'library card shows Finished');
await page.click('#openStats'); await wait(200);
ok(await page.locator('#statsBody .tile').count() === 5 && await page.locator('#statsBody .chart .col').count() === 14, 'stats show totals and a 14-day chart');
await page.screenshot({ path: 'smoke-stats.png' });
await page.click('#closeStats');

// ---------- PDF ----------
console.log('PDF');
await page.evaluate(() => { localStorage.removeItem('merible:pos:Test/smoke.pdf'); return openBook(state.books.find(b => b.type === 'pdf')); });
await page.waitForFunction(() => R.pdf && document.querySelector('#pdfView canvas'), null, { timeout: 20000 });
await set('anim', 'slide');
await set('layout', 'single'); await wait(600);
ok(await page.locator('#pdfView canvas').count() === 1, 'single page shows 1 page');
await page.evaluate(() => turn(true)); await wait(700);
ok(await page.evaluate(() => R.page) === 2, 'next goes to page 2');
await set('layout', 'double'); await wait(700);
ok(await page.locator('#pdfView canvas').count() === 2, 'two pages shows a spread (pages 2–3)');
await page.evaluate(() => turn(true)); await wait(800);
ok(await page.evaluate(() => R.page) === 4, 'next spread starts at page 4');
await page.evaluate(() => turn(false)); await wait(800);
await page.evaluate(() => turn(false)); await wait(800);
ok(await page.evaluate(() => R.page === 1 && document.querySelectorAll('#pdfView canvas').length === 1), 'cover shows alone at page 1');
await set('layout', 'scroll'); await wait(1200);
ok(await page.locator('#pdfView .pslot').count() === 12, 'scroll mode lays out all 12 pages');
await page.evaluate(() => pdfGo(9)); await wait(1500);
ok(await page.evaluate(() => R.page) === 9, 'scroll mode jumps to page 9');
await set('theme', 'dark'); await wait(200);
ok(await page.evaluate(() => getComputedStyle(document.querySelector('#pdfView canvas')).filter.includes('invert')), 'dark theme inverts PDF pages');
await set('theme', 'light'); await set('layout', 'single'); await wait(800);
await page.waitForFunction(() => document.querySelector('#pdfView .textLayer span'), null, { timeout: 10000 }).catch(() => {});
ok(await page.evaluate(() => /Page \d+/.test(document.querySelector('#pdfView .textLayer')?.textContent || '')), 'PDF text layer lets you select text');
await page.evaluate(() => {
  const span = [...document.querySelectorAll('#pdfView .textLayer span')].find(s => /Page/.test(s.textContent));
  const r = document.createRange(); r.selectNodeContents(span);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); pdfSelectionCheck();
});
ok(await page.isVisible('#selPop.show'), 'selecting PDF text shows the highlight menu');
await page.click('#selPop button[data-c="blue"]'); await wait(200);
ok(await page.evaluate(() => Notes.data.highlights.length === 1 && Notes.data.highlights[0].page === R.page && document.querySelectorAll('#pdfView .hlLayer i.hl-blue').length > 0), 'PDF highlight saved and drawn');
await page.click('#bookmarkBtn');
ok(await page.evaluate(() => Notes.data.bookmarks[0]?.page === R.page), 'PDF page bookmarked');
await page.click('#openSearch'); await page.fill('#searchInput', 'Page 11'); await page.press('#searchInput', 'Enter');
await page.waitForFunction(() => !R.searching && R.searchResults, null, { timeout: 15000 });
ok(await page.evaluate(() => R.searchResults.length === 1 && R.searchResults[0].page === 11), 'PDF search finds page 11');
await page.click('#searchList [data-res="0"]'); await wait(900);
ok(await page.evaluate(() => R.page === 11), 'clicking the result opens page 11');
await page.waitForFunction(() => document.querySelector('#pdfView .textLayer .hit'), null, { timeout: 5000 }).then(() => ok(true, 'match is marked on the page'), () => ok(false, 'match is marked on the page'));
await page.evaluate(() => { window.__spoken = []; TTS.supported = () => true; TTS.speak = t => { __spoken.push(t); return new Promise(r => setTimeout(r, 15)); }; ttsStart(); });
await page.waitForFunction(() => __spoken.length >= 2, null, { timeout: 8000 }).catch(() => {});
ok(await page.evaluate(() => __spoken[0] === 'Page 11' && R.page === 12), 'reads PDF pages aloud and turns the page');
await page.evaluate(() => ttsStop());
await page.click('#closeReader');

// ---------- TXT ----------
console.log('TXT');
await page.evaluate(() => openBook(state.books.find(b => b.type === 'txt')));
await page.waitForFunction(() => R.rendition && R.rendition.currentLocation()?.start, null, { timeout: 20000 });
await wait(600);
ok(await page.evaluate(() => R.toc.length === 5 && R.toc[0].label === 'Chapter 1'), `chapters found in the text file (${await page.evaluate(() => R.toc.map(t => t.label).join(', '))})`);
ok(await page.evaluate(() => /bright cold day in the sample text, and the clocks/.test(document.querySelector('#epubView iframe').contentDocument.body.textContent)), 'wrapped lines joined into paragraphs');
await page.evaluate(() => turn(true)); await wait(700);
ok(await page.evaluate(() => (store.get('pos:Test/smoke.txt', null)?.cfi || '').length > 0), 'reading position saved');
await page.click('#closeReader');

// ---------- CBZ ----------
console.log('CBZ');
await set('theme', 'dark');
await page.evaluate(() => openBook(state.books.find(b => b.type === 'cbz')));
await page.waitForFunction(() => R.pdf && document.querySelector('#pdfView canvas'), null, { timeout: 20000 });
await set('layout', 'single'); await wait(600);
ok(await page.evaluate(() => R.pdf.numPages === 6 && document.querySelector('#pdfView').classList.contains('comic')), 'comic opens with 6 pages');
ok(await page.evaluate(() => getComputedStyle(document.querySelector('#pdfView canvas')).filter === 'none'), 'dark theme does not invert comic art');
await page.evaluate(() => turn(true)); await wait(700);
ok(await page.evaluate(() => R.page === 2), 'next goes to page 2');
await set('layout', 'double'); await wait(700);
ok(await page.locator('#pdfView canvas').count() === 2, 'two-page spreads work for comics');
ok(await page.evaluate(() => { const c = document.querySelector('#pdfView canvas'); const px = c.getContext('2d').getImageData(10, 10, 1, 1).data; return px[3] === 255 && (px[0] + px[1] + px[2]) > 0; }), 'comic page is drawn');
ok(await page.evaluate(() => document.querySelector('#openSearch').disabled), 'search is off for comics');
await set('theme', 'light');
await page.click('#closeReader');

console.log('Errors');
ok(errors.length === 0, errors.length ? `JavaScript errors:\n    ${errors.join('\n    ')}` : 'no JavaScript errors');

await page.screenshot({ path: 'smoke-library.png' });
await browser.close(); server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
