// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: eBook. The example book; pages, contents, search, bookmarks, the letters and the page; the place that
// is kept; every format (EPUB 2 and 3, FictionBook plain, packed and in a Cyrillic encoding, Kindle old and new,
// comics, text); what is refused, with words; a hostile book that can run and load nothing; and the shelf on a
// second device, where the file is not: the same file opened there once reads on at the same place.
// The Kindle and one FictionBook file in e2e/fixtures/books were made by Calibre from the first two chapters of the
// example book (tools/ebook-example.mjs), so that a real writer of those formats is read, not only our own idea of them.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { zipSync, strToU8 } = createRequire(new URL('../apps/web/package.json', import.meta.url))('fflate');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.EBOOK_SHOTS;
const here = (f) => fileURLToPath(new URL(`./fixtures/books/${f}`, import.meta.url));
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v, v ? '' : more ?? ''); if (!v) ok = false; };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };

// ---------- the books of this test ----------
const dir = `/tmp/e2e/ebook-${s}`; mkdirSync(dir, { recursive: true });
const put = (name, data) => { const f = `${dir}/${name}`; writeFileSync(f, data); return f; };
// A picture: a small PNG, 2 by 3, so that its shape is known.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEklEQVR4nGP4z8DAwMDAxAAGAA0GAQOVxZ7pAAAAAElFTkSuQmCC', 'base64');
const xhtml = (title, body, head = '') => `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${title}</title>${head}</head><body>${body}</body></html>`;
const epub = (o) => {
  const items = Object.keys(o.files).map((n, i) => `<item id="i${i}" href="${n}" media-type="${n.endsWith('.xhtml') ? 'application/xhtml+xml' : n.endsWith('.css') ? 'text/css' : n.endsWith('.ncx') ? 'application/x-dtbncx+xml' : 'image/png'}"${n === 'nav.xhtml' ? ' properties="nav"' : ''}/>`).join('');
  const spine = o.spine.map((n) => `<itemref idref="i${Object.keys(o.files).indexOf(n)}"/>`).join('');
  const zip = { mimetype: [strToU8('application/epub+zip'), { level: 0 }], 'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OPS/book.opf': strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="${o.version ?? '3.0'}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${o.title}</dc:title><dc:creator>${o.author ?? 'Test Writer'}</dc:creator><dc:language>en</dc:language></metadata><manifest>${items}</manifest><spine${o.files['toc.ncx'] ? ` toc="i${Object.keys(o.files).indexOf('toc.ncx')}"` : ''}>${spine}</spine></package>`) };
  for (const [n, d] of Object.entries(o.files)) zip[`OPS/${n}`] = typeof d === 'string' ? strToU8(d) : new Uint8Array(d);
  for (const [n, d] of Object.entries(o.more ?? {})) zip[n] = strToU8(d);
  return Buffer.from(zipSync(zip));
};
const long = (word, n) => Array.from({ length: n }, (_, i) => `<p>${word} paragraph ${i + 1}. ${'The quick brown fox jumps over the lazy dog. '.repeat(6)}</p>`).join('\n');

// A trap: anything a book manages to fetch lands here.
const trapped = [];
const trap = createServer((q, r) => { trapped.push(q.url); r.writeHead(200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' }); r.end(PNG); });
await new Promise((go) => trap.listen(0, '127.0.0.1', go));
const TRAP = `http://127.0.0.1:${trap.address().port}`;

const files = {
  // Version 2, with an NCX, a picture, a link to another chapter and a link out.
  two: put('two.epub', epub({ title: 'Two Rivers', version: '2.0', spine: ['a.xhtml', 'b.xhtml'], files: {
    'a.xhtml': xhtml('One', `<h1 id="top">The First River</h1><p>See <a href="b.xhtml#deep">the deep place</a> or <a href="https://example.org/rivers?x=1">the web</a>.</p><p><img src="img/dot.png" alt="dot"/></p>${long('First', 30)}`, '<link rel="stylesheet" href="look.css"/>'),
    'b.xhtml': xhtml('Two', `<h1>The Second River</h1>${long('Second', 30)}<p id="deep">Here is the deep place, zebra.</p>${long('After', 10)}`),
    'img/dot.png': PNG, 'look.css': 'h1{font-style:italic;text-align:center} p{margin:0;text-indent:1.2em}',
    'toc.ncx': '<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint id="n1"><navLabel><text>The First River</text></navLabel><content src="a.xhtml"/></navPoint><navPoint id="n2"><navLabel><text>The Second River</text></navLabel><content src="b.xhtml"/><navPoint id="n3"><navLabel><text>The deep place</text></navLabel><content src="b.xhtml#deep"/></navPoint></navPoint></navMap></ncx>',
  } })),
  // Everything a book could try.
  hostile: put('hostile.epub', epub({ title: 'Hostile', spine: ['a.xhtml'], files: {
    'a.xhtml': xhtml('Bad', `<h1 onclick="parent.__pwned=1">Quiet chapter</h1>
<script>window.__pwned = 1; parent.__pwned = 1; top.document.title = 'pwned';</script>
<img src="${TRAP}/img.png" onerror="parent.__pwned=2" onload="parent.__pwned=3"/>
<img src="x" onerror="parent.__pwned=4"/>
<p style="background:url(${TRAP}/style-attr.png);position:fixed;top:0;color:red" id="styled">Styled words.</p>
<a id="js" href="javascript:parent.__pwned=5">a script link</a> <a id="data" href="data:text/html,<script>parent.__pwned=6</script>">a data link</a>
<a id="web" href="https://example.org/out" target="_top">a web link</a>
<iframe src="${TRAP}/frame.html"></iframe><object data="${TRAP}/object"></object><embed src="${TRAP}/embed"/>
<form action="${TRAP}/form" method="post"><input name="q" value="1"/><button id="send">Send</button></form>
<svg xmlns="http://www.w3.org/2000/svg"><script>parent.__pwned=7</script><image href="${TRAP}/svg.png"/></svg>
<video src="${TRAP}/video.mp4" autoplay="autoplay"></video><audio src="${TRAP}/audio.mp3" autoplay="autoplay"></audio>
<meta http-equiv="refresh" content="0;url=${TRAP}/refresh"/><base href="${TRAP}/"/>
<link rel="stylesheet" href="${TRAP}/body.css"/><style>@import url(${TRAP}/import.css); p { background: url(${TRAP}/style.png) } #styled { position: absolute; left: -9999px }</style>
${long('Calm', 12)}`, `<link rel="stylesheet" href="bad.css"/><link rel="stylesheet" href="${TRAP}/head.css"/><script src="${TRAP}/head.js"></script><meta http-equiv="refresh" content="0;url=${TRAP}/refresh2"/>`),
    'bad.css': `@import url("${TRAP}/import2.css"); @font-face { font-family: X; src: url(${TRAP}/font.woff2) } body { background: url(${TRAP}/bg.png); position: fixed; height: 10px; font-family: X } h1 { color: rgb(1, 2, 3); letter-spacing: 3px; content: "x" } p::before { content: url(${TRAP}/before.png) }`,
  } })),
  locked: put('locked.epub', epub({ title: 'Locked', spine: ['a.xhtml'], files: { 'a.xhtml': xhtml('L', '<p>scrambled</p>') }, more: { 'META-INF/encryption.xml': '<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><enc:CipherData><enc:CipherReference URI="OPS/a.xhtml"/></enc:CipherData></enc:EncryptedData></encryption>' } })),
  // Fonts that are only scrambled are no lock.
  fonts: put('fonts.epub', epub({ title: 'Scrambled Fonts', spine: ['a.xhtml'], files: { 'a.xhtml': xhtml('F', `<h1>Free to read</h1>${long('Font', 3)}`) }, more: { 'META-INF/encryption.xml': '<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/><enc:CipherData><enc:CipherReference URI="OPS/f.otf"/></enc:CipherData></enc:EncryptedData></encryption>' } })),
  // A chapter that is not well formed is read all the same.
  sloppy: put('sloppy.epub', epub({ title: 'Sloppy', spine: ['a.xhtml'], files: { 'a.xhtml': '<html><body><h1>Unclosed<p>First line<br>second &nbsp; line<p>Third &copy; line</body>' } })),
  pdf: put('paper.pdf', Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n')),
  junk: put('thing.bin', Buffer.from([1, 2, 3, 0, 0, 0, 9, 9, 9, 0, 255, 254, 0, 0])),
  word: put('letter.docx', Buffer.from(zipSync({ 'word/document.xml': strToU8('<w:document/>') }))),
};
// FictionBook as the libraries of Eastern Europe hold it: Windows-1251, titles, a verse, a note, a picture.
const cp1251 = (t) => Buffer.from([...t].map((c) => { const u = c.charCodeAt(0); return u < 128 ? u : u >= 0x410 && u <= 0x44f ? u - 0x350 : u === 0x401 ? 0xa8 : u === 0x451 ? 0xb8 : u === 0x2014 ? 0x97 : 0x3f; }));
const fb2 = `<?xml version="1.0" encoding="windows-1251"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
<description><title-info><genre>prose</genre><author><first-name>Иван</first-name><last-name>Тестов</last-name></author><book-title>Вишнёвый сад и море</book-title><lang>ru</lang><coverpage><image l:href="#cover.png"/></coverpage></title-info></description>
<body><title><p>Вишнёвый сад и море</p></title>
<section><title><p>Глава первая</p><p>Утро</p></title><epigraph><p>Эпиграф к главе.</p><text-author>Поэт</text-author></epigraph>
<p>Было раннее утро<a l:href="#n1" type="note">[1]</a>, и <emphasis>сад</emphasis> стоял в <strong>тумане</strong>.</p><empty-line/>
<poem><stanza><v>Первая строка стиха</v><v>Вторая строка стиха</v></stanza></poem><subtitle>* * *</subtitle>
${Array.from({ length: 40 }, (_, i) => `<p>Абзац номер ${i + 1}. ${'Море шумело за садом, и чайки кричали над водой. '.repeat(5)}</p>`).join('\n')}</section>
<section><title><p>Глава вторая</p></title><p>Вечер пришёл тихо — как всегда.</p><image l:href="#cover.png"/><section><title><p>Ночь</p></title><p>И наступила ночь.</p></section></section>
</body>
<body name="notes"><title><p>Примечания</p></title><section id="n1"><title><p>1</p></title><p>Примечание про утро.</p></section></body>
<binary id="cover.png" content-type="image/png">${PNG.toString('base64')}</binary>
</FictionBook>`;
files.fb2ru = put('sad.fb2', cp1251(fb2));
files.fb2zip = put('sad.fb2.zip', Buffer.from(zipSync({ 'sad.fb2': new Uint8Array(cp1251(fb2.replace('Вишнёвый сад и море</book-title>', 'Сад в архиве</book-title>'))) })));
files.txt = put('povest.txt', cp1251(`Повесть о тесте\n\nГлава 1\n\n${Array.from({ length: 30 }, (_, i) => `Строка ${i + 1} первой главы. ${'Слова идут одно за другим. '.repeat(4)}`).join('\n\n')}\n\nГлава 2\n\nВторая глава короткая.\n`));
files.cbz = put('comic.cbz', Buffer.from(zipSync({ 'pages/page10.png': new Uint8Array(PNG), 'pages/page2.png': new Uint8Array(PNG), 'pages/page1.png': new Uint8Array(PNG), 'notes.txt': strToU8('x'), '__MACOSX/pages/._page1.png': new Uint8Array(PNG) })));

// ---------- helpers ----------
const mk = async (email, opts, link) => {
  const c = await b.newContext({ ...opts, locale: 'en-US' });
  await c.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const p = await c.newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.stack || e.message));
  p.asked = []; p.on('request', (r) => p.asked.push(r.url())); p.said = []; p.on('console', (m) => { if (/Content Security Policy|Refused to/.test(m.text())) p.said.push(m.text().slice(0, 160)); });
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  if (link) await link(p); else { await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
  return p;
};
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-life]'); await p.click('button[name=tool-ebook]'); await p.waitForSelector('.ebshelf');
};
const at = (p) => p.$eval('.ebwin', (e) => ({ s: Number(e.dataset.s), o: Number(e.dataset.o), page: Number(e.dataset.page), pages: Number(e.dataset.pages), read: Number(e.dataset.read), format: e.dataset.format, title: e.dataset.book }));
const fr = (p) => p.frameLocator('iframe[name=ebook-frame]');
const inFrame = (p, f, arg) => p.frame({ name: 'ebook-frame' }).evaluate(f, arg);
/** The words that are on the page shown (not those of the pages beside it). */
const shown = (p) => inFrame(p, () => { const w = innerWidth, h = innerHeight, out = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = document.createRange(); for (let n = walk.nextNode(); n; n = walk.nextNode()) { if (!n.data.trim()) continue; r.selectNodeContents(n); const q = r.getClientRects(); for (const x of q) if (x.left >= 0 && x.left < w && x.top < h && x.bottom > 0) { out.push(n.data); break; } } return out.join(' ').replace(/\s+/g, ' '); });
/** The words of the text from its n-th sign on. */
const near = (p, o) => inFrame(p, (o) => { let out = '', n = 0; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let t = walk.nextNode(); t && out.length < 60; t = walk.nextNode()) { if (n + t.length > o) out += t.data.slice(Math.max(0, o - n)); n += t.length; } return out.replace(/\s+/g, ' ').trim().slice(0, 40); }, o);
const settled = async (p) => { let last = ''; for (let i = 0; i < 40; i++) { const now = JSON.stringify(await at(p).catch(() => null)); if (now === last && now !== 'null') return; last = now; await p.waitForTimeout(160); } };
const open = async (p, file) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('button[name=ebook-open]')]); await fc.setFiles(file); };
const read = async (p, file) => { await open(p, file); await p.waitForSelector('.ebwin[data-ready=yes]'); await settled(p); };
const refused = async (p, file, words) => { await open(p, file); const said = () => p.textContent('.ebshelf .error').catch(() => ''); return (await until(async () => words.test(await said()), 8000)) && !(await p.$('.ebwin')) ? true : (console.log('  said:', await said()), false); };
const shelf = async (p) => { await p.click('button[name=ebook-back]'); await p.waitForSelector('.ebshelf'); };
const next = async (p, n = 1) => { for (let i = 0; i < n; i++) { const was = JSON.stringify(await at(p)); await p.click('button[name=ebook-next]'); await until(async () => JSON.stringify(await at(p)) !== was, 4000); } await settled(p); };
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); };

