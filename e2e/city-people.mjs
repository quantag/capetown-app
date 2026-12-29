// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The city of apps in the messenger: signed-in people see each other walk. A name stands over a figure only for a
// public profile; somebody who hides from the others is seen by none of them; two people of whom one blocked the other never share
// a room. An administrator walks with an aura and sees everybody: the people of every room, visitors with no account,
// and as shadows those who hid; nobody else gets any of that. Needs the API, the web app and LiveKit.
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
const check = (name, v, more = '') => { console.log(`${name}:`, v, v ? '' : more); if (!v) ok = false; };
const s = Date.now();
const mk = async (name, size = { width: 1100, height: 760 }) => {
  const p = await (await b.newContext({ viewport: size })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
};
const until = (p, fn, arg, ms = 60000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const enter = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=city-enter]'); return until(p, () => document.querySelector('.city')?.dataset.city === 'ready' && !!document.querySelector('button[name=cityseen]'), null, 150000); };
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
  const sign = () => A.getAttribute('.modal.figed', 'data-figure').then((w) => w[0]);
  await A.click('button[name=figure-body][value="1"]'); const woman = await sign(); await A.click('button[name=figure-beard][value="1"]'); await A.click('button[name=figure-bottom][value="0"]');
  check('the body is chosen, and a beard or trousers do not change it', woman === '7' && (await sign()) === '7'); await A.click('button[name=figure-beard][value="0"]');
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
  check('the button says from whom one hides', (await B.textContent('button[name=cityunseen]')) === 'Hide from others');
  // Whoever has not agreed yet to be seen by visitors sits in another room than visitors do.
  await B.click('button[name=citytold]');
  check('A sees one other', await others(A, 1));
  check('B sees one other', await others(B, 1));
  check('B sees A with the name, A sees B with none', (await names(B)) === `@${nick}` && (await names(A)) === '');
  check('B sees A as the person A made, with the photo beside the name', await until(B, ([n, w]) => { const l = window.__city.looks()[n]; return !!l && l.look === w && l.photo; }, [`@${nick}`, word]));
  check('A sees B as some figure: nothing of B is asked from the server', await A.evaluate(() => Object.keys(window.__city.looks()).length === 0) && (await lookOf(B, shy)) === 404);
  // A changes the figure while both are here (as it comes from another device of A's): B sees the new one, and the server has it.
  const other = `3${word.slice(1)}`; await A.evaluate((w) => { localStorage.setItem('capetown.figure', w); dispatchEvent(new Event('capetown-figure')); }, other);
  check('a figure that changes while one is in the village changes for the others too', await until(B, ([n, w]) => window.__city.looks()[n]?.look === w, [`@${nick}`, other]) && (await lookOf(A, nick)).figure === other && await others(B, 1));
  // A device that never heard of the figure takes it from A's page and does not write the standard one over it.
  await A.click('button[name=cityleave]'); await A.evaluate(() => localStorage.removeItem('capetown.figure')); await A.click('button[name=city-enter]');
  check('a device with no choice of its own takes the figure of the page', await until(A, (w) => localStorage.getItem('capetown.figure') === w, other, 150000) && (await lookOf(A, nick)).figure === other && await others(A, 1) && await others(B, 1));
  // A and D step to the side and turn nothing; the arrows turn.
  const press = async (p, key) => { const spot = () => p.evaluate(() => window.__city.where()), from = await spot(); await p.keyboard.down(key); await p.waitForTimeout(900); await p.keyboard.up(key); await p.waitForTimeout(200); const to = await spot(); return { turned: Math.abs(to.yaw - from.yaw), right: (to.x - from.x) * Math.cos(from.yaw) - (to.z - from.z) * Math.sin(from.yaw) }; };
  const goD = await press(A, 'KeyD'), goA = await press(A, 'KeyA'), goL = await press(A, 'ArrowLeft');
  check('D steps to the right and A to the left, with no turn; the left arrow turns', goD.right > 0.5 && goA.right < -0.5 && goD.turned < 0.001 && goA.turned < 0.001 && goL.turned > 0.3 && Math.abs(goL.right) < 0.05, JSON.stringify({ goD, goA, goL }));
  // A walks; B sees the figure where A stands.
  await A.evaluate(async () => { const c = window.__city; c.stick(1, 0.6); await new Promise((r) => setTimeout(r, 1500)); c.stick(0, 0); });
  const at = await A.evaluate(() => { const w = window.__city.where(); return [w.x, w.z]; });
  check('B sees A where A stands', await until(B, ([x, z]) => { const p = (window.__cityPeople ?? [])[0]; return !!p && Math.hypot(p.x - x, p.z - z) < 0.3; }, at));
  // The map shows everybody, each where they are.
  const onMap = (p) => p.$$eval('[data-map] [data-person]', (l) => l.map((x) => ({ who: x.dataset.person, x: Number(x.getAttribute('cx')), z: Number(x.getAttribute('cy')) })));
  await B.click('button[name=citymap]'); const drawn = await onMap(B);
  check('the map shows A by name where A stands, and says it in words', drawn.length === 1 && drawn[0].who === `@${nick}` && Math.hypot(drawn[0].x - at[0], drawn[0].z - at[1]) < 0.3 && /\b(at|on|near) /.test(await B.textContent(`[data-who="@${nick}"]`)), JSON.stringify(drawn));
  await B.click('button[name=citymapclose]'); await A.click('button[name=citymap]');
  check('and to A it shows B with no name', (await onMap(A)).map((x) => x.who).join() === '-' && /1 with no name/.test(await A.textContent('[data-map]')));
  // B goes through the portal: gone from the village and its map, but A reads where B is; there they meet again.
  const cross = (p, where) => p.evaluate(() => window.__city.walk(window.__city.portalAt().x, window.__city.portalAt().z)).then(() => until(p, (w) => document.querySelector('.city')?.dataset.where === w, where, 90000));
  check('walking into the ring leads through it', await cross(B, 'planet'));
  check('A reads that somebody is on the other planet, and the map shows nobody', await until(A, () => window.__cityPeople?.[0]?.planet === 1 && !document.querySelector('[data-map] [data-person]') && /1 with no name/.test(document.querySelector('[data-map]')?.textContent ?? '')));
  await A.click('button[name=citymapclose]'); check('A comes there too', await cross(A, 'planet'));
  check('and sees B there', await until(A, () => window.__cityPeople?.[0]?.planet === 1 && window.__city.seenHere() === 1) && await until(B, () => window.__city.seenHere() === 1));
  for (const p of [A, B]) await p.click('button[name=cityback]');
  check('both come back', await until(A, () => document.querySelector('.city')?.dataset.where === 'village') && await until(B, () => document.querySelector('.city')?.dataset.where === 'village') && await until(A, () => window.__cityPeople?.[0]?.planet === undefined));
  await A.click('button[name=citymap]');
  await B.evaluate(() => window.__city.frame?.()); await B.screenshot({ path: `${SHOTS}people-b.png` }).catch(() => {});
  // Hide from others: they do not see B any more, and B still sees A.
  const first = await passOf(B);
  const posted = []; B.on('request', (q) => { if (/\/city\/ghost$/.test(q.url())) posted.push({ body: q.postData() ?? '', auth: q.headers().authorization }); });
  await B.click('button[name=cityseen]');
  check('B is hidden from others', await until(B, () => document.querySelector('button[name=cityseen]')?.dataset.seen === 'unseen'));
  check('A sees nobody now', await others(A, 0));
  check('who hid is on nobody\'s map', await until(A, () => !!document.querySelector('[data-map]') && !document.querySelector('[data-map] [data-person]'))); await A.click('button[name=citymapclose]');
  check('B still sees A', await others(B, 1));
  check('the choice is kept and synced like other settings', await B.evaluate(() => localStorage.getItem('capetown.city.unseen') === '1'));
  await B.waitForTimeout(2500);
  check('B\'s place goes out as a shadow, without the session and without the seat', posted.length > 0 && posted.every((x) => /^[A-Za-z0-9_-]{16}\.[A-Za-z0-9+/]{8}\.s$/.test(x.body) && !x.auth) && !posted.some((x) => x.body.includes(first.id.slice(5))), JSON.stringify(posted[0]));
  check('the button says so, and nothing more', /^Hidden from others/.test(await B.textContent('button[name=cityseen]')));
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
  const enterAgain = async (p) => { await p.click('button[name=city-enter]'); return until(p, () => !!document.querySelector('button[name=cityseen]'), null, 150000); };
  // A profile that is public but hidden from Browse gets no name.
  await db.query('UPDATE users SET unlisted=true WHERE id=$1', [a]);
  check('a public profile that is hidden from Browse gets no name', await enterAgain(A) && (await seen(A)) === 'no name' && (await passOf(A)).name === '');
  await db.query('UPDATE users SET unlisted=false WHERE id=$1', [a]);
  await A.click('button[name=cityleave]');
  check('both walk in again', await enterAgain(A) && await enterAgain(B));
  await A.waitForTimeout(6000);
  check('they do not see each other', (await seen(A)) === `@${nick}` && await others(A, 0, 3000) && await others(B, 0, 3000));
  const C = await mk('cyc');
  check('a third person walks in and meets one of them', await enter(C) && (await C.click('button[name=citytold]'), await others(C, 1)));
  await A.evaluate(() => window.__city.frame?.()); await A.screenshot({ path: `${SHOTS}people-a.png` }).catch(() => {});
  check('A and B have passes for different rooms', (await passOf(A)).room !== (await passOf(B)).room);

  // ---------- an administrator ----------
  const D = await mk('cyd'), d = await idOf(D), boss = `Boss${s % 1e7}`;
  await D.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, boss);
  // Answers as the page's own account: status and body.
  const ask = (p, method, path, body) => p.evaluate(async ([method, path, body]) => { const { api } = await import('/src/lib/api.ts'); try { return { status: 200, body: await api(method, path, body) }; } catch (e) { return { status: e.status, body: null }; } }, [method, path, body]);
  check('who is no administrator gets neither the places nor the other rooms', (await ask(C, 'GET', '/city/ghosts')).status === 403 && (await ask(C, 'POST', '/city/rooms', { seat: 'A'.repeat(16) })).status === 403);
  await db.query("UPDATE users SET role='admin' WHERE id=$1", [d]);
  check('the role alone is not enough: it counts with a passkey', (await ask(D, 'GET', '/city/ghosts')).status === 403);
  await db.query(`INSERT INTO passkeys (id, user_id, public_key) VALUES ($1,$2,'\\x00')`, [`city-test-${s}`, d]);
  check('an administrator who is not in the village is told of nobody', JSON.stringify((await ask(D, 'GET', '/city/ghosts')).body) === '{"ghosts":[],"unseen":0,"more":false}');
  // C hides now, the way it is chosen today; E chose the older "Walk unseen", which told nobody anything.
  await C.click('button[name=cityseen]');
  const E = await mk('cye'), old = []; E.on('request', (q) => { if (/\/city\/ghost$/.test(q.url())) old.push(1); });
  await E.evaluate(() => { localStorage.setItem('capetown.city.unseen', '1'); localStorage.setItem('capetown.city.told', '1'); });
  check('who chose "Walk unseen" earlier is still hidden', await enter(E) && (await seen(E)) === 'unseen');
  check('and agreed to nothing that visitors see', await E.evaluate(() => localStorage.getItem('capetown.city.open') === null));
  // Somebody with no account, on the public page of the village.
  const V = await (await b.newContext({ viewport: { width: 900, height: 700 } })).newPage(), said = []; V.on('pageerror', (e) => errors.push(e.message)); V.on('request', (q) => { if (/\/city\/ghost$/.test(q.url())) said.push(q.postData() ?? ''); });
  await V.goto(`${URL}/games/`); await V.evaluate(() => { history.pushState(null, '', '/city/'); dispatchEvent(new PopStateEvent('popstate')); });
  check('a visitor walks in the village without an account', await until(V, () => document.querySelector('.city')?.dataset.city === 'ready', null, 150000));
  await V.click('button[name=cityalone]');
  check('the administrator walks in', await enter(D) && (await seen(D)) === `@${boss}`);
  const kinds = (p) => p.evaluate(() => { const l = window.__cityPeople ?? []; return { named: l.filter((x) => x.name).map((x) => x.name).sort().join(','), ghosts: l.filter((x) => x.ghost).length, shadows: l.filter((x) => x.shadow).length, auras: l.filter((x) => x.aura).map((x) => x.name).join(',') }; });
  check('and sees A by name, B of the other room and the visitor as ghosts, C as a shadow', await until(D, (n) => { const l = window.__cityPeople ?? []; return l.filter((x) => x.name === n).length === 1 && l.filter((x) => x.ghost).length === 2 && l.filter((x) => x.shadow).length === 1 && l.length === 4; }, `@${nick}`), JSON.stringify(await kinds(D)));
  check('the hidden are counted (seats of an earlier run may still count), and of the older choice nothing is told', await until(D, () => Number(document.querySelector('button[name=cityseen]')?.dataset.hidden) >= 2) && old.length === 0, `${await D.getAttribute('button[name=cityseen]', 'data-hidden')} ${old.length}`);
  for (const [who, p] of [['A', A], ['B', B]]) check(`${who} sees the administrator with an aura, and nobody else`, await until(p, (n) => { const l = window.__cityPeople ?? []; return l.length === 1 && l[0].aura === true && l[0].name === n; }, `@${boss}`), JSON.stringify(await kinds(p)));
  check('the hidden C sees the administrator too, and no ghosts', await until(C, (n) => (window.__cityPeople ?? []).some((x) => x.aura && x.name === n), `@${boss}`) && (await kinds(C)).ghosts === 0 && (await kinds(C)).shadows === 0);
  const got = (await ask(D, 'GET', '/city/ghosts')).body, raw = said[0].split('.')[0];
  check('the answer holds a number, a place and the kind, and no id one could move the figure with', got.ghosts.length === 2 && got.ghosts.every((g) => Object.keys(g).every((k) => ['n', 'p', 'shadow'].includes(k))) && !JSON.stringify(got).includes(raw));
  await D.evaluate(() => window.__city.frame?.()); await D.screenshot({ path: `${SHOTS}admin-sees.png` }).catch(() => {});
  check('the administrator floats half a metre above the ground, and nobody else', await until(A, () => { const p = (window.__cityPeople ?? []).find((x) => x.aura); return p && Math.abs(window.__city.floats(p.id) - 0.5) < 0.02 && window.__city.floats() === 0; }) && await until(D, () => { window.__city.frame(); return Math.abs(window.__city.floats() - 0.5) < 0.02 && !(window.__cityPeople ?? []).some((x) => window.__city.floats(x.id) > 0); }));
  await A.evaluate(() => window.__city.frame?.()); await A.screenshot({ path: `${SHOTS}admin-aura.png` }).catch(() => {});
  // What does not come from our pages, or is not exactly such a line, is not taken; the answer is always the same.
  const { API_URL } = await A.evaluate(async () => import('/src/lib/apiUrl.ts').then((m) => ({ API_URL: m.API_URL })));
  const post = (body, origin) => fetch(`${API_URL}/city/ghost`, { method: 'POST', headers: { 'content-type': 'text/plain', ...(origin ? { origin } : {}) }, body }).then(async (r) => `${r.status} ${await r.text()}`);
  const place = said[0].split('.')[1], answers = [await post(`${'x'.repeat(16)}.${place}`), await post(`${'y'.repeat(16)}.${place}`, 'https://example.com'), await post(`${'z'.repeat(16)}.${place}.name`, 'http://localhost:5173'), await post(`${'w'.repeat(16)}.AAAAAAAC`, 'http://localhost:5173')];
  check('a post from elsewhere or with anything more in it adds nobody', new Set(answers).size === 1 && (await ask(D, 'GET', '/city/ghosts')).body.ghosts.length === 2, answers.join(' | '));
  const right = await post(`${'v'.repeat(16)}.${place}`, 'https://gatecape.com');
  check('one from the information site does, with the same answer', right === answers[0] && (await ask(D, 'GET', '/city/ghosts')).body.ghosts.length === 3);
  // The visitor leaves: gone after a while, without a word.
  await V.context().close();
  check('who is gone is not seen for long', await until(D, () => (window.__cityPeople ?? []).filter((x) => x.ghost).length === 1, null, 90000));
  // An administrator who hides sees what anybody sees.
  await D.click('button[name=cityseen]');
  check('an administrator who hides has no aura for others and gets no places', await until(D, () => document.querySelector('button[name=cityseen]')?.dataset.seen === 'unseen') && await until(D, () => !(window.__cityPeople ?? []).some((x) => x.ghost || x.shadow)) && await until(A, () => (window.__cityPeople ?? []).length === 0) && JSON.stringify((await ask(D, 'GET', '/city/ghosts')).body) === '{"ghosts":[],"unseen":0,"more":false}' && (await kinds(D)).ghosts === 0 && !(await passOf(D)).meta);
  await D.click('button[name=cityseen]'); await until(A, () => (window.__cityPeople ?? []).some((x) => x.aura));
  // No longer an administrator: the next word to the server ends the passes, and an ordinary one follows.
  await db.query("UPDATE users SET role='user' WHERE id=$1", [d]);
  const seatD = (await passOf(D)).id.slice(5);
  check('who loses the role loses the passes', (await ask(D, 'POST', '/city/stay', { seat: seatD })).body.gone === true && (await ask(D, 'GET', '/city/ghosts')).status === 403 && await until(D, (was) => { const g = JSON.parse(atob(window.__cityPass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return g.sub !== was && !g.metadata; }, `city-${seatD}`));
  await db.end();
  check('no page errors', errors.length === 0); if (errors.length) console.log(errors);
} catch (e) { console.log('FAIL', e.message); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
