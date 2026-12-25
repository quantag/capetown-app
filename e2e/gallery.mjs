// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The gallery on the profile. Private: photos and videos for the owner alone, on all their devices, end-to-end
// encrypted; whoever had them from version 1.125 loses them. Public: whoever can open the profile, and a moderator
// can take one down. The links to private ones are in gallery-share.mjs.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const { chromium } = createRequire(import.meta.url)('playwright');
const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const open = async (size) => { const p = await (await b.newContext({ viewport: size ?? { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); return p; };
async function user(email, size) { const p = await open(size); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
async function chat(from, toEmail, to) {
  await from.click('button[title="New chat"]');
  await from.fill('.modal input[name=who]', toEmail);
  await from.click('.modal button:has-text("Start")');
  await from.waitForSelector('.chathead');
  await from.fill('.composer textarea', 'hi');
  await from.keyboard.press('Enter');
  await to.waitForSelector('.convlist li:has-text("Message request")', { timeout: 15000 });
  await to.click('.convlist li:has-text("Message request")');
  await to.click('.request button:has-text("Accept")');
  await to.waitForSelector('.composer textarea');
}
/** A drawn picture as an upload, so that every photo differs. */
const pic = async (p, i, w = 900, h = 1200) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: Buffer.from((await p.evaluate(([i, w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, `hsl(${i * 47} 70% 45%)`); sky.addColorStop(1, `hsl(${i * 47 + 60} 80% 75%)`); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(w * (0.25 + (i % 4) * 0.17), h * 0.35, w * 0.1, 0, 7); g.fill();
  for (let k = 0; k < 3; k++) { g.fillStyle = `hsl(${i * 47 + 200} 35% ${40 - k * 12}%)`; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 10) g.lineTo(x, h * (0.6 + k * 0.12) + Math.sin(x / (90 + i * 9) + k * 2 + i) * h * 0.06); g.lineTo(w, h); g.fill(); }
  return c.toDataURL('image/png');
}, [i, w, h])).split(',')[1], 'base64') });
const s = Date.now(), mail = (x) => `g${x}${s}@x.com`;
const idOf = (p) => p.evaluate(() => capetown.me.id);
// Asked from here: waitForFunction takes the promise of an async question for a yes.
const until = async (what, fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return; await A.waitForTimeout(250); } throw new Error(`waited for: ${what}`); };
const own = (p) => p.evaluate(() => capetown.gallery.list.length);
const api = (p, method, path, body) => p.evaluate(async ([m, path, body]) => { const r = await fetch(`http://localhost:8080${path}`, { method: m, headers: { authorization: `Bearer ${capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; }, [method, path, body]);
const profile = async (p, id) => { await p.evaluate(async (id) => { const { openProfile } = await import('/src/ui/profileBus.ts'); openProfile(id); }, id); await p.waitForSelector('.profilecard'); };
const myProfile = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("My Profile")'); await p.waitForSelector('.gallery'); };
const clip = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: readFileSync(new globalThis.URL('./fixtures/clip.mp4', import.meta.url)) };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown' });
await db.connect();
const A = await user(mail('a')), B = await user(mail('b'), { width: 390, height: 844 }), C = await user(mail('c'));
try {
  await chat(B, mail('a'), A);
  const a = await idOf(A);
  const meta = (id) => JSON.parse(readFileSync(`${ATT}/${id}.meta`, 'utf8'));
  const owned = () => readdirSync(ATT).filter((f) => f.endsWith('.meta')).map((f) => { try { return JSON.parse(readFileSync(`${ATT}/${f}`, 'utf8')); } catch { return {}; } }).filter((m) => m.owner === a && m.keep).length;

  // Private: two photos and a video.
  await myProfile(A);
  check('Private is what opens first', (await A.getAttribute('.gallery', 'data-part')) === 'private');
  await A.setInputFiles('input[name=galleryfiles]', [await pic(A, 1), clip, await pic(A, 3)]);
  await A.fill('.postview textarea', 'Morning over the bay');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/add.png` });
  await A.click('button[name=sharephotos]');
  await A.waitForSelector('.postview', { state: 'detached', timeout: 30000 });
  await A.waitForSelector('.gallery .thumb:nth-child(3) img');
  check('two photos and a video, the first one first', (await A.getAttribute('.gallery .thumb', 'aria-label')) === 'Morning over the bay');
  check('the video says how long it is', (await A.textContent('.gallery .thumb:nth-child(2) .thumbdur')) === '0:03');
  const files = await A.evaluate(() => capetown.gallery.list.flatMap((p) => [p.file.id, p.thumb.id]));
  check('the server keeps the files without a deadline, encrypted', files.length === 6 && files.every((id) => meta(id).keep && !meta(id).exp && !/^(ffd8ff|0000)/.test(readFileSync(`${ATT}/${id}`).subarray(0, 3).toString('hex'))));
  check('the place and the notes of the camera are gone from the video', clip.buffer.includes('SecretPlace') && await A.evaluate(async () => { const { downloadAndDecrypt } = await import('/src/lib/attachments.ts'); const t = await (await downloadAndDecrypt(capetown.gallery.list[1].file)).text(); return t.includes('ftyp') && !/SecretPlace|SecretText|53\.5511/.test(t); }));
  // Handmade files: a track of notes such as a GoPro writes, a note deep inside, and files that must be refused.
  const cleaned = await A.evaluate(async (b64) => {
    const { cleanMp4 } = await import('/src/lib/video.ts');
    const raw = () => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const latin = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
    const put = (b, at, t) => { for (let i = 0; i < t.length; i++) b[at + i] = t.charCodeAt(i); return b; };
    const refused = (b) => { try { cleanMp4(b); return false; } catch { return true; } };
    const gps = raw(); put(gps, latin(gps).indexOf('sbtl'), 'meta'); cleanMp4(gps);
    // A note inside the media box of a track: the sound's header box, renamed.
    const s = latin(raw()), deep = raw(), at = s.indexOf('smhd'); put(deep, at, 'udta'); put(deep, at + 4, 'NOTE'); cleanMp4(deep);
    const t = latin(gps), head = t.indexOf('mvhd');
    const mdhd = t.indexOf('mdhd');
    const cut = raw().slice(0, -5), pieces = put(raw(), latin(raw()).indexOf('mvhd'), 'moof');
    return { had: s.includes('SecretText') && s.includes('SecretPlace') && at > 0, deep: !latin(deep).includes('NOTE'), gone: !/SecretText|SecretPlace|53\.5511/.test(t), times: [head, mdhd].every((h) => gps.slice(h + 8, h + 16).every((x) => x === 0)), cut: refused(cut), pieces: refused(pieces), noise: refused(put(raw().fill(7), 4, 'ftyp')) };
  }, clip.buffer.toString('base64'));
  check(`so are notes that run along and the time, and what cannot be read to the end is refused (${JSON.stringify(cleaned)})`, cleaned.had && cleaned.deep && cleaned.gone && cleaned.times && cleaned.cut && cleaned.pieces && cleaned.noise);
  await A.click('.gallery .thumb:nth-child(2)');
  await A.waitForFunction(() => { const v = document.querySelector('.postview video.postimg'); return v && v.readyState >= 2 && v.videoWidth === 360; });
  check('the video plays', true);
  await A.keyboard.press('Escape');

  // Nobody else: not a contact, not somebody who had it from the version before.
  await profile(B, a); await B.waitForTimeout(1500);
  check('a contact sees no gallery', !(await B.$('.profilecard .gallery')) && (await B.evaluate((a) => capetown.galleryVersion(a), a)) === undefined);
  check('and is not sent anything about it', (await A.evaluate(() => Object.keys(capetown.gallery.sent).length)) === 0 && (await api(B, 'GET', `/users/${a}/gallery`)).body.length === 0);
  await B.keyboard.press('Escape');
  // As 1.125 left it: B has the key of the list, and A knows that B has it.
  await A.evaluate(async (b) => { capetown.gallery.sent[b] = capetown.gallery.file.id; }, await idOf(B));
  const listFile = await A.evaluate(() => capetown.gallery.file.id);
  await A.evaluate(() => capetown.shareGallery());
  await until('a new key for the list', async () => !existsSync(`${ATT}/${listFile}`) && (await A.evaluate(() => Object.keys(capetown.gallery.sent).length)) === 0);
  check('who had the list of 1.125 is told it is over, and the list gets a new key', true);

  // Caption and delete.
  await A.click('.gallery .thumb');
  await A.click('button[name=editcaption]');
  await A.fill('.postview textarea', 'Evening over the bay');
  await A.click('.postview form button:has-text("Save")');
  await A.waitForSelector('.postcaption:has-text("Evening")');
  await A.click('button[name=deletephoto]');
  await A.waitForSelector('.postcount:has-text("1 of 2")');
  await A.click('.postview button[aria-label=Close]');
  await until('the files to go', async () => !existsSync(`${ATT}/${files[0]}`) && !existsSync(`${ATT}/${files[1]}`));
  check('a deleted photo leaves the server, the others stay', existsSync(`${ATT}/${files[2]}`));

  // A second device: gets the private part, and both add one while the other does not know.
  const A2 = await open();
  await A2.fill('input[type=email]', mail('a')); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await until('the photos on the new device', async () => (await own(A2)) === 2);
  const add = (p, n) => p.evaluate(async (n) => { const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'); g.fillStyle = `hsl(${n * 99} 80% 50%)`; g.fillRect(0, 0, 300, 300); const f = new File([await new Promise((r) => c.toBlob(r, 'image/jpeg'))], 'x.jpg', { type: 'image/jpeg' }); await capetown.addGalleryPhotos([{ full: f, thumb: f, caption: `both ${n}` }]); }, n);
  await Promise.all([add(A, 1), add(A2, 2)]);
  await until('four on both', async () => (await own(A)) === 4 && (await own(A2)) === 4);
  check('added on two devices at once, all are kept', true);
  await A2.evaluate(() => capetown.deleteGalleryPhoto(capetown.gallery.list[0].id));
  await until('three on both', async () => (await own(A)) === 3 && (await own(A2)) === 3);
  await A.waitForTimeout(2500);
  check('deleted on one device, it stays deleted', (await own(A)) === 3 && (await own(A2)) === 3);
  check(`no file is left over on the server (${owned()})`, owned() === 3 * 2 + 1);

  // Public. While the profile is private: only people with a chat in common.
  if (!(await A.$('.gallery'))) await myProfile(A);
  await A.click('button[name=part-public]');
  await A.waitForSelector('.gallery[data-part=public][data-gallery="0"]');
  check('the note says who sees it and that it is not end-to-end encrypted', /a chat you have not answered/.test(await A.textContent('.gallery')) && /not end-to-end encrypted/.test(await A.textContent('.gallery')));
  await A.setInputFiles('input[name=galleryfiles]', [await pic(A, 5), clip]);
  await A.fill('.postview textarea', 'For everyone');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/add-public.png` });
  await A.click('button[name=sharephotos]');
  await A.waitForSelector('.postview', { state: 'detached', timeout: 30000 });
  await A.waitForSelector('.gallery[data-gallery="2"] .thumb:nth-child(2) img');
  const list = (p) => api(p, 'GET', `/users/${a}/gallery`).then((r) => r.body.length);
  check('a private profile: seen by who shares a chat, not by a stranger', (await list(B)) === 2 && (await list(C)) === 0);
  // C writes to A, unanswered; then the same as if it were a channel both are in.
  await C.evaluate((a) => capetown.createConversation('direct', [a]), a);
  check('somebody who opened a chat sees it, as the note says', (await list(C)) === 2);
  const common = (await db.query('SELECT x.conversation_id AS id FROM conversation_devices x JOIN conversation_devices y ON y.conversation_id=x.conversation_id WHERE x.user_id=$1 AND y.user_id=$2 LIMIT 1', [a, await idOf(C)])).rows[0].id;
  await db.query('UPDATE conversations SET channel=true WHERE id=$1', [common]);
  check('a channel in common does not count', (await list(C)) === 0);
  await db.query('UPDATE conversations SET channel=false WHERE id=$1', [common]);
  await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [a, `ga${s}`]);
  check('a public profile: seen by every account', (await list(C)) === 2);
  check('but by nobody without one', await C.evaluate(async (a) => (await fetch(`http://localhost:8080/users/${a}/gallery`)).status, a) === 401);
  await profile(B, a);
  await B.waitForSelector('.profilecard .gallery[data-part=public] .thumb:nth-child(2) img', { timeout: 15000 });
  check('nothing to add or change on somebody else\'s profile', !(await B.$('.profilecard button[name=addphotos]')) && !(await B.$('.profilecard .galleryparts')));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/public-phone.png` });
  await B.click('.gallery .thumb');
  await B.waitForSelector('.postview .postimg');
  check('the caption arrives', (await B.textContent('.postcaption')) === 'For everyone');
  check('only the owner can delete, move or share it', !(await B.$('button[name=deletephoto], button[name=movephoto], button[name=sharephoto]')));
  check('the photo fits the screen', await B.$eval('.postview .postimg', (e) => { const r = e.getBoundingClientRect(); return r.width > 200 && r.right <= innerWidth + 1 && r.bottom <= innerHeight; }));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/photo-phone.png` });
  const pub = (await api(B, 'GET', `/users/${a}/gallery`)).body;
  check('the server refuses the same from another account', (await api(B, 'DELETE', `/me/gallery/${pub[0].id}`)).status === 404 && (await api(B, 'POST', `/me/gallery/${pub[0].id}`, { caption: 'x' })).status === 404 && (await api(B, 'POST', '/me/gallery', { file: pub[0].file, thumb: pub[0].thumb })).status === 400);

  // A report, and a moderator takes the photo down.
  await B.click('button[name=reportphoto]');
  await B.waitForSelector('.reportform');
  await B.check('.reportform input[value=spam]');
  await B.click('button[name=sendreport]'); await B.waitForSelector('button[name=reportdone]'); await B.click('button[name=reportdone]');
  const rep = (await db.query('SELECT id, media, evidence FROM reports WHERE target=$1', [a])).rows;
  check('the report names the photo', rep.length === 1 && rep[0].media === pub[0].id && !rep[0].evidence);
  const M = await user(mail('m'));
  const cdp = await M.context().newCDPSession(M); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await db.query("UPDATE users SET username=$2, role='moderator' WHERE id=$1", [await idOf(M), `gm${s}`]);
  const settings = async () => { await M.click('button[title="Menu"]'); await M.click('.menu button:has-text("Settings")'); await M.waitForSelector('.settings'); };
  await settings();
  await M.click('.settings .rowbtn:has-text("Privacy and Security")'); await M.click('.settings .rowbtn:has-text("Passkeys")');
  await M.fill('input[name=passkeyname]', 'Test key'); await M.click('.passkeys button:has-text("Add a passkey")');
  await M.click('.modal.confirm button:has-text("Continue")'); await M.waitForSelector('.codelist', { timeout: 15000 });
  await M.click('.modal.codes button:has-text("I saved them")'); await M.waitForSelector('.passkey:has-text("Test key")');
  await M.reload(); await M.waitForSelector('.sidebar');
  await settings(); await M.click('.settings .rowbtn:has-text("Moderation")');
  const box = `.modcase[data-target="${a}"] [data-modmedia="${pub[0].id}"]`;
  await M.waitForSelector(box, { timeout: 15000 });
  check('the moderator is not shown it before asking', !(await M.$(`${box} img`)));
  await M.click(`${box} button[name=showmedia]`); await M.waitForSelector(`${box} img.postimg`);
  if (SHOTS) await M.screenshot({ path: `${SHOTS}/moderation.png` });
  await M.click(`${box} button[name=removemedia]`);
  await M.waitForSelector(box, { state: 'detached' });
  check('taken down: gone for others, files deleted', (await list(B)) === 1 && !existsSync(`${ATT}/${pub[0].file.id}`) && !existsSync(`${ATT}/${pub[0].thumb.id}`));
  await A.click('button[name=part-private]'); await A.click('button[name=part-public]');
  await A.waitForSelector(`[data-removed="${pub[0].id}"]:has-text("moderator removed")`);
  check('the owner is told', true);
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/removed.png` });
  await A.click(`[data-removed="${pub[0].id}"] button`); await A.waitForSelector('[data-removed]', { state: 'detached' });

  // From Public to Private and back: new files with new keys, the old ones are deleted.
  await A.click('.gallery .thumb'); await A.click('button[name=movephoto]');
  await A.waitForSelector('.postview', { state: 'detached', timeout: 20000 });
  check('made private: gone for others, files and keys are new', (await list(B)) === 0 && (await own(A)) === 4 && !existsSync(`${ATT}/${pub[1].file.id}`) && !(await A.evaluate((k) => capetown.gallery.list.some((p) => p.file.key === k), pub[1].file.key)));
  await A.click('button[name=part-private]'); await A.waitForSelector('.gallery[data-gallery="4"]');
  await A.evaluate(() => { window.movedId = capetown.gallery.list.find((p) => p.dur).id; });
  await A.click('.gallery .thumb:has(.thumbdur)'); await A.click('button[name=movephoto]');
  await until('one private less', async () => (await own(A)) === 3 && (await list(B)) === 1);
  check('made public again', (await own(A2)) === 3 || (await A2.waitForTimeout(3000), (await own(A2)) === 3));
  await A.keyboard.press('Escape');

  // More than nine: the rest behind Show all. After a restart they are still there.
  const rest = []; for (let i = 4; i < 12; i++) rest.push(await pic(A, i));
  await A.setInputFiles('input[name=galleryfiles]', rest);
  await A.click('button[name=sharephotos]');
  await A.waitForSelector('.postview', { state: 'detached', timeout: 60000 });
  await A.waitForSelector('button[name=allphotos]');
  check('nine first', (await A.$$('.gallery .thumb')).length === 9);
  await A.waitForSelector('.gallery .thumb:nth-child(9) img');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/my-profile.png` });
  await A.click('button[name=allphotos]');
  check('then all', (await A.$$('.gallery .thumb')).length === 11);
  await A.reload(); await A.waitForSelector('.sidebar');
  check('still there after a restart', (await own(A)) === 11);
  // Last, because the owner's own app shows only the notice from here on.
  await db.query("UPDATE users SET suspended_until=now() + interval '1 day' WHERE id=$1", [a]);
  check('nobody sees the public part while the owner is suspended', (await list(C)) === 0);
  console.log(ok ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n').slice(0, 3).join(' | '), e.stack.split('\n').find((l) => l.includes('gallery.mjs')));
  for (const [n, p] of [['a', A], ['b', B], ['c', C]]) await p.screenshot({ path: `/tmp/e2e/gallery-${n}.png` });
}
console.log('errors', errors);
await b.close(); await db.end();