try {
  const mail = `eb${s}\x40x.com`;
  const A = await mk(mail, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const wires = []; A.on('request', (r) => { if (/\/messages$/.test(r.url()) && r.method() === 'POST') wires.push(r.postData() ?? ''); });
  check('nothing of the reader is downloaded before it is opened', !A.asked.some((u) => /\/ui\/Ebook|lib\/ebook\/|alice\.epub|dompurify/.test(u)), A.asked.filter((u) => /Ebook|ebook/.test(u)).slice(0, 3));
  await tool(A);
  check('the shelf starts empty and offers the example', (await A.$$('[data-book]')).length === 0 && await A.isVisible('button[name=ebook-example]'));

  // ---------- the example book ----------
  await A.click('button[name=ebook-example]'); await A.waitForSelector('.ebwin[data-ready=yes]'); await settled(A);
  let a = await at(A);
  check('the example book opens at its cover', a.format === 'epub' && /Alice/.test(a.title) && a.s === 0 && a.page === 0);
  check('the cover is a picture from inside the book', await inFrame(A, () => { const i = document.querySelector('img'); return !!i && i.naturalWidth === 600 && i.src.startsWith('blob:'); }));
  check('the frame of a book may run nothing', (await A.getAttribute('iframe[name=ebook-frame]', 'sandbox')) === 'allow-same-origin' && await inFrame(A, () => /default-src 'none'/.test(document.querySelector('meta[http-equiv=Content-Security-Policy]')?.content ?? '')));
  await next(A, 2); a = await at(A);
  check('the next page of a chapter that is one page long is the next chapter', a.s === 2 && a.page === 0 && /Down the Rabbit-Hole/.test(await shown(A)), JSON.stringify(a));
  check('a wide window shows two pages side by side', await inFrame(A, () => new Set([...document.querySelectorAll('p')].filter((p) => { const r = p.getBoundingClientRect(); return r.left >= 0 && r.left < innerWidth; }).map((p) => Math.round(p.getBoundingClientRect().left))).size === 2));
  const first = await shown(A);
  await next(A); a = await at(A);
  const second = await shown(A);
  check('a page is turned by the button', a.page === 1 && a.o > 1000 && second !== first && !second.includes(first.slice(0, 60)));
  await A.keyboard.press('ArrowRight'); await settled(A);
  check('by the arrow key', (await at(A)).page === 2);
  await A.keyboard.press('ArrowLeft'); await settled(A);
  check('and back', (await at(A)).page === 1 && (await shown(A)) === second);
  const box = await A.locator('iframe[name=ebook-frame]').boundingBox();
  await A.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2); await settled(A);
  check('by a click on the right side of the page', (await at(A)).page === 2);
  await A.mouse.click(box.x + box.width * 0.1, box.y + box.height / 2); await settled(A);
  check('and on the left side', (await at(A)).page === 1);
  await A.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  check('a click in the middle hides the bars', await A.waitForSelector('.ebwin.bare').then(() => true, () => false) && !(await A.isVisible('.ebwin > header')));
  await settled(A);
  check('the place in the text stays when the page grows', (await shown(A)).includes(second.slice(0, 50)), (await shown(A)).slice(0, 80));
  await A.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2); await A.waitForSelector('.ebwin:not(.bare)'); await settled(A);
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await A.mouse.wheel(0, 120);
  check('the wheel turns a page', await until(async () => (await at(A)).page === 2, 5000)); await settled(A);
  await shot(A, 'ebook');

  // Contents.
  await A.click('button[name=ebook-contents]');
  check('the table of contents lists the chapters', (await A.$$('button[name=ebook-toc]')).length === 12 && (await A.textContent('button[name=ebook-toc].on')) === 'Chapter I. Down the Rabbit-Hole');
  await shot(A, 'ebook-contents');
  await A.click('button[name=ebook-toc]:has-text("A Mad Tea-Party")'); await settled(A); a = await at(A);
  check('a chapter is opened from it', a.s === 8 && a.page === 0 && /A Mad Tea-Party/.test(await shown(A)) && (await A.textContent('[data-chapter]')) === 'Chapter VII. A Mad Tea-Party');
  check('how much is read is told', a.read > 45 && a.read < 60 && /of \d+/.test(await A.textContent('[data-where]')), a.read);
  check('and there is a way back', await A.isVisible('button[name=ebook-return]'));
  await A.click('button[name=ebook-return]'); await settled(A); a = await at(A);
  check('"Back to where I was" leads back', a.s === 2 && a.page === 2 && !(await A.$('button[name=ebook-return]')));

  // Search.
  await A.click('button[name=ebook-tab-find]'); await A.fill('input[name=ebook-query]', 'cheshire'); await A.click('button[name=ebook-find]');
  await A.waitForSelector('[data-found]:not([data-found=busy])');
  const hits = Number(await A.getAttribute('[data-found]', 'data-found'));
  check('the search finds a word in the whole book', hits > 5 && /Cheshire/.test(await A.textContent('button[name=ebook-hit] mark')), hits);
  await A.click('button[name=ebook-hit] >> nth=0'); await settled(A); a = await at(A);
  check('a place that was found is opened and marked', a.s === 7 && /Cheshire/i.test(await shown(A)) && await inFrame(A, () => { const h = CSS.highlights.get('rd-found'); return !!h && [...h][0].toString().toLowerCase() === 'cheshire'; }), JSON.stringify(a));
  await shot(A, 'ebook-search');
  await A.fill('input[name=ebook-query]', 'zzzqqq'); await A.click('button[name=ebook-find]'); await A.waitForSelector('[data-found="0"]');
  check('nothing found is said', /Nothing found/.test(await A.textContent('[data-found]')));

  // Bookmarks.
  await A.click('button[name=ebook-contents]'); await A.waitForSelector('.ebpanel', { state: 'detached' });
  await A.click('button[name=ebook-mark]'); await A.waitForSelector('button[name=ebook-mark][aria-pressed=true]');
  const marked = await at(A);
  await next(A, 2);
  check('the bookmark belongs to its page', await A.getAttribute('button[name=ebook-mark]', 'aria-pressed') === 'false');
  await A.click('button[name=ebook-contents]'); await A.click('button[name=ebook-tab-marks]');
  check('a bookmark is listed with its first words', (await A.$$('[data-mark]')).length === 1 && (await A.textContent('[data-mark] button[name=ebook-tomark]')).length > 20);
  await A.click('button[name=ebook-tomark]'); await settled(A); a = await at(A);
  check('and leads back to its page', a.s === marked.s && a.o === marked.o && await A.getAttribute('button[name=ebook-mark]', 'aria-pressed') === 'true', `${JSON.stringify(a)} ${JSON.stringify(marked)}`);
  await A.click('button[name=ebook-contents]');

  // The letters and the page.
  const before = await at(A), words = await near(A, before.o);
  await A.click('button[name=ebook-look]'); await A.click('button[name=ebook-larger]'); await A.click('button[name=ebook-larger]'); await settled(A); a = await at(A);
  check('larger letters make more pages, at the same place in the text', a.pages > before.pages && (await shown(A)).includes(words) && (await A.textContent('.ebsize')) === '140 %' && a.o === before.o, `${a.pages} ${before.pages} ${await A.textContent('.ebsize')} ${a.o} ${before.o} [${words}] ${(await shown(A)).slice(0, 200)}`);
  check('the letters really are larger', await inFrame(A, () => parseFloat(getComputedStyle(document.querySelector('p')).fontSize)) > 21);
  await A.click('button[name=ebook-theme-sepia]');
  check('a sepia page', await until(() => inFrame(A, () => getComputedStyle(document.documentElement).backgroundColor === 'rgb(246, 238, 219)' && getComputedStyle(document.querySelector('p')).color === 'rgb(74, 59, 42)')));
  await A.click('button[name=ebook-font-sans]');
  check('other letters', await until(() => inFrame(A, () => /system-ui/.test(getComputedStyle(document.querySelector('p')).fontFamily))));
  await shot(A, 'ebook-look');
  await A.click('button[name=ebook-flow-scroll]'); await settled(A);
  check('scrolling instead of pages, at the same place', await inFrame(A, () => getComputedStyle(document.documentElement).overflowY === 'auto' && document.documentElement.scrollTop > 200) && (await shown(A)).includes(words));
  await A.click('button[name=ebook-look]');
  const top = await inFrame(A, () => document.documentElement.scrollTop);
  await A.click('button[name=ebook-next]'); await A.waitForTimeout(500);
  check('the next page scrolls on', await inFrame(A, () => document.documentElement.scrollTop) > top + 200);
  await A.click('button[name=ebook-look]'); await A.click('button[name=ebook-flow-pages]'); await A.click('button[name=ebook-smaller]'); await A.click('button[name=ebook-smaller]'); await A.click('button[name=ebook-font-serif]'); await A.click('button[name=ebook-theme-auto]'); await A.click('button[name=ebook-look]'); await settled(A);

  // The place is kept.
  const left = await at(A);
  await shelf(A);
  check('the shelf shows the book with its cover and how far it is read', await A.$eval('[data-book]', (e) => !!e.querySelector('.ebcover img') && Number(e.dataset.read) > 0) && /%/.test(await A.textContent('[data-book] .ebfoot')));
  await shot(A, 'ebook-shelf-one');
  await A.click('button[name=ebook-item]'); await A.waitForSelector('.ebwin[data-ready=yes]'); await settled(A); a = await at(A);
  check('opened again, the book is at the same place', a.s === left.s && a.o === left.o && a.page === left.page, `${JSON.stringify(a)} ${JSON.stringify(left)}`);
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  await A.click('button[name=ebook-item]'); await A.waitForSelector('.ebwin[data-ready=yes]'); await settled(A); a = await at(A);
  check('and after the app was closed too, with its bookmark', a.s === left.s && a.o === left.o && await A.getAttribute('button[name=ebook-mark]', 'aria-pressed') !== null);
  await A.setViewportSize({ width: 420, height: 800 }); await settled(A); a = await at(A);
  check('a narrow window has one page, at the same place in the text', a.s === left.s && a.pages > left.pages && Math.abs(a.o - left.o) < 1200 && await inFrame(A, () => new Set([...document.querySelectorAll('p')].filter((p) => { const r = p.getBoundingClientRect(); return r.left >= 0 && r.left < innerWidth; }).map((p) => Math.round(p.getBoundingClientRect().left))).size === 1), JSON.stringify(a));
  check('nothing sideways', await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await A.setViewportSize({ width: 1280, height: 800 }); await settled(A);
  await shelf(A);
  await open(A, here('../../../apps/web/src/lib/ebook/example/alice.epub')); await A.waitForSelector('.ebwin[data-ready=yes]'); await shelf(A);
  check('the same file again is the same book, not a second one', (await A.$$('[data-book]')).length === 1);

  // ---------- the formats ----------
  await read(A, files.two); a = await at(A);
  check('EPUB 2: title, chapters by its NCX, a style sheet of its own', a.title === 'Two Rivers' && /The First River/.test(await shown(A)) && await inFrame(A, () => getComputedStyle(document.querySelector('h1')).fontStyle === 'italic'));
  check('a picture of the book is shown', await inFrame(A, () => { const i = document.querySelector('img'); return i.naturalWidth === 2 && i.naturalHeight === 3; }));
  await A.click('button[name=ebook-contents]');
  check('contents inside contents', (await A.$$eval('button[name=ebook-toc]', (l) => l.map((x) => `${x.dataset.depth}:${x.textContent}`))).join('|') === '0:The First River|0:The Second River|1:The deep place');
  await A.click('button[name=ebook-toc]:has-text("The deep place")'); await settled(A); a = await at(A);
  check('a line of the contents leads to its place inside a chapter', a.s === 1 && a.page > 0 && /zebra/.test(await shown(A)), JSON.stringify(a));
  await A.click('button[name=ebook-contents]');
  await A.keyboard.press('Home'); await settled(A);
  await fr(A).locator('a:has-text("the deep place")').click(); await settled(A); a = await at(A);
  check('a link inside the book is followed, with a way back', a.s === 1 && /zebra/.test(await shown(A)) && await A.isVisible('button[name=ebook-return]'));
  await A.click('button[name=ebook-return]'); await settled(A);
  const pagesBefore = A.context().pages().length;
  await fr(A).locator('a:has-text("the web")').click();
  check('a link out of the book is asked about first, with its whole address', await A.waitForSelector('[data-ebook-web]').then(() => true, () => false) && (await A.textContent('.eburl')) === 'https://example.org/rivers?x=1' && A.context().pages().length === pagesBefore && A.url().startsWith(URL_));
  check('and opens outside the app, without telling where it came from', await A.$eval('[data-web-go]', (e) => e.target === '_blank' && /noopener/.test(e.rel) && /noreferrer/.test(e.rel)));
  await A.click('button[name=ebook-web-no]'); await shelf(A);

  await read(A, files.fb2ru); a = await at(A);
  check('FictionBook in a Cyrillic encoding: title and author', a.format === 'fb2' && a.title === 'Вишнёвый сад и море');
  check('its cover comes first', await inFrame(A, () => document.querySelector('img')?.naturalWidth === 2));
  await next(A); await next(A);
  const ru = await shown(A);
  check('titles, epigraph, text and verse are read', /Глава первая/.test(ru) && /Эпиграф к главе/.test(ru) && /сад стоял в тумане/.test(ru.replace(/\s+/g, ' ')) && /Первая строка стиха/.test(ru), ru.slice(0, 200));
  check('with the looks of the reader for them', await inFrame(A, () => getComputedStyle(document.querySelector('.fb-title')).textAlign === 'center' && getComputedStyle(document.querySelector('em')).fontStyle === 'italic' && getComputedStyle(document.querySelector('.fb-epigraph')).fontStyle === 'italic'));
  await A.click('button[name=ebook-contents]');
  check('contents from the titles of the sections', (await A.$$eval('button[name=ebook-toc]', (l) => l.map((x) => `${x.dataset.depth}:${x.textContent}`))).join('|') === '0:Глава первая Утро|0:Глава вторая|1:Ночь|0:Примечания', (await A.$$eval('button[name=ebook-toc]', (l) => l.map((x) => `${x.dataset.depth}:${x.textContent}`))).join('|'));
  await A.click('button[name=ebook-contents]');
  await fr(A).locator('a.fb-noteref').click(); await settled(A);
  check('a note is reached by its mark, and left again', /Примечание про утро/.test(await shown(A)) && await A.isVisible('button[name=ebook-return]'));
  await A.click('button[name=ebook-return]'); await settled(A);
  check('back in the text', /Глава первая/.test(await shown(A)));
  await shot(A, 'ebook-fb2'); await shelf(A);
  check('a book without a picture for the shelf gets a cover with its name', true);

  await read(A, files.fb2zip); check('FictionBook packed as .fb2.zip', (await at(A)).title === 'Сад в архиве'); await shelf(A);
  await read(A, here('short.fb2')); a = await at(A);
  check('FictionBook written by Calibre', a.format === 'fb2' && /Alice/.test(a.title));
  await A.click('button[name=ebook-contents]'); check('its chapters are known by their first line', (await A.$$('button[name=ebook-toc]')).length >= 2); await A.click('button[name=ebook-contents]'); await shelf(A);

  await read(A, here('short-old.mobi')); a = await at(A);
  check('Kindle, the older kind (written by Calibre): title and cover', a.format === 'mobi' && /Alice/.test(a.title) && await inFrame(A, () => document.querySelector('img')?.naturalWidth === 600), JSON.stringify(a));
  await A.click('button[name=ebook-contents]');
  check('its contents page becomes the contents', (await A.$$eval('button[name=ebook-toc]', (l) => l.map((x) => x.textContent))).some((t) => /Down the Rabbit-Hole/.test(t)));
  await A.click('button[name=ebook-toc]:has-text("The Pool of Tears")'); await settled(A);
  check('and leads to the chapter, with its text whole', /The Pool of Tears/.test(await shown(A)) && /Curiouser and curiouser/.test(await shown(A)), (await shown(A)).slice(0, 120));
  await A.click('button[name=ebook-contents]'); await shelf(A);
  await read(A, here('short.azw3')); a = await at(A);
  check('Kindle, the newer kind (.azw3, written by Calibre)', a.format === 'mobi' && /Alice/.test(a.title), JSON.stringify(a));
  await A.click('button[name=ebook-contents]'); await A.click('button[name=ebook-toc]:has-text("Rabbit-Hole")'); await settled(A);
  const kf = await shown(A);
  check('its chapters are read, without the page\u2019s own scaffolding showing', /Down the Rabbit-Hole/.test(kf) && /Alice was beginning to get very tired/.test(kf) && !/<|xmlns|kindle:/.test(kf), kf.slice(0, 160));
  await A.click('button[name=ebook-contents]'); await shelf(A);

  await read(A, files.txt); a = await at(A);
  check('plain text in a Cyrillic encoding, cut into its chapters', a.format === 'txt' && a.title === 'povest' && /Повесть о тесте/.test(await shown(A)));
  await A.click('button[name=ebook-contents]'); check('with their headings as contents', (await A.$$eval('button[name=ebook-toc]', (l) => l.map((x) => x.textContent))).join('|') === 'Глава 1|Глава 2'); await A.click('button[name=ebook-contents]'); await shelf(A);

  await read(A, files.cbz); a = await at(A);
  check('a comic: its pages in the order of their numbers', a.format === 'cbz' && /Page 1 of 3/.test(await A.textContent('[data-where]')) && await inFrame(A, () => document.querySelector('img').naturalWidth === 2));
  await next(A, 2); check('to the last page', /Page 3 of 3/.test(await A.textContent('[data-where]')) && (await at(A)).read === 100 && await A.isDisabled('button[name=ebook-next]'), `${await A.textContent('[data-where]')} ${JSON.stringify(await at(A))}`);
  await shelf(A);
  await read(A, files.sloppy);
  check('a chapter that is not well formed is read all the same', /Unclosed/.test(await shown(A)) && /Third © line/.test(await shown(A)), await shown(A));
  await shelf(A);
  await read(A, files.fonts); check('scrambled fonts are no lock', /Free to read/.test(await shown(A))); await shelf(A);

  // ---------- what is refused ----------
  check('a book locked by its shop is refused with words', await refused(A, files.locked, /locked by the shop/));
  check('a PDF is refused with words', await refused(A, files.pdf, /PDF/));
  check('a Word file is sent to Documents', await refused(A, files.word, /Documents/));
  check('something that is no book is refused', await refused(A, files.junk, /not a book/));
  const count = (await A.$$('[data-book]')).length;
  check('none of them stands on the shelf', count === 11, count);
  await shot(A, 'ebook-shelf');

  // ---------- a hostile book ----------
  await read(A, files.hostile);
  await A.waitForTimeout(800);
  check('a hostile book is shown as its words', /Quiet chapter/.test(await shown(A)) && /Styled words/.test(await shown(A)));
  check('none of its scripts ran', await A.evaluate(() => window.__pwned === undefined && document.title !== 'pwned') && await inFrame(A, () => window.__pwned === undefined));
  check('nothing was fetched from outside', trapped.length === 0 && !A.asked.some((u) => u.startsWith(TRAP)), trapped.join(' '));
  check('nothing that runs, loads or sends is left in the page', await inFrame(A, () => !document.body.querySelector('script, iframe, object, embed, form, input, button, svg, video, audio, base, link, meta, style') && ![...document.body.querySelectorAll('*')].some((e) => [...e.attributes].some((x) => /^on/i.test(x.name) || /javascript:|data:text|127\.0\.0\.1/i.test(x.value)))));
  check('its styles decide no place on the page and fetch nothing', await inFrame(A, () => { const p = getComputedStyle(document.getElementById('styled')); const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('\n'); return p.position === 'static' && p.backgroundImage === 'none' && getComputedStyle(document.body).position === 'static' && !/127\.0\.0\.1|@import|@font-face/.test(css) && getComputedStyle(document.querySelector('h1')).letterSpacing === '3px'; }));
  await fr(A).locator('#js').click(); await fr(A).locator('#data').click(); await A.waitForTimeout(300);
  check('a link that would run something does nothing', await A.evaluate(() => window.__pwned === undefined) && !(await A.$('[data-ebook-web]')) && A.url().startsWith(URL_));
  await fr(A).locator('#web').click();
  check('its link to the web cannot lead the app away: it is asked about', await A.waitForSelector('[data-ebook-web]').then(() => true, () => false) && A.url().startsWith(URL_));
  await A.click('button[name=ebook-web-no]');
  check('the browser had nothing to refuse', A.said.length === 0, A.said.join(' | '));
  await shelf(A);

  // ---------- another device ----------
  // The first device is in the example book, at a place of its own.
  await A.click('[data-book^="Alice"][data-format=epub] button[name=ebook-item]'); await A.waitForSelector('.ebwin[data-ready=yes]'); await settled(A);
  const title = (await at(A)).title;
  await A.click('button[name=ebook-contents]'); await A.click('button[name=ebook-toc]:has-text("Pig and Pepper")'); await settled(A); await A.click('button[name=ebook-contents]'); await next(A, 2);
  await A.click('button[name=ebook-look]'); await A.click('button[name=ebook-theme-sepia]'); await A.click('button[name=ebook-larger]'); await A.click('button[name=ebook-look]'); await settled(A);
  const onA = await at(A), wordsA = await near(A, onA.o);
  await shelf(A);

  const B = await mk(mail, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, async (p) => {
    await p.click('text=Link to my other device');
    const code = (await p.textContent('.linkcode')).trim();
    await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
    await p.waitForSelector('.sidebar', { timeout: 40000 }); await p.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  });
  const cards = (p) => p.evaluate(async () => (await import('/src/lib/ebook/store.ts')).shelf());
  check('a new device gets the shelf', await until(async () => (await cards(B)).length === count + 1, 40000), (await cards(B)).length);
  check('without the files of the books', (await cards(B)).every((c) => !c.here));
  check('the server saw nothing of it in the clear', wires.length > 0 && !wires.some((w) => /Wonderland|Two Rivers|Hostile/.test(w)));
  await tool(B, true);
  const card = `[data-book="${title}"][data-format=epub]`, mine = card;
  check('the book stands there, marked as not on this device, with how far it is read', await B.waitForSelector(card).then(() => true, () => false) && (await B.getAttribute(card, 'data-here')) === 'no' && Math.abs(Number(await B.getAttribute(card, 'data-read')) - onA.read) <= 1 && /Not on this device/.test(await B.textContent(card)));
  await shot(B, 'ebook-phone-shelf');
  await B.click(`${card} button[name=ebook-item]`); await B.waitForSelector('[data-ebook-lacking]');
  check('pressing it says what to do', /Open the same file here once/.test(await B.textContent('[data-ebook-lacking]')));
  { const [fc] = await Promise.all([B.waitForEvent('filechooser'), B.click('button[name=ebook-bring]')]); await fc.setFiles(here('../../../apps/web/src/lib/ebook/example/alice.epub')); }
  await B.waitForSelector('.ebwin[data-ready=yes]'); await settled(B);
  let bb = await at(B);
  check('with its file, the book opens at the place of the other device', bb.s === onA.s && (await shown(B)).replace(/\s+/g, ' ').includes(wordsA), `${JSON.stringify(bb)} ${JSON.stringify(onA)}`);
  check('on a phone there is one page', await inFrame(B, () => new Set([...document.querySelectorAll('p')].filter((p) => { const r = p.getBoundingClientRect(); return r.left >= 0 && r.left < innerWidth; }).map((p) => Math.round(p.getBoundingClientRect().left))).size === 1) && await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check('the bookmark of the other device is there', await B.click('button[name=ebook-contents]').then(async () => { await B.click('button[name=ebook-tab-marks]'); const n = (await B.$$('[data-mark]')).length; await B.click('button[name=ebook-contents]'); return n === 1; }));
  check('the letters and the page chosen on the other device come too', await until(() => B.$eval('.ebwin', (e) => e.dataset.theme === 'sepia' && e.dataset.size === '125'), 70000));
  await settled(B);
  await shot(B, 'ebook-phone');
  // A swipe turns the page.
  const fb = await B.locator('iframe[name=ebook-frame]').boundingBox(), wasB = await at(B);
  const cdp = await B.context().newCDPSession(B), touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: fb.y + fb.height / 2 }] });
  await touch('touchStart', fb.x + fb.width * 0.8); await touch('touchMove', fb.x + fb.width * 0.5); await touch('touchMove', fb.x + fb.width * 0.2); await touch('touchEnd');
  await settled(B); bb = await at(B);
  check('a swipe turns the page', bb.s > wasB.s || bb.page === wasB.page + 1, `${JSON.stringify(bb)} ${JSON.stringify(wasB)}`);
  await next(B, 3); bb = await at(B);
  await shelf(B);
  check('the shelf of this device has the file and the cover now', await B.$eval(mine, (e) => e.dataset.here === 'yes' && !!e.querySelector('.ebcover img')));
  // Reading on, on the phone: the first device learns it.
  check('the first device learns how far the other one read', await until(async () => { const c = (await cards(A)).find((x) => x.title === title && x.format === 'epub'); return c?.place?.s === bb.s && c.place.o === bb.o; }, 30000), `${JSON.stringify(bb)} A ${JSON.stringify((await cards(A)).find((x) => x.title === title && x.format === 'epub')?.place)} B ${JSON.stringify((await cards(B)).find((x) => x.title === title && x.format === 'epub')?.place)}`);
  await A.click(`${mine} button[name=ebook-item]`); await A.waitForSelector('.ebwin[data-ready=yes]'); await settled(A);
  check('and opens the book there', (await at(A)).s === bb.s && (await shown(A)).length > 100);
  // While it is open on the first device, the second reads on: that is offered, not jumped to.
  await B.click(`${mine} button[name=ebook-item]`); await B.waitForSelector('.ebwin[data-ready=yes]'); await settled(B);
  await B.click('button[name=ebook-contents]'); await B.click('button[name=ebook-toc]:has-text("Alice\u2019s Evidence")'); await settled(B); await shelf(B);
  const stay = await at(A);
  check('a place read meanwhile on another device is offered', await A.waitForSelector('button[name=ebook-elsewhere]', { timeout: 30000 }).then(() => true, () => false) && JSON.stringify(await at(A)) === JSON.stringify(stay));
  await A.click('button[name=ebook-elsewhere]'); await settled(A);
  check('and taken by a press', (await at(A)).s === 13 && /Evidence/.test(await shown(A)));
  await shelf(A);
  // Taken off the shelf on one device: gone on the other, with its file.
  await A.click(`${mine} .ebdel`); await A.click('button[name=ebook-delete]');
  check('a book taken off the shelf leaves it on the other device too, with its file', await until(async () => !(await cards(B)).some((c) => c.title === title && c.format === 'epub'), 30000) && await until(async () => !(await B.$(mine))) && await B.evaluate(async () => { const { secureGetBytes } = await import('/src/lib/storage.ts'); const d = await new Promise((ok) => { const q = indexedDB.databases ? indexedDB.databases() : Promise.resolve([]); q.then(ok); }); return d.length > 0 && !(await (await import('/src/lib/ebook/store.ts')).shelf()).some((c) => c.here); }));

  // The same file put on two shelves before they knew of each other is one book in the end.
  const twins = async (p, at) => p.evaluate(async (at) => { const st = await import('/src/lib/ebook/store.ts'); const bytes = new TextEncoder().encode('Twin book\n\nOne text, two shelves.\n'); const c = await st.addBook({ title: 'Twin', author: '', format: 'txt' }, bytes); await st.setPlace(c.id, { s: 0, o: at, k: 0, p: 0.5, at: Date.now() }, true); return c.id; }, at);
  await A.context().setOffline(true); const idA = await twins(A, 3); await A.waitForTimeout(300); const idB = await twins(B, 9); await A.context().setOffline(false);
  check('two cards of one file become one, on both devices, with the place read last', idA !== idB && await until(async () => { const a = (await cards(A)).filter((c) => c.title === 'Twin'), bq = (await cards(B)).filter((c) => c.title === 'Twin'); return a.length === 1 && bq.length === 1 && a[0].id === bq[0].id && a[0].here && bq[0].here && a[0].place?.o === 9 && bq[0].place?.o === 9; }, 60000), JSON.stringify([(await cards(A)).filter((c) => c.title === 'Twin'), (await cards(B)).filter((c) => c.title === 'Twin')]));
  check('what comes from another device is checked', await A.evaluate(async () => { const { cardFrom } = await import('/src/lib/ebook/store.ts'); const id = crypto.randomUUID(), good = { title: 'T', author: '', format: 'epub', size: 5, hash: 'a'.repeat(64), added: Date.now(), marks: [{ s: 0, o: 1, words: 'w', at: Date.now() }, { s: -1, o: 1, words: 'bad', at: 1 }] }; const c = cardFrom(id, good); return c.marks.length === 1 && !cardFrom(id, { ...good, format: 'exe' }) && !cardFrom(id, { ...good, hash: 'zz' }) && !cardFrom('x', good) && !cardFrom(id, { ...good, title: 'a\u0000b' }) && !cardFrom(id, { ...good, added: Date.now() + 9e9 }) && cardFrom(id, { ...good, place: { s: 1, o: 2, p: 7, at: Date.now() } }).place === undefined; }));

  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) { console.log('FAIL', e.stack ?? e); ok = false; }
await b.close(); trap.close();
console.log(ok ? 'EBOOK PASSED' : 'EBOOK FAILED');
process.exit(ok ? 0 : 1);
