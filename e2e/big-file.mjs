// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A file over 100 MB in a chat: it goes in sealed parts through a Share-IT server, played here on the port of
// BIG_FILES_URL with the same answers as the real one. With SHAREIT_REAL=1 a real
// one must already run there; the checks that look into the server or break it are then left out.
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/redesign';
const REAL = process.env.SHAREIT_REAL === '1';
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const sha = (b) => createHash('sha256').update(b).digest('hex');

// ---------- Share-IT ----------
const held = new Map(), seen = { names: new Set(), fields: new Set(), deletes: 0, refuse: 0, breakGet: 0, uploads: 0, late: 0, hold: null };
const server = REAL ? null : createServer((q, r) => {
  r.setHeader('access-control-allow-origin', q.headers.origin ?? '*'); r.setHeader('access-control-allow-headers', '*'); r.setHeader('access-control-allow-methods', 'GET, POST, DELETE');
  const json = (code, x) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); };
  const u = new URL(q.url, 'http://x'), id = u.pathname.split('/')[3];
  if (q.method === 'OPTIONS') { r.writeHead(200); return r.end(); }
  if (u.pathname === '/api/status') return json(200, { free_bytes: 50 * 1024 ** 3 });
  if (u.pathname === '/api/upload') {
    const parts = []; q.on('data', (d) => parts.push(d)); q.on('error', () => {});
    q.on('end', async () => {
      if (seen.hold) await seen.hold;
      // A part whose upload was cancelled while it was held here: the sender never learns its id, so it is not one of
      // the parts that deleting can reach (Share-IT lets such a part run out by itself).
      if (q.socket.destroyed) { seen.late++; return; }
      if (seen.refuse > 0) { seen.refuse--; return json(500, { detail: 'Failed to save file to disk.' }); }
      const form = await new Response(Buffer.concat(parts), { headers: { 'content-type': q.headers['content-type'] } }).formData();
      for (const k of form.keys()) seen.fields.add(k);
      const f = form.get('file'), body = Buffer.from(await f.arrayBuffer()), fid = randomBytes(4).toString('hex'), token = randomBytes(16).toString('hex');
      seen.names.add(f.name); seen.uploads++; seen.days = Number(form.get('expiration_days'));
      held.set(fid, { body, token });
      json(201, { id: fid, secret_token: token, sha256_checksum: sha(body) });
    });
    return;
  }
  const x = held.get(id);
  if (!x) return json(404, { detail: 'File not found.' });
  if (q.method === 'DELETE') { if (u.searchParams.get('token') !== x.token) return json(403, {}); held.delete(id); seen.deletes++; return json(200, { success: true }); }
  if (seen.breakGet > 0) { seen.breakGet--; r.writeHead(200, { 'content-length': x.body.length }); r.write(x.body.subarray(0, 100000)); return setTimeout(() => r.destroy(), 100); }
  r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': x.body.length }); r.end(x.body);
}).listen(Number(new URL(process.env.BIG_FILES_URL ?? 'http://localhost:9555/api').port));

// 101 MB with a mark that must not be found on the server.
const PATH = '/tmp/e2e/holiday film.mkv', MARK = Buffer.from('CAPETOWN-PLAIN-MARK-0123456789');
{ const fd = openSync(PATH, 'w'); for (let i = 0; i < 101; i++) { const b = randomBytes(1024 * 1024); MARK.copy(b, 77); writeSync(fd, b); } writeSync(fd, Buffer.from('the end')); closeSync(fd); }
const want = sha(readFileSync(PATH));

