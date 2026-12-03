// Smoke test for Merible Reader: opens a generated EPUB and PDF in headless Chromium,
// then exercises every layout, color scheme, page-turn control and animation setting.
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
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) errors.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.JSZip && window.ePub && window.pdfjsLib);

const epub = (await makeEpub()).toString('base64');
const pdf = makePdf(12).toString('base64');
await page.evaluate(async ({ epub, pdf }) => {
  const mk = (b64, name, type) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new File([u], name, { type }); };
  const files = [mk(epub, 'smoke.epub', 'application/epub+zip'), mk(pdf, 'smoke.pdf', 'application/pdf')];
  await loadBooks(files.map(f => ({ name: f.name, path: 'Test/' + f.name, getFile: async () => f })));
}, { epub, pdf });
await page.waitForFunction(() => state.books.every(b => b.metaDone), null, { timeout: 30000 });

console.log('Library');
ok(await page.evaluate(() => state.books.length === 2), 'both sample books added');
ok(await page.evaluate(() => state.books.find(b => b.type === 'epub').title === 'Smoke Test Book'), 'EPUB title read from metadata');
ok(await page.evaluate(() => !!state.books.find(b => b.type === 'pdf').cover), 'PDF cover rendered from page 1');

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
await page.click('#closeReader'); await wait(300);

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
await page.click('#closeReader');

console.log('Errors');
ok(errors.length === 0, errors.length ? `JavaScript errors:\n    ${errors.join('\n    ')}` : 'no JavaScript errors');

await page.screenshot({ path: 'smoke-library.png' });
await browser.close(); server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
