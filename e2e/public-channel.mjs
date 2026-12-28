// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Public channels: the owner switches a channel between private and public at any time. A public one is listed in
// the catalogue, anyone joins without an invitation (let in by a device of the owner or of an admin), and
// newcomers get the latest posts made since it became public, never the earlier ones. Strangers who joined cannot
// change who is in the group: the server refuses every commit of a subscriber's device there.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const SERVER = fileURLToPath(new globalThis.URL('../apps/server', import.meta.url));
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const NAME = `Harbour News ${String(s).slice(-5)}`;
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const openCh = async (p) => { await p.click(`.convlist li:has-text("${NAME}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), NAME); };
const sees = (p, text, timeout = 20000) => p.waitForSelector(`.msg .bubble:has-text("${text}")`, { timeout }).then(() => true, () => false);
const post = async (p, text) => { await p.fill('.composer textarea', text); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await sees(p, text); };
const catalogue = async (p, q = NAME) => { if (await p.$('.modal input[name=channelsearch]')) await p.click('.modal button[aria-label="Close"]'); await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuchannels]'); await p.fill('.modal input[name=channelsearch]', q); await p.waitForTimeout(900); };
const api = (p, method, path, body) => p.evaluate(async ([method, path, body]) => { const r = await fetch(`http://${location.hostname}:8080${path}`, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; }, [method, path, body]);
const chan = (p) => p.evaluate((t) => { const c = [...globalThis.capetown.conversations.values()].find((x) => x.title === t && !x.left); return c ? { id: c.id, pub: !!c.channel?.pub, n: c.userIds.length } : null; }, NAME);
try {
  const [A, B, D, E, F] = await Promise.all(['owner', 'bea', 'dan', 'eve', 'fay'].map(mk));

  // A private channel, as before
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', NAME); await pick(A, ['bea']);
  check('a new channel is private unless the owner chooses public', await A.isChecked('.modal input[name=chantype][value=private]'));
  await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), NAME, { timeout: 20000 });
  await post(A, 'Post from the private time');
  await openCh(B);
  check('the subscriber gets the private post', await sees(B, 'Post from the private time'));
  const id = (await chan(A)).id;
  await catalogue(D);
  check('a private channel is not in the catalogue', !(await D.$(`.modal li[data-channel="${id}"]`)));
  check('and nobody can ask to join it', (await api(D, 'POST', `/channels/${id}/join`)).status === 404);
  check('only the owner can change the listing', (await api(B, 'PUT', `/channels/${id}/public`, { public: true, title: 'Taken over' })).status === 404);

  // The owner makes it public
  await A.click('.chathead .title'); await A.waitForSelector('.modal .chantype');
  await A.fill('.modal textarea[name=chanabout]', 'Arrivals, departures and weather in the harbour');
  await A.click('.modal input[name=chantype][value=public]');
  await A.waitForSelector('.modal .chantype[data-chantype=public]', { timeout: 15000 });
  await A.waitForTimeout(300);
  await A.screenshot({ path: `${SHOTS}/public-channel-owner.png` }).catch(() => {});
  await A.click('.modal button[aria-label="Close"]');
  check('the owner sees the Public mark', !!(await A.$('.chathead .publicmark')) && /Public channel · 2 subscribers/.test(await A.textContent('.chathead .sub')));
  check('subscribers are told in the channel', await B.waitForSelector('.system:has-text("This channel is now public")', { timeout: 15000 }).then(() => true, () => false));
  check('and see the Public mark', await B.waitForSelector('.chathead .publicmark', { timeout: 5000 }).then(() => true, () => false));
  check('a subscriber cannot sign a list that says public or private', await B.evaluate(async (t) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); const base = { owner: c.channel.owner, admins: [], v: Date.now() + 2000 };
    const sig = e.mls.signChannelCharter(`${c.id}:${base.owner}:${base.v}:`); let bin = ''; for (const x of sig) bin += String.fromCharCode(x);
    await e.sendWire(c.id, { t: 'channel', ...base, nonce: c.channel.nonce, by: e.session.deviceId, sig: btoa(bin) }); return true; }, NAME));
  await post(A, 'First public post');
  await post(A, 'Second public post');
  check('a forged "private" list changed nothing', (await chan(A)).pub && (await chan(B)).pub);

  // A stranger finds it and joins without an invitation
  await catalogue(D);
  await D.waitForSelector(`.modal li[data-channel="${id}"]`, { timeout: 10000 });
  const row = await D.textContent(`.modal li[data-channel="${id}"]`);
  check('the catalogue shows name, description and the number of subscribers', row.includes(NAME) && row.includes('Arrivals, departures') && row.includes('2 subscribers'));
  await D.screenshot({ path: `${SHOTS}/public-channel-catalogue.png` }).catch(() => {});
  check('search by description finds it', await (async () => { await catalogue(D, 'departures and weather'); return !!(await D.$(`.modal li[data-channel="${id}"]`)); })());
  check('search for something else does not', await (async () => { await catalogue(D, `nothing-${s}`); return !(await D.$(`.modal li[data-channel="${id}"]`)); })());
  await catalogue(D);
  await D.click(`.modal li[data-channel="${id}"] button[name=joinchannel]`);
  await D.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), NAME, { timeout: 30000 });
  check('the newcomer is in, without an invitation', (await chan(D))?.n === 3);
  // Joining was the newcomer's own press, so whoever made the channel is given their name, private profile or not.
  const dMe = await D.evaluate(() => ({ id: globalThis.capetown.me.id, name: globalThis.capetown.me.name }));
  check('whoever made the channel sees the name of somebody who joined by themselves', await A.evaluate(async (d) => { const e = globalThis.capetown; await e.directory([d.id]); const c = e.contacts.get(d.id); return !!c && !c.closed && c.name === d.name; }, dMe));
  check('the newcomer gets the posts made since the channel is public', (await sees(D, 'First public post')) && (await sees(D, 'Second public post')));
  check('but nothing from the private time', !(await D.$('.msg .bubble:has-text("private time")')));
  check('the newcomer cannot post', !!(await D.$('.composer.channelbar')) && /public/.test(await D.textContent('.composer.channelbar')));
  check('it is not a message request', !(await D.evaluate((t) => [...globalThis.capetown.conversations.values()].find((x) => x.title === t)?.request, NAME)));
  await D.waitForSelector('.chathead .publicmark', { timeout: 15000 });
  await D.screenshot({ path: `${SHOTS}/public-channel-joined.png` }).catch(() => {});
  await post(A, 'Third public post');
  check('later posts arrive as usual', await sees(D, 'Third public post'));
  check('the passed-on posts are marked as such', /Earlier posts, from before you joined/.test(await D.textContent('.messages')));

  // A stranger who joined cannot change who is in the group, whatever their app sends
  const ownerId = await A.evaluate(() => globalThis.capetown.me.id);
  check('a subscriber\'s device cannot remove the owner', await D.evaluate(async ([t, owner]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); try { await e.removeUser(c.id, owner); return false; } catch (err) { return /Only the owner and admins/.test(err.message); } }, [NAME, ownerId]));
  check('nor add anybody', await D.evaluate(async ([t, who]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); const u = await e.lookupUser(who); try { await e.addUsers(c.id, [u.id]); return false; } catch (err) { return /Only the owner and admins/.test(err.message); } }, [NAME, `fay${s}@x.com`]));
  await post(A, 'Fourth public post');
  check('the channel goes on for everyone', (await sees(D, 'Fourth public post')) && (await sees(B, 'Fourth public post')) && (await chan(A)).n === 3);
  check('a subscriber gets no join requests to serve', JSON.stringify((await api(D, 'GET', '/channels/joins')).body) === '[]');
  check('someone outside the channel gets none either', JSON.stringify((await api(F, 'GET', '/channels/joins')).body) === '[]');
  check('and cannot change the group', (await api(F, 'POST', `/conversations/${id}/commit`, { epoch: 0, commit: 'AAAA', addDevices: [], removeDevices: [] })).status === 403);
  check('nobody but the owner names the admins', (await api(D, 'PUT', `/channels/${id}/admins`, { admins: [] })).status === 404);

  // The owner is offline: an admin's device lets the next person in
  await A.click('.chathead .title'); await A.waitForSelector(`.modal .members li:has-text("bea${s}")`);
  await A.click(`.modal .members li:has-text("bea${s}") button[name=toggleadmin]`);
  await A.waitForSelector(`.modal .members li:has-text("bea${s}") .tag:has-text("admin")`);
  await A.click('.modal button[aria-label="Close"]');
  await B.waitForSelector('.composer textarea', { timeout: 15000 });
  await A.context().setOffline(true);
  await A.waitForTimeout(1500);
  await catalogue(E);
  await E.waitForSelector(`.modal li[data-channel="${id}"]`, { timeout: 10000 });
  check('the catalogue counts three now', (await E.textContent(`.modal li[data-channel="${id}"]`)).includes('3 subscribers'));
  await E.click(`.modal li[data-channel="${id}"] button[name=joinchannel]`);
  await E.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), NAME, { timeout: 40000 });
  check('someone joins while the owner is offline', (await chan(E))?.n === 4);
  check('the admin passes the latest posts on to that newcomer', await sees(E, 'Fourth public post', 45000));
  check('again nothing from the private time', !(await E.$('.msg .bubble:has-text("private time")')));
  await A.context().setOffline(false);

  // Leaving and joining again
  await E.click('.chathead .title'); await E.waitForSelector('.modal .channelnote');
  await E.click('.modal button[name=leavechat]'); await E.click('.goneask button[name=goneyes]');
  await A.waitForFunction((t) => [...globalThis.capetown.conversations.values()].find((x) => x.title === t)?.userIds.length === 3, NAME, { timeout: 30000 });
  await catalogue(E);
  await E.click(`.modal li[data-channel="${id}"] button[name=joinchannel]`);
  await E.waitForFunction((t) => { const c = [...globalThis.capetown.conversations.values()].find((x) => x.title === t); return c && !c.left && c.userIds.length === 4; }, NAME, { timeout: 40000 });
  check('someone who left can join again', true);
  await E.click('.modal button[aria-label="Close"]').catch(() => {});
  await openCh(E);

  // Subscribers stay hidden from each other
  await E.click('.chathead .title'); await E.waitForSelector('.modal .channelnote');
  const info = await E.textContent('.modal');
  check('a subscriber of a public channel is told plainly that it is not private', /Anyone on GateCape can find this channel/.test(info));
  check('and does not see the other subscribers', !info.includes(`dan${s}`));
  await E.screenshot({ path: `${SHOTS}/public-channel-info.png` }).catch(() => {});

  // Report
  await E.click('.modal button[name=reportchannel]'); await E.click('.modal input[name=reason][value=spam]'); await E.click('.modal button[name=sendreport]');
  check('a subscriber can report the channel', await E.waitForSelector('.modal button[name=reportdone]', { timeout: 10000 }).then(() => true, () => false));
  await E.click('.modal button[name=reportdone]');
  check('the owner cannot report their own channel', (await api(A, 'POST', '/reports', { channel: id, reason: 'spam' })).status === 404);

  // The owner removes someone and keeps them out
  await A.click('.chathead .title'); await A.waitForSelector(`.modal .members li:has-text("dan${s}")`, { timeout: 15000 });
  await A.click(`.modal .members li:has-text("dan${s}") button[name=removemember]`);
  await A.waitForFunction((n) => ![...document.querySelectorAll('.modal .members li')].some((li) => li.textContent.includes(n)), `dan${s}`, { timeout: 20000 });
  await D.waitForFunction((t) => [...globalThis.capetown.conversations.values()].some((x) => x.title === t && x.left), NAME, { timeout: 20000 });
  const again = await api(D, 'POST', `/channels/${id}/join`);
  check('someone the owner removed cannot join again', again.status === 403);
  check('and a subscriber cannot add them either', await B.evaluate(async ([t, who]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); const u = await e.lookupUser(who); try { await e.addUsers(c.id, [u.id]); return false; } catch (err) { return /keeps this person out/.test(err.message); } }, [NAME, `dan${s}@x.com`]));

  // A moderator takes a second public channel out of the catalogue
  const NAME2 = `Night Market ${String(s).slice(-5)}`;
  await A.click('.modal button[aria-label="Close"]');
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', NAME2);
  await A.click('.modal input[name=chantype][value=public]');
  await A.fill('.modal textarea[name=chanabout]', 'Stalls and opening hours');
  await A.screenshot({ path: `${SHOTS}/public-channel-new.png` }).catch(() => {});
  await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), NAME2, { timeout: 20000 });
  check('a channel can be created public from the start', await A.waitForSelector('.chathead .publicmark', { timeout: 15000 }).then(() => true, () => false));
  const id2 = await A.evaluate((t) => [...globalThis.capetown.conversations.values()].find((x) => x.title === t).id, NAME2);
  check('reporting from the catalogue works without joining', (await api(F, 'POST', '/reports', { channel: id2, reason: 'illegal', note: 'test' })).status === 200);
  {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 2 });
    const M = await ctx.newPage(); M.on('pageerror', (e) => errors.push(e.message)); M.on('dialog', (d) => d.accept());
    const cdp = await ctx.newCDPSession(M); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    await M.goto(URL); await M.fill('input[type=email]', `adm${s}@x.com`); await M.click('.devlogin button:has-text("Sign in")');
    await M.waitForSelector('.welcome'); await M.click('.welcome button:has-text("Continue")'); await M.waitForSelector('.sidebar');
    await db.query('UPDATE users SET username=$2, public=true WHERE email=$1', [`adm${s}@x.com`, `adm${s}`]);
    execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@adm${s}`], { cwd: SERVER, encoding: 'utf8', env: process.env });
    const settings = async () => { await M.click('button[title="Menu"]'); await M.click('.menu button:has-text("Settings")'); await M.waitForSelector('.settings'); };
    await settings();
    await M.click('.settings .rowbtn:has-text("Privacy and Security")'); await M.click('.settings .rowbtn:has-text("Passkeys")');
    await M.fill('input[name=passkeyname]', 'Test key'); await M.click('.passkeys button:has-text("Add a passkey")');
    await M.click('.modal.confirm button:has-text("Continue")'); await M.waitForSelector('.codelist', { timeout: 15000 });
    await M.click('.modal.codes button:has-text("I saved them")'); await M.waitForSelector('.passkey:has-text("Test key")');
    await M.reload(); await M.waitForSelector('.sidebar');
    await settings(); await M.click('.settings .rowbtn:has-text("Moderation")');
    await M.waitForSelector(`[data-modchannel="${id2}"]`, { timeout: 20000 });
    check('the moderator sees what the channel shows in the catalogue', (await M.textContent(`[data-modchannel="${id2}"]`)).includes(NAME2) && (await M.textContent(`[data-modchannel="${id2}"]`)).includes('Stalls and opening hours'));
    await M.screenshot({ path: `${SHOTS}/public-channel-moderation.png` }).catch(() => {});
    await M.click(`[data-modchannel="${id2}"] button[name=closechannel]`);
    await M.waitForFunction((x) => !document.querySelector(`[data-modchannel="${x}"]`), id2, { timeout: 15000 });
    await ctx.close();
  }
  await catalogue(F, NAME2);
  check('the removed channel left the catalogue', !(await F.$(`.modal li[data-channel="${id2}"]`)));
  check('nobody can ask to join it', (await api(F, 'POST', `/channels/${id2}/join`)).status === 404);
  const back = await api(A, 'PUT', `/channels/${id2}/public`, { public: true, title: NAME2 });
  check('its owner cannot make it public again', back.status === 403 && back.body?.code === 'channel_removed');
  await A.click('.chathead .title'); await A.waitForSelector('.modal [data-chanremoved]', { timeout: 15000 });
  check('the owner is told why', /moderator/.test(await A.textContent('.modal [data-chanremoved]')));
  check('and the channel shows as private again', await A.waitForSelector('.modal .chantype[data-chantype=private]', { timeout: 15000 }).then(() => true, () => false));
  await A.click('.modal button[aria-label="Close"]');
  await A.click(`.convlist li:has-text("${NAME}")`); await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), NAME);
  await A.click('.chathead .title'); await A.waitForSelector('.modal .chantype');

  // Back to private
  await A.click('.modal input[name=chantype][value=private]');
  await A.waitForSelector('.modal .chantype[data-chantype=private]', { timeout: 15000 });
  await A.click('.modal button[aria-label="Close"]');
  check('the Public mark is gone for the owner', !(await A.$('.chathead .publicmark')));
  check('subscribers are told that it is private again', await B.waitForSelector('.system:has-text("This channel is now private")', { timeout: 15000 }).then(() => true, () => false));
  await catalogue(F);
  check('it left the catalogue', !(await F.$(`.modal li[data-channel="${id}"]`)));
  check('nobody can ask to join any more', (await api(F, 'POST', `/channels/${id}/join`)).status === 404);
  await post(A, 'Private again');
  await E.click('.modal button[aria-label="Close"]').catch(() => {});
  check('people who joined while it was public stay', await sees(E, 'Private again'));
  check('no errors in the pages', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.error(e); ok = false; }
await b.close();
await db.end();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