const b = await chromium.launch();
const s = Date.now();
const mk = async (email, opts, init) => { const ctx = await b.newContext({ acceptDownloads: true, ...opts }); const p = await ctx.newPage(); p.setDefaultTimeout(30_000); if (init) await p.addInitScript(init); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const pick = async (p, path) => { await p.click('button[title="Attach"]'); const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('.attachmenu button:has-text("File")')]); await c.setFiles(path); await p.waitForSelector('.sendfiles'); };
const until = async (what, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await what()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

try {
  const A = await mk(`bfa${s}@x.com`, { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 });
  // B saves the ordinary way, as Firefox and Safari do.
  const B = await mk(`bfb${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, () => { delete window.showSaveFilePicker; });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `bfb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'hello'); await A.press('.composer textarea', 'Enter'); await A.waitForSelector('.bubble:has-text("hello")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  await pick(A, PATH);
  check('the window says where the file goes and until when', /Share-IT.*encrypted on this device.*until/.test(await A.textContent('[data-big]')));
  await shot(A, 'big-file-window');
  await A.click('.oncetoggle');
  check('a large file is not sent as view-once', await A.isDisabled('button[name=sendfiles]') && /view-once/.test(await A.textContent('.sendfiles .error')));
  await A.click('.oncetoggle');
  await A.fill('.sendfiles input[name=caption]', 'our film');
  let go = () => {};
  if (!REAL) { seen.refuse = 1; seen.hold = new Promise((r) => { go = r; }); }
  await A.click('button[name=sendfiles]');
  await A.waitForSelector('[data-bigsend]');
  check('the window closes and the chat can be used meanwhile', !(await A.$('.sendfiles')) && await A.isEnabled('.composer textarea'));
  if (!REAL) { await A.fill('.composer textarea', 'it is coming'); await A.press('.composer textarea', 'Enter'); await B.waitForSelector('.bubble:has-text("it is coming")'); await shot(A, 'big-file-sending'); }
  seen.hold = null; go();
  await B.waitForSelector('[data-bigfile]', { timeout: 90_000 });
  check('the name, the size, the day and the caption arrive', /holiday film\.mkv.*101\.0 MB.*until/.test(await B.textContent('[data-bigfile]')) && !!(await B.$('.bubble:has-text("our film")')));
  await shot(B, 'big-file-received');
  if (!REAL) {
    check('seven parts, one try refused and repeated', held.size === 7 && seen.uploads === 7 && seen.refuse === 0);
    check('the server got no name, no text, only seven days', [...seen.names].join() === 'capetown.bin' && [...seen.fields].sort().join() === 'expiration_days,file,is_encrypted' && seen.days === 7 && ![...held.values()].some((x) => x.body.includes(MARK)));
    seen.breakGet = 1;
  }
  check('nothing is fetched or shown by itself', (await B.$('[data-bigfile] video, [data-bigfile] img')) === null);
  const [d] = await Promise.all([B.waitForEvent('download', { timeout: 60_000 }), B.click('button[name=bigget]')]);
  check('the file comes out as it went in, also after a break', sha(readFileSync(await d.path())) === want && d.suggestedFilename() === 'holiday film.mkv');

  // A browser that writes straight into the chosen file (Chrome, Edge), played with a file of the page's own storage.
  await A.evaluate(() => { window.showSaveFilePicker = async (o) => { window.asked = o.suggestedName; return (await navigator.storage.getDirectory()).getFileHandle('out', { create: true }); }; });
  await A.click('button[name=bigget]');
  const same = await until(() => A.evaluate(async (want) => { const f = await (await (await navigator.storage.getDirectory()).getFileHandle('out', { create: true })).getFile(); if (f.size !== 101 * 1024 * 1024 + 7) return false; return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('') === want; }, want), 40_000);
  check('written piece by piece into the chosen file', same && (await A.evaluate(() => window.asked)) === 'holiday film.mkv');

  if (!REAL) {
    // Somebody else in the chat takes the id of that file for one of their own: their message must not touch A's.
    await B.evaluate(async () => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct'), m = (await e.messages(c.id)).find((x) => x.file?.big); await e.sendFile(c.id, { ...m.file, name: 'other.bin' }, 'same id'); });
    await A.waitForSelector('.bubble:has-text("same id")');
    seen.breakGet = 1000;
    await A.click('.bubble:has-text("same id") button[name=bigget]');
    await A.waitForSelector('.bubble:has-text("same id") button[name=bigget]:has-text("Cancel")');
    check('a second message with the same file id has a download of its own', (await A.textContent('.bubble:has-text("our film") button[name=bigget]')) === 'Download');
    await A.click('.bubble:has-text("same id") button[name=bigget]'); seen.breakGet = 0;
    await B.click('.bubble:has-text("same id")', { button: 'right' }); await B.click('.msgmenu button:has-text("Delete")'); await B.click('button[name=delall]');
    await until(async () => !(await A.$('.bubble:has-text("same id")')));

    // A changed byte on the server.
    const first = [...held.values()][1]; first.body[500] ^= 1;
    await B.click('button[name=bigget]');
    await B.waitForSelector('[data-bigfile] .error');
    check('a changed part is refused', /damaged/.test(await B.textContent('[data-bigfile] .error')));
    first.body[500] ^= 1;

    // Cancelled on the way: what is there already is deleted.
    let free = () => {}, before = held.size;
    await pick(A, PATH); await A.click('button[name=sendfiles]');
    await until(() => held.size > before);
    seen.hold = new Promise((r) => { free = r; });
    await A.click('button[name=bigcancel]');
    check('Cancel takes the parts away again', await until(() => held.size === before) && !(await A.$('[data-bigsend]')));
    seen.hold = null; free();
  }

  // What another app might send: each of these is not a file we would ever ask Share-IT for.
  const odd = await A.evaluate(async () => {
    const { readBig, cleanName, PART } = await import('/src/lib/bigFile.ts');
    const good = { size: PART + 1, chunk: 1024 * 1024, big: { ids: ['abcd1234', 'abcd1235'], until: Date.now() + 1000 } };
    const bad = [{ ...good, size: PART }, { ...good, size: -1 }, { ...good, size: 1e15 }, { ...good, size: '5' }, { ...good, chunk: 65536 }, ...[['../../x1', 'abcd1235'], ['abcd1234'], [1, 2], 'abcd1234', null].map((ids) => ({ ...good, big: { ...good.big, ids } })), ...[NaN, 'x', Date.now() * 2, 0].map((until) => ({ ...good, big: { ...good.big, until } }))];
    return [!!readBig(good), bad.filter((x) => readBig(x)).length, cleanName('photo\u202egpj.exe'), cleanName('../../.bashrc'), cleanName('\u200b')].join('|');
  });
  check('odd references are refused, odd names cleaned', odd === 'true|0|photogpj.exe|.....bashrc|file');

  // Delete for everyone.
  await A.click('.bubble:has([data-bigfile])', { button: 'right' });
  check('no Forward in the menu', !(await A.isVisible('button[name=forward]')));
  await A.click('.msgmenu button:has-text("Delete")'); await A.click('button[name=delall]');
  check('gone for the other person', await until(async () => !(await B.$('[data-bigfile]'))));
  if (!REAL) check('deleting for everyone empties the server', await until(() => held.size === 0));
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close(); server?.close(); server?.closeAllConnections(); unlinkSync(PATH);
process.exit(ok && !errors.length ? 0 : 1);
