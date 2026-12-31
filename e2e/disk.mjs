// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the Disk. Without a Vault it says so; opening it asks for nothing; the key goes into the Vault and the
// recovery code is shown once; folders, uploads, a picture, saving, renaming, moving, deleting; no name and no content
// reaches the server in the clear; a second device of the account reads everything with the recovery code alone and
// its change shows on the first at once; a Vault that lost the key takes the code; the limit; another account sees nothing.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080', SHOTS = process.env.DISK_SHOTS ?? '';
const errors = [], ours = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', SECRET = 'the-secret-words-inside-the-file-7391';
// A picture of this test's own (64 by 64): the shared one in /tmp/e2e may be another on a machine that ran older tests.
mkdirSync('/tmp/e2e/disk', { recursive: true });
writeFileSync('/tmp/e2e/disk/kb.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAcElEQVR4nO3aQQ3AIBBFwVI1iKiSKkYWIjhMSN4o+C973bG++dzs1QNOFaAVoBWgFaAVoBWgFaAVoBWgjfkvveHI9RcoQCtAK0ArQCtAK0ArQCtAK0ArQCtAG/1KYAVoBWgFaAVoBWgFaAVoBWgFaBsKEwQghs+k7gAAAABJRU5ErkJggg==', 'base64'));
writeFileSync('/tmp/e2e/Tax return 2026.txt', `${SECRET}\n`.repeat(40));
writeFileSync('/tmp/e2e/notes.txt', 'second file');
writeFileSync('/tmp/e2e/big.bin', randomBytes(1_400_000));

const b = await chromium.launch(), s = Date.now(), W = '.modal.disk';
const state = (p, x) => p.waitForSelector(`${W}[data-disk=${x}]`, { timeout: 15_000 });
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tools = async (p, phone) => { if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-productivity]'); };
async function open(opts, email, link) {
  const ctx = await b.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', acceptDownloads: true, ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => ours.push(`${r.url()} ${r.postData() ?? ''}`));
  p.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  if (link) await link(p); else { await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
  return p;
}
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {}) : null);
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) { if (true) { await p.click('.vaskbox button[name=vault-face]'); return; } await p.click('.vaskbox button[name=vault-use-password]'); } await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const row = (name) => `${W} .dkrow[data-name="${name}"]`;
const names = (p) => p.$$eval(`${W} .dkrow`, (l) => l.map((x) => x.dataset.name));
const more = async (p, name, what) => { await p.click(`${row(name)} button[name=disk-more]`); await p.click(`button[name=disk-${what}]`); };
const put = async (p, files) => { await p.setInputFiles('input[name=disk-files]', files); };
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached' });
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.disk'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });
const server = (p) => p.evaluate(async () => (await import('/src/lib/api.ts')).api('GET', '/disk'));
const vaultMake = async (p) => {
  await guard(p);
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await p.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await p.waitForTimeout(2000); await p.waitForSelector('.sidebar');
  await p.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
};

