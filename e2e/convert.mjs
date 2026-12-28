// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Convert. Text there and back in the usual ways of writing it, a token, sums; a picture into another
// format by the browser alone, without what the camera wrote into it; a video into another format and into its sound
// by FFmpeg, which is fetched only then, from our own site; and that no file and no text goes to a server or is kept.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS_CONVERT ?? '/mnt/project-files/capetown/convert/';
const errors = [], sent = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
try { mkdirSync(SHOTS, { recursive: true }); } catch {}

// A photo as a phone makes it: with a block of the camera's own notes in front of the picture.
const MARK = 'GPS-TEST-MARK 48.8584N 2.2945E';
const plain = readFileSync('/tmp/e2e/story.jpg');
const note = Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0\0\0'), Buffer.from(MARK)]), head = Buffer.alloc(4);
head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(note.length + 2, 2);
writeFileSync('/tmp/e2e/convert-photo.jpg', Buffer.concat([plain.subarray(0, 2), head, note, plain.subarray(2)]));
const CLIP = fileURLToPath(new URL('./fixtures/convert-clip.mp4', import.meta.url));

const b = await chromium.launch(), s = Date.now(), W = '.modal.convert';
const shot = (p, n, o = {}) => p.screenshot({ path: `${SHOTS}${n}.png`, ...o }).catch(() => {});
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push({ url: r.url(), method: r.method(), body: r.postData() ?? '' }));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
async function tool(p, mobile) {
  if (mobile) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-media]'); await p.click('button[name=tool-convert]');
  await p.waitForSelector(`${W}[data-convert=files]`);
}
const out = (p) => p.inputValue('textarea[name=cv-out]');
const type = async (p, t) => { await p.fill('textarea[name=cv-in]', t); };
const way = async (p, id, dir) => { await p.selectOption('select[name=cv-codec]', id); await p.click(`button[name=cv-dir-${dir}]`); };
const saved = async (p, press) => { const [d] = await Promise.all([p.waitForEvent('download'), press()]); return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }; };
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.convert'); return [...m.querySelectorAll('.body:not([hidden])')].every((x) => x.scrollWidth <= x.clientWidth + 1) && m.getBoundingClientRect().right <= innerWidth + 1; });
const core = () => sent.filter((r) => /\/assets\/convert-/.test(r.url));

