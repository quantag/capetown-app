// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The city of apps in the messenger: signed-in people see each other walk. A name stands over a figure only for a
// public profile; somebody who walks unseen is seen by nobody; two people of whom one blocked the other never share
// a room. Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { backToChats, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/city/';
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no such folder on this machine */ }
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (name, size = { width: 1100, height: 760 }) => {
  const p = await (await b.newContext({ viewport: size })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
};
const until = (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const enter = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=city-enter]'); return until(p, () => document.querySelector('.city')?.dataset.city === 'ready' && !!document.querySelector('button[name=cityseen]'), null, 60000); };
const seen = (p) => p.evaluate(() => document.querySelector('button[name=cityseen]')?.dataset.seen);
const others = (p, n, ms) => until(p, (k) => document.querySelector('button[name=cityseen]')?.dataset.others === String(k), n, ms);
const names = (p) => p.evaluate(() => (window.__cityPeople ?? []).map((x) => x.name).sort().join(','));
const idOf = (p) => p.evaluate(() => window.capetown.me.id);
// The pass this page entered with last.
const passOf = (p) => p.evaluate(() => { const g = JSON.parse(atob(window.__cityPass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return { room: g.video.room, grant: g.video, id: g.sub, name: g.name ?? '', meta: g.metadata ?? '' }; });
try {
  const A = await mk('cya'), B = await mk('cyb'), nick = `Anna${s % 1e7}`, shy = `Shy${s % 1e7}`;
  await A.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, nick);
  await B.evaluate(async (n) => { await capetown.setUsername(n); }, shy);
  // A has a photo, and makes a person in 3D on the profile.
  await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.fillRect(20, 20, 24, 24); await window.capetown.setAvatar(c.toDataURL('image/jpeg')); });
  await settingsPage(A, 'My Profile');
  await A.click('button[name=figure-edit]');
  check('the editor of the 3D person opens from My Profile and draws it', await until(A, () => !!document.querySelector('.modal.figed canvas')?.dataset.look));
  check('nothing to save before a choice', await A.isDisabled('button[name=figure-save]'));
  await A.click('button[name=figure-hat][value="4"]'); await A.click('button[name=figure-hatColour][value="1"]'); await A.click('button[name=figure-top][value="1"]'); await A.click('button[name=figure-topColour][value="4"]'); await A.click('button[name=figure-glasses][value="2"]'); await A.click('button[name=figure-hair][value="3"]');
  const word = await A.getAttribute('.modal.figed', 'data-figure');
  check('the figure follows the choices', /^[0-9a-z]{14}$/.test(word) && await until(A, (w) => document.querySelector('.modal.figed canvas')?.dataset.look === w, word));
  await A.waitForTimeout(500); await A.screenshot({ path: `${SHOTS}figure-editor.png` }).catch(() => {});
  await A.click('button[name=figure-save]'); await A.waitForSelector('.modal.figed', { state: 'detached' });
  const lookOf = (p, n) => p.evaluate(async (n) => { const { API_URL } = await import('/src/lib/apiUrl.ts'); const r = await fetch(`${API_URL}/looks/${n}`, { credentials: 'omit' }); return r.ok ? r.json() : r.status; }, n);
  const shownA = await lookOf(A, nick);
  check('Save keeps it with the settings and puts it on the public page, with the photo', await A.evaluate((w) => localStorage.getItem('capetown.figure') === w, word) && shownA.figure === word && /^data:image\//.test(shownA.picture ?? ''));
  // B makes one too, but B's profile is private: nothing of it is on the server.
  await B.evaluate(() => localStorage.setItem('capetown.figure', '21345678901234'.slice(0, 14)));
  check('a private profile shows no figure and no photo', (await lookOf(B, shy)) === 404);
  await A.click('.settings button[aria-label="Back"]', { timeout: 3000 }).catch(() => {}); await backToChats(A).catch(() => {});
  check('the server says that it has the city', await A.evaluate(() => window.capetown.config.city === true));
  check('A walks into the city from Apps', await enter(A));
  check('A is told once how others see them, with the name', await until(A, (n) => new RegExp(`see you as\\s*@${n}`).test(document.querySelector('[data-told]')?.textContent ?? '') && !!document.querySelector('button[name=cityunseen]'), nick));
  check('the notice does not stand in the way: A walks behind it', await A.evaluate(async () => { const c = window.__city, from = c.where(); c.stick(-1, 0); await new Promise((r) => setTimeout(r, 1200)); c.stick(0, 0); const to = c.where(); return Math.hypot(to.x - from.x, to.z - from.z) > 0.5 && !!document.querySelector('[data-told]'); }));
  check('A is seen under the public name', (await seen(A)) === `@${nick}`);
  await A.click('button[name=citytold]');
  check('OK puts the notice away for good', !(await A.$('[data-told]')) && await A.evaluate(() => localStorage.getItem('capetown.city.told') === '1'));
  check('B walks in too', await enter(B));
  check('B, whose profile is private, is told: a figure with no name', await until(B, () => /figure with no name/.test(document.querySelector('[data-told]')?.textContent ?? '')) && (await seen(B)) === 'no name');
  check('A sees one other', await others(A, 1));
  check('B sees one other', await others(B, 1));
  check('B sees A with the name, A sees B with none', (await names(B)) === `@${nick}` && (await names(A)) === '');
  check('B sees A as the person A made, with the photo beside the name', await until(B, ([n, w]) => { const l = window.__city.looks()[n]; return !!l && l.look === w && l.photo; }, [`@${nick}`, word]));
  check('A sees B as some figure: nothing of B is asked from the server', await A.evaluate(() => Object.keys(window.__city.looks()).length === 0) && (await lookOf(B, shy)) === 404);
  // A walks; B sees the figure where A stands.
  await A.evaluate(async () => { const c = window.__city; c.stick(1, 0.6); await new Promise((r) => setTimeout(r, 1500)); c.stick(0, 0); });
  const at = await A.evaluate(() => { const w = window.__city.where(); return [w.x, w.z]; });
  check('B sees A where A stands', await until(B, ([x, z]) => { const p = (window.__cityPeople ?? [])[0]; return !!p && Math.hypot(p.x - x, p.z - z) < 0.3; }, at));
  await B.evaluate(() => window.__city.frame?.()); await B.screenshot({ path: `${SHOTS}people-b.png` }).catch(() => {});
  // Walk unseen: nobody sees B any more, and B still sees A.
  const first = await passOf(B);
  await B.click('button[name=cityunseen]');
  check('B walks unseen', await until(B, () => document.querySelector('button[name=cityseen]')?.dataset.seen === 'unseen'));
  check('A sees nobody now', await others(A, 0));
  check('B still sees A', await others(B, 1));
  check('the choice is kept and synced like other settings', await B.evaluate(() => localStorage.getItem('capetown.city.unseen') === '1'));
  await B.click('button[name=cityseen]');
  check('B is seen again', await others(A, 1) && (await seen(B)) === 'no name');
  const pass = await passOf(A), hidden = await passOf(B);
  check('the pass is for places alone, with a name nobody can change', pass.grant.canPublish === false && pass.grant.canPublishData === true && pass.grant.canUpdateOwnMetadata === false && !pass.grant.hidden && /^city\.\d+$/.test(pass.room) && /^city-[A-Za-z0-9_-]{16}$/.test(pass.id) && pass.name === `@${nick}` && pass.meta === '');
  check('every pass has a new id, and B\'s carries no name', hidden.id !== first.id && hidden.name === '' && first.name === '' && hidden.room === pass.room);
  // A blocks B: the server learns only that A keeps that chat quiet, and never seats the two in one room.
  await A.click('button[name=cityleave]'); await B.click('button[name=cityleave]');
  const [a, bb] = [await idOf(A), await idOf(B)];
  const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
  await A.click('button[name=folderback]').catch(() => {});
  await A.evaluate(async (who) => { const c = await capetown.createConversation('direct', [who]); await capetown.block(who); return c; }, bb).catch((e) => console.log('  block:', e.message));
  let q = 0; for (let i = 0; i < 30 && !q; i++) { q = Number((await db.query('SELECT count(*) AS n FROM quiet_chats WHERE user_id=$1', [a])).rows[0].n); if (!q) await A.waitForTimeout(500); }
  check('the server knows the quiet chat', q === 1);
  const enterAgain = async (p) => { await p.click('button[name=city-enter]'); return until(p, () => !!document.querySelector('button[name=cityseen]'), null, 60000); };
  // A profile that is public but hidden from Browse gets no name.
  await db.query('UPDATE users SET unlisted=true WHERE id=$1', [a]);
  check('a public profile that is hidden from Browse gets no name', await enterAgain(A) && (await seen(A)) === 'no name' && (await passOf(A)).name === '');
  await db.query('UPDATE users SET unlisted=false WHERE id=$1', [a]);
  await A.click('button[name=cityleave]');
  check('both walk in again', await enterAgain(A) && await enterAgain(B));
  await A.waitForTimeout(6000);
  check('they do not see each other', (await seen(A)) === `@${nick}` && await others(A, 0, 3000) && await others(B, 0, 3000));
  const C = await mk('cyc');
  check('a third person walks in and meets one of them', await enter(C) && await others(C, 1));
  await A.evaluate(() => window.__city.frame?.()); await A.screenshot({ path: `${SHOTS}people-a.png` }).catch(() => {});
  check('A and B have passes for different rooms', (await passOf(A)).room !== (await passOf(B)).room);
  await db.end();
  check('no page errors', errors.length === 0); if (errors.length) console.log(errors);
} catch (e) { console.log('FAIL', e.message); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