try {
  const A = await open({ viewport: { width: 1200, height: 900 } }, `dk${s}\x40x.com`);
  await tools(A); await A.click('button[name=tool-disk]'); await state(A, 'novault');
  check('without a Vault it says so, and offers nothing to make', !(await A.$('button[name=disk-make]')) && /needs your Vault/.test(await A.textContent(W)));
  await A.click(`${W} button[aria-label=Close]`);
  await vaultMake(A);
  if (!(await A.isVisible('button[name=tool-disk]'))) await tools(A);
  await A.click('button[name=tool-disk]'); await state(A, 'new'); await shot(A, 'new');
  check('opening it asks no Vault, and says how much room there is', !(await A.$('.vaskbox')) && /You have 2\.9 MB/.test(await A.textContent(W)), await A.textContent(W));

  // ---------- making it ----------
  await A.click('button[name=disk-make]'); await A.waitForSelector('.vaskbox');
  check('the Vault says what it is opened for', /To keep the key of your new Disk/.test(await A.textContent('.vaskbox')));
  await A.click('.vaskbox button[aria-label=Close]'); await A.waitForTimeout(300);
  check('with the Vault shut no Disk is made', (await A.getAttribute(W, 'data-disk')) === 'new' && !(await server(A)).head);
  await A.click('button[name=disk-make]'); await unlock(A); await state(A, 'code'); await shot(A, 'code');
  const code = (await A.textContent(`${W} [data-code]`)).trim();
  check('a recovery code is shown', /^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/.test(code), code);
  await A.fill('input[name=disk-codeend]', 'ZZZZZ');
  check('it goes on only once the end of the code is typed back', await A.isDisabled('button[name=disk-codedone]'));
  await A.fill('input[name=disk-codeend]', code.slice(-5).toLowerCase()); await A.click('button[name=disk-codedone]'); await state(A, 'open'); await shot(A, 'empty');
  const head = (await server(A)).head;
  check('the server keeps the sealed key and neither the key nor the code', !!head?.kid && !ours.some((x) => x.includes(code) || x.includes(code.replace(/-/g, ''))));
  const entry = await A.evaluate(async ([m, kid]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const i = v.list().find((x) => x.site === `disk://${kid}`); const e = i && await v.reveal(i.id); v.lock(); return e; }, [MASTER, head.kid]);
  check('the key is in the Vault', entry?.kind === 'key' && entry.name === 'Disk key' && entry.secret.length === 44);
  check('and went to no server', !ours.some((x) => x.includes(entry.secret)));
  check('the Vault is shut again', await A.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));

  // ---------- folders and files ----------
  await A.click('button[name=disk-newfolder]'); await A.fill('input[name=disk-name]', 'Papers / 2026'); await A.click('button[name=disk-namego]'); await A.waitForSelector(row('Papers _ 2026'));
  await A.click('button[name=disk-newfolder]'); await A.fill('input[name=disk-name]', 'papers _ 2026'); await A.click('button[name=disk-namego]'); await A.waitForSelector('.dkask .error');
  check('two things in one folder cannot have one name', /with this name here already/.test(await A.textContent('.dkask .error')));
  await A.click('.dkask button:has-text("Cancel")');
  await put(A, ['/tmp/e2e/Tax return 2026.txt', '/tmp/e2e/disk/kb.png']); await A.waitForSelector(row('Tax return 2026.txt')); await A.waitForSelector(row('kb.png')); await gone(A, '.dkjob');
  check('folders stand first, then files by name', JSON.stringify(await names(A)) === JSON.stringify(['Papers _ 2026', 'kb.png', 'Tax return 2026.txt']), JSON.stringify(await names(A)));
  await put(A, ['/tmp/e2e/disk/kb.png']); await A.waitForSelector(row('kb (2).png')); await gone(A, '.dkjob');
  check('a second file of the same name gets a number', true);
  check('the size and the room are shown', /1\.5 KB/.test(await A.textContent(row('Tax return 2026.txt'))) && /of 2\.9 MB used/.test(await A.textContent(`${W} [data-used]`)), await A.textContent(row('Tax return 2026.txt')));
  await shot(A, 'list');
  const sent = ours.join('\n');
  check('no name and no content of a file reaches the server in the clear', !/Tax return|kb\.png|Papers/.test(sent) && !sent.includes(SECRET));
  const l = await server(A);
  check('the server\u2019s list holds sealed rows only', l.items.length === 4 && l.items.every((i) => /^[A-Za-z0-9+/=]+$/.test(i.meta) && !/Tax|Papers/.test(JSON.stringify(i))) && l.used > 1500, `rows ${l.items.length}, sealed ${l.items.every((i) => /^[A-Za-z0-9+/=]+$/.test(i.meta) && !/Tax|Papers/.test(JSON.stringify(i)))}, used ${l.used}`);
  const lens = new Set(l.items.filter((i) => i.file).map((i) => i.meta.length));
  check('and the length of a name does not show', lens.size === 1);

  // Into the folder, a file there, the way back.
  await A.click(`${row('Papers _ 2026')} button[name=disk-item]`); await A.waitForSelector(`${W} .dkempty`);
  await put(A, ['/tmp/e2e/notes.txt']); await A.waitForSelector(row('notes.txt')); await gone(A, '.dkjob');
  check('the path is shown', /Disk\s*\/\s*Papers _ 2026/.test(await A.textContent(`${W} .dkpath`)));
  await A.click('button[name=disk-up]'); await A.waitForSelector(row('kb.png'));
  check('the folder says what is in it', /1 thing/.test(await A.textContent(row('Papers _ 2026'))));

  // Saving, and looking at a picture.
  const [dl] = await Promise.all([A.waitForEvent('download'), more(A, 'Tax return 2026.txt', 'save')]);
  check('a file comes back as it was', readFileSync(await dl.path(), 'utf8') === `${SECRET}\n`.repeat(40) && dl.suggestedFilename() === 'Tax return 2026.txt');
  await A.click(`${row('kb.png')} button[name=disk-item]`); await A.waitForSelector(`${W} .dkview img`);
  check('a picture opens', await A.waitForFunction(() => { const i = document.querySelector('.modal.disk .dkview img'); return i && i.complete && i.naturalWidth === 64; }, null, { timeout: 15_000 }).then(() => true, () => false)); await shot(A, 'picture');
  await A.click('button[name=disk-viewclose]');

  // Renaming and moving.
  await more(A, 'kb (2).png', 'rename'); await A.fill('input[name=disk-name]', 'Keyboard.png'); await A.click('button[name=disk-namego]'); await A.waitForSelector(row('Keyboard.png'));
  await more(A, 'Keyboard.png', 'move'); await shot(A, 'move'); await A.click('button[name=disk-place][data-place="Papers _ 2026"]'); await gone(A, row('Keyboard.png'));
  check('a moved file is in its folder', /2 things/.test(await A.textContent(row('Papers _ 2026'))));
  await more(A, 'Papers _ 2026', 'move');
  check('a folder cannot be moved into itself', (await A.$$eval('button[name=disk-place]', (l) => l.map((x) => x.dataset.place))).join() === 'Disk');
  await A.click('.dkask button:has-text("Cancel")');
  check('nothing runs over the edge', await fits(A));

  // ---------- another device of the account ----------
  await A.click(`${W} button[aria-label=Close]`);
  const B = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, `dk${s}\x40x.com`, async (p) => {
    await p.click('text=Link to my other device');
    const c = (await p.textContent('.linkcode')).trim();
    await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', c); await A.click('.modal.approve button:has-text("Approve")');
    await p.waitForSelector('.sidebar', { timeout: 40_000 }); await p.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  });
  const seen = await B.evaluate(async ([code, secret]) => {
    const d = await import('/src/lib/disk/disk.ts'), c = await import('/src/lib/disk/crypto.ts');
    const l = await d.listing(), dk = await c.unwrapKey(l.head.wrap, code, l.head.kid), wrong = await c.unwrapKey(l.head.wrap, code.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A')), l.head.kid);
    const o = { kid: l.head.kid, dk, key: await c.metaKey(dk) }, r = await d.readItems(o, l.items);
    const tax = r.items.find((i) => i.name === 'Tax return 2026.txt'), text = await (await d.download(tax)).text();
    const other = await d.readItems({ ...o, key: await c.metaKey(new Uint8Array(32)) }, l.items);
    await d.newFolder(o, r.items, null, 'From the phone');
    return { names: r.items.map((i) => i.name).sort(), same: text === `${secret}\n`.repeat(40), wrong: wrong === null, other: other.items.length, unread: other.unread };
  }, [code, SECRET]);
  check('a new device reads the names with the recovery code alone', seen.names.join() === 'Keyboard.png,Papers _ 2026,Tax return 2026.txt,kb.png,notes.txt', seen.names.join());
  check('and the files', seen.same);
  check('a wrong code opens nothing, and another key reads no row', seen.wrong && seen.other === 0 && seen.unread === 5);
  if (!(await A.isVisible('button[name=tool-disk]'))) await tools(A);
  await A.clock.install();
  await A.click('button[name=tool-disk]'); await state(A, 'locked');
  check('opened again it is locked, and asks for nothing by itself', !(await A.$('.vaskbox')));
  await A.click('button[name=disk-open]'); await unlock(A); await state(A, 'open'); await A.waitForSelector(row('From the phone'));
  await B.evaluate(async ([code]) => {
    const d = await import('/src/lib/disk/disk.ts'), c = await import('/src/lib/disk/crypto.ts');
    const l = await d.listing(), dk = await c.unwrapKey(l.head.wrap, code, l.head.kid), o = { kid: l.head.kid, dk, key: await c.metaKey(dk) };
    await d.newFolder(o, (await d.readItems(o, l.items)).items, null, 'Just now');
  }, [code]);
  await A.waitForSelector(row('Just now'), { timeout: 8000 });
  check('what another device changes shows at once', true);
  await shot(A, 'list2');

  // The phone's window.
  await guard(B);
  await tools(B, true); await B.click('button[name=tool-disk]'); await B.waitForSelector(`${W}[data-disk]:not([data-disk=wait])`); await shot(B, 'phone-locked');
  check('on the phone it fits', await fits(B));
  await B.click(`${W} button[aria-label=Close]`);

  // Left alone it locks itself.
  await A.clock.fastForward(11 * 60_000); await state(A, 'locked');
  check('left alone for ten minutes it locks, and shows no name any more', !(await A.$(`${W} .dkrow`)));
  await A.click('button[name=disk-open]'); await unlock(A); await state(A, 'open'); await A.waitForSelector(row('Just now'));

  // ---------- deleting ----------
  const before = (await server(A)).used;
  await more(A, 'Papers _ 2026', 'delete');
  check('deleting a folder says what goes with it', /everything in it \(2 things\)/.test(await A.textContent('.dkask')));
  await A.click('button[name=disk-deleteyes]'); await gone(A, row('Papers _ 2026'));
  const after = await server(A);
  check('the folder and its files are gone from the server, and the room is back', after.items.length === 4 && after.used < before);
  const dead = l.items.find((i) => i.file && !after.items.some((x) => x.id === i.id));
  check('the bytes of a deleted file are not handed out any more', !dead || await A.evaluate(async (id) => { const { api } = await import('/src/lib/api.ts'); const { downloadUrl } = await api('GET', `/attachments/${id}`); return (await fetch(downloadUrl)).status; }, dead.file) === 404);

  // ---------- the limit ----------
  await put(A, ['/tmp/e2e/big.bin']); await A.waitForSelector(row('big.bin'), { timeout: 20_000 }); await gone(A, '.dkjob');
  await put(A, ['/tmp/e2e/big.bin']); await A.waitForSelector(row('big (2).bin'), { timeout: 20_000 }); await gone(A, '.dkjob');
  await put(A, ['/tmp/e2e/big.bin']); await A.waitForSelector('.dkjob[data-job=failed]', { timeout: 20_000 });
  check('a full Disk says so', /Your Disk is full/.test(await A.textContent('.dkjob[data-job=failed]')) && (await server(A)).items.length === 6); await shot(A, 'full');
  await A.click('.dkjob button[aria-label=Dismiss]');

  // Three announcements at the same moment: the room is counted for each, not once for all.
  const race = await A.evaluate(async () => { const { api } = await import('/src/lib/api.ts'); const st = (p) => p.then(() => 200, (e) => e.status); const l = await api('GET', '/disk'), size = Math.floor((l.limit - l.used) * 0.6); return size < 1 ? [size] : Promise.all([1, 2, 3].map(() => st(api('POST', '/attachments', { size, disk: true })))); });
  check('uploads announced together cannot pass the limit together', race.filter((x) => x === 200).length === 1 && race.filter((x) => x === 507).length === 2, JSON.stringify(race));

  // ---------- a Vault that lost the key ----------
  await A.click(`${W} button[aria-label=Close]`);
  await A.evaluate(async ([m, kid]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const i = v.list().find((x) => x.site === `disk://${kid}`); await v.remove(i.id); v.lock(); }, [MASTER, head.kid]);
  await A.click('button[name=tool-disk]'); await state(A, 'locked'); await A.click('button[name=disk-open]'); await unlock(A); await state(A, 'lost'); await shot(A, 'lost');
  await A.fill('input[name=disk-code]', 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA'); await A.click('button[name=disk-bycode]'); await A.waitForSelector(`${W} .error`);
  check('a wrong recovery code is refused', /not the recovery code/.test(await A.textContent(`${W} .error`)));
  await A.fill('input[name=disk-code]', code.toLowerCase().replace(/-/g, ' ')); await A.click('button[name=disk-bycode]'); await unlock(A); await state(A, 'open'); await A.waitForSelector(row('Tax return 2026.txt'));
  check('the recovery code brings the files back, typed in small letters too', true);
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-disk]'); await state(A, 'locked'); await A.click('button[name=disk-open]'); await unlock(A); await state(A, 'open');
  check('and the key is in the Vault again', true);

  // A new code: the old one stops.
  await A.click('button[name=disk-newcode]'); await A.click('button[name=disk-newcodeyes]'); await A.waitForSelector('.dkask [data-code]');
  const code2 = (await A.textContent('.dkask [data-code]')).trim();
  await A.fill('.dkask input[name=disk-codeend]', code2.slice(-5)); await A.click('.dkask button[name=disk-codedone]');
  const two = await B.evaluate(async ([a, n]) => { const d = await import('/src/lib/disk/disk.ts'), c = await import('/src/lib/disk/crypto.ts'), l = await d.listing(); return [!!(await c.unwrapKey(l.head.wrap, a, l.head.kid)), !!(await c.unwrapKey(l.head.wrap, n, l.head.kid))]; }, [code, code2]);
  check('after a new recovery code the old one opens nothing', code2 !== code && two[0] === false && two[1] === true);

  // ---------- somebody else ----------
  const C = await open({ viewport: { width: 1000, height: 800 } }, `dkc${s}\x40x.com`);
  const theirs = await C.evaluate(async ([id, file, meta]) => {
    const { api } = await import('/src/lib/api.ts'), st = async (f) => { try { await f(); return 200; } catch (e) { return e.status; } };
    const l = await api('GET', '/disk');
    return { head: l.head, n: l.items.length, write: await st(() => api('PUT', `/disk/items/${id}`, { meta, v: 1 })), take: await st(() => api('PUT', `/disk/items/${crypto.randomUUID()}`, { meta, file })), del: (await api('POST', '/disk/delete', { ids: [id] })).deleted };
  }, [after.items[0].id, after.items.find((i) => i.file).file, after.items[0].meta]);
  check('another account sees nothing of it, and can change, take or delete nothing', theirs.head === null && theirs.n === 0 && theirs.write === 404 && theirs.take === 400 && theirs.del === 0, JSON.stringify(theirs));
  check('signed out there is no list', (await fetch(`${API}/disk`)).status === 401);
} catch (e) { console.log('FAIL', e.stack ?? e); ok = false; }
console.log('errors', errors);
await b.close();
console.log(ok && !errors.length ? 'DISK OK' : 'DISK FAIL');
process.exit(ok && !errors.length ? 0 : 1);
