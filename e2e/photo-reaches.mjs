// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The picture of somebody's sign-in account becomes their encrypted photo and reaches the people they chat with:
// also where the server keeps that picture to itself, from a linked device when the first one is gone, and to
// somebody who started over on a new device. As on the site, the page may show pictures from there but not fetch them.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const sql = (q) => execSync(`sudo -u postgres psql -d capetown -tAc "${q}"`).toString().trim();
const errors = [];
const s = Date.now(), mail = (x) => `pr${x}${s}@x.com`;
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const until = async (f, ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const PIC = 'https://lh3.googleusercontent.com/a/e2e-picture=s96-c';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let away = false, fetched = 0;
const ctx = async () => {
  const c = await b.newContext({ viewport: { width: 1000, height: 760 } });
  await c.route('https://lh3.googleusercontent.com/**', (r) => {
    if (r.request().resourceType() !== 'image') { fetched++; return r.abort(); }
    return away ? r.abort() : r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png });
  });
  return c;
};
const sign = async (m) => { const p = await (await ctx()).newPage(); p.on('pageerror', (e) => { if (e.message !== 'gis is not defined') errors.push(e.message); }); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', m); await p.click('.devlogin button:has-text("Sign in")'); return p; };
const inside = async (p) => { await p.waitForSelector('.sidebar, .welcome', { timeout: 30000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const start = async (p, m) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', m); await p.click('.modal button:has-text("Start")'); await p.waitForSelector('.chathead', { timeout: 30000 }); };
const id = (p) => p.evaluate(() => window.capetown.me.id);
const picture = (p, on = true) => p.evaluate(async (go) => { const e = window.capetown; await e.refreshMe(); e.googlePhotoAt = 0; if (go) await e.sync(); }, on);
const has = (p, who) => p.evaluate((u) => /^data:image\/jpeg/.test(window.capetown.avatarOf(u) ?? ''), who);
const v = (p) => p.evaluate(() => window.capetown.profile.v);
try {
  const [A, B, D, C] = await Promise.all(['a', 'b', 'd', 'c'].map(async (x) => inside(await sign(mail(x)))));
  const a = await id(A), d = await id(D);

  // The photo is for contacts only: the server gives the picture to nobody, the app has to send it.
  await A.evaluate(() => window.capetown.setPrivacy({ ...window.capetown.privacy, photo: 'contacts' }));
  await start(A, mail('b'));
  sql(`UPDATE users SET picture='${PIC}' WHERE id IN ('${a}','${d}')`);
  await picture(A);
  check('the picture reaches the other side, encrypted', await until(() => has(B, a)));
  check('and is on the screen', await until(async () => (await B.locator('.convlist li.swiperow img.avatar').count()) > 0));

  // B loses the device and starts over: the same person, with nothing of A's.
  const B2 = await sign(mail('b'));
  await B2.click('button:has-text("I lost my other devices")', { timeout: 20000 });
  await B2.click('button:has-text("Start a new identity")');
  await B2.waitForSelector('button:has-text("Start a new identity"):not([disabled])', { timeout: 90000 });
  if (await B2.$('h2:has-text("New identity requested")')) await B2.click('button:has-text("Start a new identity")');
  await inside(B2);
  await A.evaluate(() => window.capetown.reconcileAll().then(() => window.capetown.sync())); // as A's app does whenever it is opened
  check('somebody who started over on a new device gets it again', await until(() => has(B2, a), 40000));

  // D's first device never got the picture and is gone. The linked one takes it, unless a photo was chosen or hidden.
  away = true; await picture(D);
  await start(D, mail('a'));
  const D2 = await sign(mail('d'));
  await D2.click('text=Link to my other device');
  const code = (await D2.textContent('.linkcode', { timeout: 15000 })).trim();
  await D.waitForSelector('.modal.approve', { timeout: 15000 }); await D.fill('.modal.approve input', code); await D.click('.modal.approve button:has-text("Approve")');
  await inside(D2);
  sql(`UPDATE users SET picture='${PIC}' WHERE id='${d}'`); // the test's sign-in has none and wrote that down
  await until(() => D2.evaluate(() => [...window.capetown.conversations.values()].some((c) => c.kind === 'direct')));
  check('no photo while the picture cannot be loaded', (await v(D)) === 0 && (await v(D2)) === 0);
  away = false;
  sql(`UPDATE users SET custom_avatar=true WHERE id='${d}'`);
  await picture(D2); await D2.waitForTimeout(1500);
  check('a linked device leaves a photo chosen or hidden elsewhere alone', (await v(D2)) === 0 && !(await has(A, d)));
  await D2.reload(); await inside(D2); await D2.waitForTimeout(1000);
  check('and does not tell the server that there is none', sql(`SELECT custom_avatar FROM users WHERE id='${d}'`) === 't');
  sql(`UPDATE users SET custom_avatar=false WHERE id='${d}'`);
  await picture(D2);
  check('a linked device sends the picture when no photo was ever chosen', await until(() => has(A, d)));
  check('the first device takes it over', await until(async () => (await v(D)) > 0));

  // A linked device that did not know: D removed the photo and wrote About, D2 still tells everybody the old one.
  const old = await D2.evaluate(() => ({ avatar: window.capetown.profile.avatar, v: 1 }));
  await D.evaluate(async () => { await window.capetown.setAvatar(null); await window.capetown.setAbout('my line', null); });
  await until(() => D2.evaluate(() => window.capetown.profile.about === 'my line'));
  await D2.evaluate(async (o) => { const e = window.capetown; e.profile = o; await e.profileChanged(); }, old);
  check('a removed photo stays removed and About stays, on my devices', await until(() => D2.evaluate(() => { const p = window.capetown.profile; return p.about === 'my line' && !p.avatar; })) && await D.evaluate(() => window.capetown.profile.about === 'my line' && !window.capetown.profile.avatar));
  check('and for the people I chat with', await until(async () => !(await has(A, d)) && (await A.evaluate((u) => window.capetown.aboutOf(u), d)) === 'my line'));
  check('the server gives the sign-in picture to nobody after that', sql(`SELECT custom_avatar FROM users WHERE id='${d}'`) === 't');
  await picture(D2); await D2.waitForTimeout(1000);
  check('the picture does not come back by itself', !(await has(D2, d)) && !(await has(A, d)));

  // A was blocked and not told yet when the old profile comes in: what A has is still taken back.
  await D.evaluate((u) => { const e = window.capetown, send = e.sendWire.bind(e); e.blocked.add(u); window.sent = []; e.sendWire = (id, w, ...more) => { if (w.t === 'profile' && e.conversations.get(id).kind === 'direct') window.sent.push(w); return send(id, w, ...more); }; }, a);
  await D2.evaluate(async (o) => { const e = window.capetown; e.profile = o; await e.syncProfile(); }, old);
  check('a withdrawal still owed is sent', await until(() => D.evaluate(() => window.sent.length > 0 && window.sent.every((w) => w.avatar === null && w.about === null))));

  // Started over: the device has the identity key and no profile, the server knows of a chosen photo.
  const c = await id(C);
  sql(`UPDATE users SET picture='${PIC}', custom_avatar=true WHERE id='${c}'`);
  await picture(C); await C.evaluate(() => window.capetown.setPublic(true)); await C.waitForTimeout(1000);
  check('a device that started over leaves the chosen photo alone and reports nothing', (await v(C)) === 0 && sql(`SELECT custom_avatar FROM users WHERE id='${c}'`) === 't');
  check('and its owner sees the letter others see', await C.evaluate((u) => window.capetown.avatarOf(u) === undefined && window.capetown.canUseGooglePhoto, c));
  // About written before the picture was copied does not stand in its way.
  sql(`UPDATE users SET custom_avatar=false WHERE id='${c}'`);
  await C.evaluate(() => window.capetown.setAbout('first words', null));
  await start(C, mail('a')); await picture(C);
  check('About first, the picture after it', await until(async () => (await has(A, c)) && (await A.evaluate((u) => window.capetown.aboutOf(u), c)) === 'first words'));
  // The same from an older version, which did not note why there is no photo: only the owner's press sends it.
  await C.evaluate(async () => { const e = window.capetown; e.profile = { avatar: null, about: 'first words', v: Date.now() }; await e.profileChanged(); });
  check('others see no photo', await until(async () => !(await has(A, c))));
  await picture(C); await C.waitForTimeout(1000);
  check('and neither do I', await C.evaluate((u) => window.capetown.avatarOf(u) === undefined, c));
  await settingsPage(C, 'My Profile'); await C.click('.settings button:has-text("Use My Sign-in Photo")');
  check('one press sends it', await until(() => has(A, c)));
  check('never asked for with fetch', fetched === 0);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors', errors);
await b.close();
if (!ok) { console.log('FAIL'); process.exit(1); }