try {
  const A = await open({ viewport: { width: 1200, height: 900 } }, `cv${s}@x.com`);
  await tool(A, false);
  check('it opens on the files, with nothing chosen', await A.$('button[name=cv-pick]'));
  await shot(A, 'empty');

  // ---------- text ----------
  await A.click('button[name=cv-tab-text]'); await A.waitForSelector(`${W}[data-convert=text]`);
  await type(A, 'Hello, world');
  check('Base64 as one types', (await out(A)) === 'SGVsbG8sIHdvcmxk', await out(A));
  await way(A, 'hex', 'encode'); check('hex', (await out(A)) === '48656c6c6f2c20776f726c64');
  await way(A, 'url', 'encode'); await type(A, 'a b&c=é'); check('URL', (await out(A)) === 'a%20b%26c%3D%C3%A9');
  await way(A, 'html', 'encode'); await type(A, '<b>Tom & Jerry</b>'); check('HTML', (await out(A)) === '&lt;b&gt;Tom &amp; Jerry&lt;/b&gt;');
  await A.click('button[name=cv-turn]');
  check('the result goes back in and comes out as the first text', (await A.inputValue('textarea[name=cv-in]')) === '&lt;b&gt;Tom &amp; Jerry&lt;/b&gt;' && (await out(A)) === '<b>Tom & Jerry</b>' && (await A.getAttribute('button[name=cv-dir-decode]', 'aria-pressed')) === 'true');
  await way(A, 'base64', 'decode'); await type(A, '0J/RgNC40LLRltGCIPCfkYs=');
  check('Base64 back into letters of any language', (await out(A)) === 'Привіт 👋', await out(A));
  await type(A, 'SGVs*G8');
  check('what is no Base64 is said so, and nothing is guessed', /not Base64.*"\*"/.test(await A.textContent('[data-cv-err]')) && (await out(A)) === '');
  await type(A, readFileSync('/tmp/e2e/kb.png').toString('base64'));
  await A.waitForSelector('[data-not-text]');
  const png = await saved(A, () => A.click('button[name=cv-save-text]'));
  check('Base64 of a picture is no text: it is saved as the file it is', png.bytes.equals(readFileSync('/tmp/e2e/kb.png')), png.name);
  await shot(A, 'text-file');
  // A file in, as Base64.
  await A.click('button[name=cv-dir-encode]');
  await A.setInputFiles('input[name=cv-text-file]', '/tmp/e2e/kb.png'); await A.waitForSelector('[data-text-file]');
  check('a file is encoded as its bytes', (await out(A)) === readFileSync('/tmp/e2e/kb.png').toString('base64'));
  await A.click('button[name=cv-copy]'); await A.waitForSelector('button[name=cv-copy]:has-text("Copied")');
  check('Copy takes the whole result', (await A.evaluate(() => navigator.clipboard.readText())) === readFileSync('/tmp/e2e/kb.png').toString('base64'));
  await A.check('input[name=cv-sums]');
  const { createHash } = await import('node:crypto');
  check('the sums are those of the file', (await A.textContent('[data-sum="SHA-256"]')) === createHash('sha256').update(readFileSync('/tmp/e2e/kb.png')).digest('hex') && (await A.textContent('[data-sum=MD5]')) === createHash('md5').update(readFileSync('/tmp/e2e/kb.png')).digest('hex'));
  await A.click('button[name=cv-empty]'); await A.uncheck('input[name=cv-sums]');
  // A token.
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: '42', name: 'Olena', exp: 1_700_003_600 })}.c2lnbmF0dXJl`;
  await way(A, 'base64url', 'decode'); await type(A, jwt); await A.waitForSelector('[data-token]');
  check('a token is laid open, with its time and a word on the signature', /"name": "Olena"/.test(await A.textContent('[data-json=Payload]')) && /"alg": "HS256"/.test(await A.textContent('[data-json=Header]')) && /Good until:.*2023.*\(over\)/.test(await A.textContent('[data-token]')) && /signature is not checked/.test(await A.textContent('[data-token]')));
  await shot(A, 'text-token');
  await way(A, 'base64', 'encode'); await type(A, 'Grüße aus Zürich'); await shot(A, 'text');
  check('the text window fits', await fits(A));

  // ---------- a picture ----------
  await A.click('button[name=cv-tab-files]');
  check('the text is still there after a look at the files', await A.evaluate(() => document.querySelector('textarea[name=cv-in]').value === 'Grüße aus Zürich'));
  await A.setInputFiles('input[name=cv-files]', ['/tmp/e2e/convert-photo.jpg', '/tmp/e2e/kb.png']);
  await A.waitForSelector('.cvrow[data-file="kb.png"]');
  check('a JPEG is offered as PNG and a PNG as JPEG, not as what they are', (await A.inputValue('.cvrow[data-file="convert-photo.jpg"] select')) === 'png' && (await A.inputValue('.cvrow[data-file="kb.png"] select')) === 'jpg');
  await A.selectOption('.cvrow[data-file="convert-photo.jpg"] select', 'webp');
  await shot(A, 'files');
  await A.click('button[name=cv-go]:has-text("Convert 2 files")');
  await A.waitForSelector('.cvrow[data-file="kb.png"][data-state=done]'); await A.waitForSelector('.cvrow[data-file="convert-photo.jpg"][data-state=done]');
  const webp = await saved(A, () => A.click('.cvrow[data-file="convert-photo.jpg"] button[name=cv-save]')), jpg = await saved(A, () => A.click('.cvrow[data-file="kb.png"] button[name=cv-save]'));
  check('the photo became a WebP', webp.name === 'convert-photo.webp' && webp.bytes.subarray(0, 4).toString() === 'RIFF' && webp.bytes.subarray(8, 12).toString() === 'WEBP', webp.name);
  check('the PNG became a JPEG', jpg.name === 'kb.jpg' && jpg.bytes[0] === 0xff && jpg.bytes[1] === 0xd8, jpg.name);
  check('what the camera wrote is in the old file and not in the new one', readFileSync('/tmp/e2e/convert-photo.jpg').includes(MARK) && !webp.bytes.includes(MARK) && !webp.bytes.includes('Exif'));
  check('pictures need no converter: FFmpeg was not fetched', core().length === 0, core().map((r) => r.url).join(' '));
  const zip = await saved(A, () => A.click('button[name=cv-save-all]'));
  check('Save all gives one archive with both', zip.name === 'converted.zip' && zip.bytes.subarray(0, 2).toString() === 'PK' && zip.bytes.includes('convert-photo.webp') && zip.bytes.includes('kb.jpg'));
  await shot(A, 'files-done');
  // Smaller, and another format for one that is done.
  await A.selectOption('select[name=cv-size]', '480'); await A.click('button[name=cv-q-small]');
  await A.selectOption('.cvrow[data-file="kb.png"] select', 'bmp');
  check('another format makes the file wait again', (await A.getAttribute('.cvrow[data-file="kb.png"]', 'data-state')) === 'wait');
  await A.click('button[name=cv-go]'); await A.waitForSelector('.cvrow[data-file="kb.png"][data-state=done]');
  const bmp = await saved(A, () => A.click('.cvrow[data-file="kb.png"] button[name=cv-save]'));
  check('a BMP is written: 64 by 64 points, 24 bits', bmp.name === 'kb.bmp' && bmp.bytes.subarray(0, 2).toString() === 'BM' && bmp.bytes.readInt32LE(18) === 64 && bmp.bytes.readInt32LE(22) === 64 && bmp.bytes.length === 54 + 64 * 64 * 3, `${bmp.name} ${bmp.bytes.length}`);
  await A.setInputFiles('input[name=cv-files]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  check('a file that is no picture, video or sound is left out, and said so', /"notes\.txt" is no picture, video or sound/.test(await A.textContent('[data-cv-note]')) && !(await A.$('.cvrow[data-file="notes.txt"]')));
  await A.click('button[name=cv-clear]'); await A.waitForSelector('button[name=cv-pick]');

  // ---------- a video ----------
  await A.selectOption('select[name=cv-size]', '0').catch(() => {});
  await A.setInputFiles('input[name=cv-files]', CLIP); await A.waitForSelector('.cvrow[data-file="convert-clip.mp4"]');
  check('a video is offered as MP4, and the size of the converter is told', (await A.inputValue('.cvrow select')) === 'mp4' && /converter is loaded once \(35 MB\)/.test(await A.textContent('.cvsay')));
  await A.selectOption('.cvrow select', 'webm');
  check('FFmpeg is not fetched before Convert is pressed', core().length === 0);
  const about = await A.$$eval('[data-cv-about] a', (as) => as.map((a) => a.getAttribute('href')));
  const readme = await (await fetch(`${URL_}${about[2]}`)).text(), gpl = await (await fetch(`${URL_}${about[1]}`)).text();
  check('the window names FFmpeg\u2019s licence and leads to its text and its source on our own site', about[1] === '/sources/ffmpeg-core-0.13.0/LICENSE.txt' && about[2] === '/sources/ffmpeg-core-0.13.0/README.txt' && /GNU GENERAL PUBLIC LICENSE\s+Version 2, June 1991/.test(gpl) && /835a6df221f0/.test(readme) && /FFmpeg-946fcce07b6d\.tar\.gz/.test(readme) && /x264-b35605ace3dd\.tar\.gz/.test(readme), about.join(' '));
  await A.click('button[name=cv-go]');
  await A.waitForSelector('.cvrow[data-state=work]'); await shot(A, 'video-work');
  await A.waitForSelector('.cvrow[data-state=done]', { timeout: 120_000 });
  const webm = await saved(A, () => A.click('button[name=cv-save]'));
  check('the video became a WebM', webm.name === 'convert-clip.webm' && webm.bytes.readUInt32BE(0) === 0x1a45dfa3 && webm.bytes.length > 2000, `${webm.name} ${webm.bytes.length}`);
  check('the place and title of the old video are not in the new one', readFileSync(CLIP).includes('GPS-TEST-MARK') && !webm.bytes.includes('GPS-TEST-MARK') && !webm.bytes.includes('48.8584'));
  check('FFmpeg came from our own site and from nowhere else', core().length >= 2 && core().every((r) => r.url.startsWith(`${URL_}/assets/convert-`) && r.method === 'GET') && !sent.some((r) => /ffmpeg|unpkg|jsdelivr/.test(r.url) && !r.url.startsWith(URL_)));
  await shot(A, 'video-done');
  // Only the sound, and a video that is made smaller.
  await A.selectOption('.cvrow select', 'mp3'); await A.click('button[name=cv-go]'); await A.waitForSelector('.cvrow[data-state=done]', { timeout: 120_000 });
  const mp3 = await saved(A, () => A.click('button[name=cv-save]'));
  check('the sound of the video became an MP3', mp3.name === 'convert-clip.mp3' && (mp3.bytes.subarray(0, 3).toString() === 'ID3' || (mp3.bytes[0] === 0xff && (mp3.bytes[1] & 0xe0) === 0xe0)), mp3.name);
  await A.selectOption('.cvrow select', 'mp4'); await A.check('input[name=cv-mute]'); await A.click('button[name=cv-go]'); await A.waitForSelector('.cvrow[data-state=done]', { timeout: 120_000 });
  const mp4 = await saved(A, () => A.click('button[name=cv-save]'));
  check('MP4 into MP4 gets a name of its own, and has no sound when that is ticked', mp4.name === 'convert-clip-converted.mp4' && mp4.bytes.subarray(4, 8).toString() === 'ftyp' && !mp4.bytes.includes('mp4a') && readFileSync(CLIP).includes('mp4a'), mp4.name);
  // A file that only looks like a video.
  await A.click('button[name=cv-clear]');
  await A.setInputFiles('input[name=cv-files]', { name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('this is no video at all') });
  await A.click('button[name=cv-go]'); await A.waitForSelector('.cvrow[data-state=error]', { timeout: 60_000 });
  check('a damaged file is said to be one', /cannot be read|could not be converted/.test(await A.textContent('.cvrow .error')), await A.textContent('.cvrow .error'));
  await A.click('button[name=cv-clear]');

  // ---------- nothing left the device, nothing is kept ----------
  const leaks = sent.filter((r) => r.method !== 'GET' && /Grüße|SGVsbG8|Olena|GPS-TEST|convert-clip|convert-photo|kb\.png/.test(r.body + r.url));
  check('no text and no name of a file was sent anywhere', leaks.length === 0, leaks.map((r) => r.url).join(' '));
  const kept = await A.evaluate(async () => { const all = []; for (const d of await indexedDB.databases()) { const db = await new Promise((ok, no) => { const q = indexedDB.open(d.name); q.onsuccess = () => ok(q.result); q.onerror = no; }); for (const n of db.objectStoreNames) { const rows = await new Promise((ok) => { const q = db.transaction(n).objectStore(n).getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => ok([]); }); all.push(JSON.stringify(rows, (k, v) => (v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? '[bytes]' : v))); } db.close(); } return all.join('') + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }); });
  check('no text and no name of a file is kept in the browser', !/Grüße|SGVsbG8sIHdvcmxk|Olena|convert-clip|convert-photo/.test(kept));

  // ---------- the choices are remembered ----------
  await A.click(`${W} header button[aria-label=Close]`); await A.waitForSelector(W, { state: 'detached' });
  await A.click('button[name=tool-convert]'); await A.waitForSelector(`${W}[data-convert=files]`);
  await A.setInputFiles('input[name=cv-files]', CLIP); await A.waitForSelector('.cvrow');
  check('the format, quality and sound chosen last are there again', (await A.inputValue('.cvrow select')) === 'mp4' && (await A.getAttribute('button[name=cv-q-small]', 'aria-pressed')) === 'true' && await A.isChecked('input[name=cv-mute]'));
  await A.click('button[name=cv-tab-text]');
  check('and so is the way of writing, but no text', (await A.inputValue('select[name=cv-codec]')) === 'base64' && (await A.inputValue('textarea[name=cv-in]')) === '');
  await A.context().close();

  // ---------- a phone ----------
  const P = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, `cvp${s}@x.com`);
  await tool(P, true);
  await P.setInputFiles('input[name=cv-files]', ['/tmp/e2e/convert-photo.jpg', CLIP]); await P.waitForSelector('.cvrow[data-file="convert-clip.mp4"]');
  check('the files fit on a phone', await fits(P) && await P.$$eval('.cvrow', (els) => els.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
  await shot(P, 'phone-files');
  await P.click('button[name=cv-tab-text]'); await type(P, 'Hello, world');
  check('the text fits on a phone', await fits(P) && (await out(P)) === 'SGVsbG8sIHdvcmxk');
  await shot(P, 'phone-text');
  await P.context().close();
} catch (e) { console.log('ERROR', e.message.split('\n').slice(0, 6).join('\n')); ok = false; }
await b.close();
check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 600));
console.log(ok ? 'PASS' : 'FAIL (see checks)');
process.exit(ok ? 0 : 1);
