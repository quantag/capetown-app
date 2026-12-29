// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The files of chats come to the Disk by themselves (lib/disk/chats.ts): from the first opening of the Disk, with the
// Vault shut, sent and received, each once whatever the number of devices; not view once, timers, voice, or a request;
// what is deleted on the Disk stays away, what is deleted for everyone goes; half of the room at most; My Profile
// shows the room with no Vault.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.DISK_CHATS_SHOTS ?? '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const errors = [], sent = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : `FAIL ${JSON.stringify(more)}`); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', W = '.modal.disk', s = Date.now();
const b = await chromium.launch();
async function open(email, link, size = { width: 1100, height: 860 }) {
  const ctx = await b.newContext({ viewport: size, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' }), p = await ctx.newPage();
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  if (link) await link(p); else { await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
  return p;
}
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
const vault = async (p) => {
  const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
  await p.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await p.waitForTimeout(2000); await p.waitForSelector('.sidebar');
  await p.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
};
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const state = (p, x) => p.waitForSelector(`${W}[data-disk=${x}]`);
/** A file sent as the window for files sends it. Gives the message's id. */
const send = (p, conv, name, bytes, how = {}) => p.evaluate(async ([conv, name, bytes, how]) => {
  const { engine } = await import('/src/lib/engine.ts'), { encryptAndUpload } = await import('/src/lib/attachments.ts');
  const data = new Uint8Array(bytes).fill(name.length);
  const ref = await encryptAndUpload(new File([data], name, { type: how.type ?? 'text/plain' }), undefined, how.once ? 86_400 : engine.uploadTtl(conv));
  const id = crypto.randomUUID();
  await engine.sendFile(conv, ref, undefined, how.once, { id, ...(how.voice ? { voice: { dur: 1, wave: [1, 2] } } : {}) });
  return id;
}, [conv, name, bytes, how]);
const eng = (p, f, ...a) => p.evaluate(async ([f, a]) => { const { engine } = await import('/src/lib/engine.ts'); return new Function('engine', 'a', `return (${f})(engine, ...a)`)(engine, a); }, [String(f), a]);
const server = (p) => p.evaluate(async () => (await import('/src/lib/api.ts')).api('GET', '/disk'));
/** Files on the Disk as the server has them, once there are `n`, or as they are after a while. */
const count = async (p, n, ms = 12_000) => { const end = Date.now() + ms; for (;;) { const l = await server(p), k = l.items.filter((i) => i.file).length; if (k === n || Date.now() > end) return k; await p.waitForTimeout(300); } };
const rows = (p) => p.$$eval(`${W} .dkrow`, (l) => l.map((x) => x.dataset.name).sort());
/** The window was closed over the folder with its card. */
const tool = async (p) => { await p.click('button[name=tool-disk]'); await p.waitForSelector(W); };
const shut = (p) => p.click(`${W} button[aria-label=Close]`);
const enter = async (p) => { await tool(p); await state(p, 'locked'); await p.click('button[name=disk-open]'); await unlock(p); await state(p, 'open'); };

try {
  const A = await open(`da${s}\x40x.com`), B = await open(`db${s}\x40x.com`);
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `da${s}\x40x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.composer textarea');
  const conv = await eng(B, (e) => [...e.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden && !c.saved).id);
  const asked = await send(B, conv, 'from a request.txt', 500);
  // A second stranger, who stays a request to the end.
  const C = await open(`dc${s}\x40x.com`); await C.click('button[title="New chat"]'); await C.fill('.modal input[name=who]', `da${s}\x40x.com`); await C.click('.modal button:has-text("Start")'); await C.waitForSelector('.composer textarea');
  await C.waitForFunction(async () => [...(await import('/src/lib/engine.ts')).engine.conversations.values()].some((c) => c.kind === 'direct' && !c.hidden && !c.saved));
  const strange = await eng(C, (e) => [...e.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden && !c.saved).id);
  await send(C, strange, 'hello.txt', 100);
  await A.waitForSelector('.convlist li:has-text("Message request")');
  await vault(A);

  // ---------- the Disk is made: what came before it, but not from a request ----------
  await settingsPage(A, 'My Profile'); await A.waitForSelector('button[name=profile-disk][data-used="0"]');
  check('My Profile offers the Disk before there is one', /not made your Disk yet/.test(await A.textContent('.settings')));
  await A.click('button[name=profile-disk]'); await state(A, 'new'); await A.click('button[name=disk-make]'); await unlock(A); await state(A, 'code');
  const code = (await A.textContent(`${W} [data-code]`)).trim(); await A.fill('input[name=disk-codeend]', code.slice(-5)); await A.click('button[name=disk-codedone]'); await state(A, 'open');
  await A.waitForTimeout(3000);
  check('a request that is not accepted puts nothing there', (await server(A)).items.length === 0);
  await shut(A);
  await eng(A, (e, c) => e.acceptRequest(c), conv);
  check('accepted, its file comes, and with it the folder', (await count(A, 1)) === 1 && (await server(A)).items.length === 2);

  // ---------- sent and received, with the Vault shut ----------
  const got = await send(B, conv, 'image.jpg', 1000, { type: 'image/jpeg' }); await send(B, conv, 'image.jpg', 1000, { type: 'image/jpeg' });
  await send(A, conv, 'Plan.txt', 700); const tool1 = await send(B, conv, 'setup.exe', 300, { type: 'image/png' });
  check('files that are sent and that come are on the Disk', (await count(A, 5)) === 5);
  check('and the Vault was not asked', !(await A.$('.vaskbox')) && await A.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));
  const slot = await A.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('disk-slot'));
  check('neither half of the letter box went to the server', slot?.pub && !sent.some((x) => x.includes(slot.pub) || x.includes(slot.s)));
  check('no name went there', !sent.some((x) => x.includes('Plan.txt') || x.includes('Attachments"')));
  await send(B, conv, 'once.txt', 400, { once: true }); await send(B, conv, 'voice.webm', 400, { type: 'audio/webm', voice: true });
  await eng(B, (e, c) => e.setTimer(c, 30 * 86400), conv); await A.waitForTimeout(500); await send(B, conv, 'gone in a month.txt', 400); await eng(B, (e, c) => e.setTimer(c, 0), conv);
  await A.waitForTimeout(4000);
  check('view once, voice and disappearing messages leave nothing', (await count(A, 5, 0)) === 5);

  // ---------- in the window ----------
  await enter(A); await A.click(`${W} .dkrow[data-name=Attachments] .dkmain`); await A.waitForFunction((w) => document.querySelectorAll(`${w} .dkrow`).length === 5, W);
  const list = await rows(A);
  check('they lie in Attachments, photos with day and time, each name once', list.length === new Set(list).size && list.filter((n) => /^image \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d( \(2\))?\.jpg$/.test(n)).length === 2 && ['Plan.txt', 'from a request.txt', 'setup.exe'].every((n) => list.includes(n)), list);
  await shot(A, 'attachments');
  await A.click(`${W} .dkrow[data-name="setup.exe"] .dkmain`); await A.waitForSelector('button[name=disk-riskyyes]');
  check('a program from a chat is not saved without a word', /came from a chat/.test(await A.textContent('.dkask')));
  await shot(A, 'risky'); await A.click('.dkask button:has-text("Cancel")');
  const dl = A.waitForEvent('download'); await A.click(`${W} .dkrow[data-name="Plan.txt"] .dkmain`); const f = await dl, { readFileSync } = await import('node:fs');
  check('a file opens as it was sent', readFileSync(await f.path()).equals(Buffer.alloc(700, 8)));
  await A.waitForTimeout(800);
  const sealed = await A.evaluate(async () => { const l = await (await import('/src/lib/api.ts')).api('GET', '/disk'); return l.items.map((i) => [i.v, atob(i.meta).charCodeAt(0), i.meta.length]); });
  check('the rows were sealed again, and that is no change by the person', sealed.every(([v]) => v === 1) && sealed.filter(([, mark]) => mark === 0x49).length <= 1, sealed);

  // ---------- FM: the same question when such a file leaves the Disk, also inside a folder ----------
  await shut(A); await A.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('my-folder', { create: true }); });
  const FM = '.modal.fm', key = (k) => A.keyboard.press(k), line = (n, name) => A.waitForSelector(`[data-panel="${n}"] [data-name="${name}"]`), idle = () => A.waitForFunction(() => !document.querySelector('[data-job], .fmover:not(.fmlock)'));
  const local = () => A.evaluate(async () => { const out = [], walk = async (d) => { for await (const [n, h] of d.entries()) h.kind === 'file' ? out.push(n) : await walk(h); }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('my-folder', { create: true })); return out.sort(); });
  await A.click('button[name=tool-fm]'); await A.waitForSelector(FM); await A.click(`${FM} button[name=fm-open]`); await A.waitForSelector(`.vaskbox, [data-panel="0"] [data-name=Attachments]`); if (await A.$('.vaskbox')) await unlock(A); await line(0, 'Attachments');
  await key('Alt+F2'); await A.click('button[name=fm-place][data-id=here]'); await A.waitForSelector('[data-panel="1"] .fmnone'); if ((await A.getAttribute('.fmpanel.on', 'data-panel')) !== '0') await key('Tab');
  await A.click('[data-panel="0"] [data-name=Attachments]'); await key('F5'); await A.waitForSelector('input[name=fm-line]'); await key('Enter'); await A.waitForSelector('button[name=fm-riskyyes]');
  check('FM asks before a folder with a program from a chat leaves the Disk', /setup\.exe/.test(await A.textContent('.fmbox.red')) && (await local()).length === 0, await A.textContent('.fmbox.red'));
  await A.click('button[name=fm-no]'); await A.waitForTimeout(500); check('a no copies nothing', (await local()).length === 0);
  await key('F5'); await A.waitForSelector('input[name=fm-line]'); await key('Enter'); await A.click('button[name=fm-riskyyes]'); await line(1, 'Attachments'); await idle();
  check('a yes copies all of it', (await local()).length === 5, await local());
  await A.dblclick('[data-panel="0"] [data-name=Attachments]'); await A.click('[data-panel="0"] [data-name="setup.exe"]'); await key('F5'); await A.fill('input[name=fm-line]', 'copy.exe'); await key('Enter'); await line(0, 'copy.exe'); await idle();
  await A.click('[data-panel="0"] [data-name="copy.exe"]'); await key('F9'); check('a copy on the Disk still counts as from a chat', !!(await A.waitForSelector('button[name=fm-riskyyes]').catch(() => null))); await A.click('button[name=fm-no]');
  await key('F8'); await A.click('button[name=fm-deleteyes]'); await A.waitForSelector('[data-panel="0"] [data-name="copy.exe"]', { state: 'detached' }); await idle();
  await A.click(`${FM} button[aria-label=Close]`); await A.waitForSelector(FM, { state: 'detached' });
  await enter(A); await A.click(`${W} .dkrow[data-name=Attachments] .dkmain`); await A.waitForSelector(`${W} .dkrow[data-name="setup.exe"]`);

  // ---------- deleting ----------
  await A.click(`${W} .dkrow[data-name="setup.exe"] button[name=disk-more]`); await A.click('button[name=disk-delete]'); await A.click('button[name=disk-deleteyes]'); await A.waitForSelector(`${W} .dkrow[data-name="setup.exe"]`, { state: 'detached' });
  await A.evaluate(async (id) => (await import('/src/lib/disk/chats.ts')).note([id]), tool1); await A.waitForTimeout(3000);
  check('deleted on the Disk it does not come back, and the chat keeps it', (await count(A, 4, 0)) === 4 && await A.evaluate(async (id) => !!(await (await import('/src/lib/storage.ts')).getMessage(id))?.file, tool1));
  await A.click(`${W} .dkrow[data-name="from a request.txt"] button[name=disk-more]`); await A.click('button[name=disk-rename]'); await A.fill('.dkask input', 'Mine now.txt'); await A.keyboard.press('Enter'); await A.waitForSelector(`${W} .dkrow[data-name="Mine now.txt"]`);
  await eng(B, (e, ids) => e.deleteMessagesFor(ids, true), [asked, got]);
  check('deleted for everyone it goes from the Disk, unless it was renamed there', (await count(A, 3)) === 3 && (await A.waitForSelector(`${W} .dkrow[data-name="Mine now.txt"]`)));
  await shut(A);

  // ---------- a message that names a file of somebody else ----------
  const plan = await eng(A, async (e, c) => { const { listMessages } = await import('/src/lib/storage.ts'); return (await listMessages(c)).find((m) => m.file?.name === 'Plan.txt').file; }, conv);
  /** The file reference with another id, sent as a message of `p`, then deleted for everyone. */
  const claim = async (p, c, ref, back = true) => { const id = await eng(p, async (e, c, ref) => { const id = crypto.randomUUID(); await e.sendFile(c, ref, undefined, false, { id }); return id; }, c, ref); if (back) { await A.waitForFunction(async (id) => !!(await (await import('/src/lib/storage.ts')).getMessage(id)), id); await A.waitForTimeout(2500); await eng(p, (e, id) => e.deleteMessagesFor([id], true), id); await A.waitForFunction(async (id) => !(await (await import('/src/lib/storage.ts')).getMessage(id)), id); } return id; };
  const holds = async (name) => (await A.evaluate(async () => { const l = await (await import('/src/lib/api.ts')).api('GET', '/disk'); return l.items.map((i) => i.id); })).includes(name);
  const planRow = await A.evaluate(async (size) => { const l = await (await import('/src/lib/api.ts')).api('GET', '/disk'); return l.items.find((i) => i.file && i.size === size).id; }, 700 + 16);
  await claim(B, conv, plan); await A.waitForTimeout(2500);
  check('who names my file and deletes that message does not take mine from the Disk', await holds(planRow));
  await claim(C, strange, plan); await A.waitForTimeout(2500);
  check('nor does somebody whose request was not accepted', await holds(planRow));
  const n0 = await count(A, -1, 0);
  await claim(B, conv, { ...plan, id: 'no upload at all' }, false); await send(B, conv, 'beside a bad one.txt', 450);
  check('a message with an id that is none keeps no other file out', (await count(A, n0 + 1)) === n0 + 1);
  await eng(B, async (e, c) => { const { listMessages } = await import('/src/lib/storage.ts'); await e.deleteMessagesFor((await listMessages(c)).filter((m) => m.file?.name === 'beside a bad one.txt').map((m) => m.id), true); }, conv);
  check('and what its own sender deletes goes', (await count(A, n0)) === n0);

  // ---------- a second device: each file once ----------
  const A2 = await open(`da${s}\x40x.com`, async (p) => {
    await p.click('text=Link to my other device'); const c = (await p.textContent('.linkcode')).trim();
    await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', c); await A.click('.modal.approve button:has-text("Approve")');
    await p.waitForSelector('.sidebar', { timeout: 40_000 }); await p.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  }, { width: 390, height: 844 });
  await A2.waitForFunction(async () => !!(await (await import('/src/lib/storage.ts')).secureGet('disk-slot')), null, { timeout: 40_000 });
  await A2.waitForFunction((c) => import('/src/lib/engine.ts').then(({ engine }) => engine.conversations.has(c)), conv);
  await A2.waitForTimeout(4000);
  check('what was deleted does not come back with a new device', (await count(A, 3, 0)) === 3);
  // A request is one on the new device as well, and accepted on one device it is accepted on the other.
  const asks = (p) => eng(p, (e, c) => !!e.conversations.get(c)?.request, strange), until = async (f) => { for (let i = 0; i < 40; i++) { if (await f()) return true; await A.waitForTimeout(300); } return false; };
  check('a request that was not accepted is one on the new device too', await until(() => asks(A2)));
  await eng(A, (e, c) => e.acceptRequest(c), strange);
  check('accepted on one device, the other follows, and its file comes once', (await until(async () => !(await asks(A2)))) && (await count(A, 4)) === 4);
  await A.waitForTimeout(3000); check('and stays single', (await count(A, 4, 0)) === 4);
  await A.evaluate(async () => { const { api } = await import('/src/lib/api.ts'), l = await api('GET', '/disk'); await api('POST', '/disk/delete', { ids: l.items.filter((i) => i.file && i.size === 116).map((i) => i.id) }); });
  await send(B, conv, 'both see it.txt', 900);
  await count(A, 4); await A.waitForTimeout(3000);
  check('a file that two devices get is there once', (await count(A, 4, 0)) === 4);
  await A.close();
  await send(B, conv, 'only the new one.txt', 900);
  check('a device that never opened the Disk puts files there too', (await count(A2, 5)) === 5);

  // ---------- half of the room ----------
  await send(B, conv, 'large.bin', 900_000); await count(A2, 6); await send(B, conv, 'too much.bin', 900_000); await A2.waitForTimeout(4000);
  check('chats fill half of the Disk at most', (await count(A2, 6, 0)) === 6 && await A2.evaluate(async () => (await (await import('/src/lib/disk/chats.ts')).waiting()) === 1));
  await send(B, conv, 'small.txt', 100);
  check('a smaller one still finds room', (await count(A2, 7)) === 7);
  const room = await A2.evaluate(async () => { const { api } = await import('/src/lib/api.ts'), { encryptAndUpload } = await import('/src/lib/attachments.ts'); const r = await encryptAndUpload(new File([new Uint8Array(1_000_000)], 'own'), undefined, undefined, 'disk').then(() => true, () => false); return { r, l: await api('GET', '/disk?room=1') }; });
  check('the person can still save a file of their own, and the room is told without a list', room.r && room.l.items.length === 0 && room.l.used > 1_900_000);

  // ---------- strangers' ids ----------
  const bad = await B.evaluate(async () => { const { api } = await import('/src/lib/api.ts'); return api('POST', '/disk/attachments', { dir: { id: crypto.randomUUID(), meta: 'A'.repeat(40) }, items: [{ tag: 'a'.repeat(43), src: crypto.randomUUID(), id: crypto.randomUUID(), file: crypto.randomUUID(), meta: 'A'.repeat(40) }] }).then(() => 0, (e) => e.status); });
  check('without a Disk nothing is taken', bad === 409);

  await A2.evaluate(() => {}); await A2.reload(); await A2.waitForSelector('.tabbar'); await A2.click('.tabbar button:has-text("Settings")'); await A2.click('.settings .rowbtn:has-text("My Profile")');
  await A2.waitForSelector('button[name=profile-disk][data-limit="3000000"]');
  check('My Profile shows the room, with no Vault', / of 2\.9 MB used/.test(await A2.textContent('button[name=profile-disk]')) && !(await A2.$('.vaskbox')), await A2.textContent('button[name=profile-disk]'));
  await A2.locator('button[name=profile-disk]').scrollIntoViewIfNeeded(); await shot(A2, 'profile');
  await A2.click('button[name=profile-disk]'); await A2.waitForSelector(W);
  check('a press opens the Disk', true);
} catch (e) { ok = false; console.log('FAIL', e.stack); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/dc${i}.png` }).catch(() => {}); }
if (errors.length) { ok = false; console.log('FAIL page errors', errors); }
await b.close();
console.log(ok ? 'ALL OK' : 'FAIL'); process.exit(ok ? 0 : 1);
