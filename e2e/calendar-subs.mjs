// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Calendar follows calendars of other services by their address, against sites that this test plays itself:
// a public calendar is fetched over the encrypted line and shown read-only, an unchanged one is not sent again, a
// changed one brings its new event, hiding and removing; what is no calendar is refused; a secret address goes into
// the Vault and into nothing else, and is never followed to another site; the list as another device takes it.
import { createRequire } from 'node:module';
import { createServer } from 'node:https';
import { certificates } from './fixtures/mail-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080', SHOTS = process.env.SHOTS_SUBS ?? '/mnt/project-files/capetown/calendar-subs';
const errors = [], s = Date.now();
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const z = (n) => String(n).padStart(2, '0');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}`; };
const cal = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Harbour holidays', ...events.flatMap(([uid, d, title, more = []]) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART;VALUE=DATE:${day(d)}`, `SUMMARY:${title}`, ...more, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');

// ---------- the sites ----------
const cert = certificates(), seen = [], SECRET = 'private-4f9a1c7e2b6d8a3f5c0e9b1d7a2c4e6f';
let more = false, davMore = false;
const serve = (name) => new Promise((r) => {
  const srv = createServer({ ...cert.good }, (q, a) => {
    seen.push({ site: name, method: q.method, url: q.url, headers: q.headers });
    const send = (text, h = {}) => { a.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'content-length': Buffer.byteLength(text), ...h }); a.end(text); };
    if (q.url === '/public/holidays.ics') {
      const mark = more ? '"v2"' : '"v1"';
      if (q.headers['if-none-match'] === mark) { a.writeHead(304, { etag: mark }); return a.end(); }
      return send(cal(['h1', 3, 'Harbour day', ['BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', 'END:VALARM']], ['h2', 5, 'Lighthouse day'], ...(more ? [['h3', 7, 'Regatta day']] : [])), { etag: mark });
    }
    if (q.url === `/${SECRET}/basic.ics`) return send(cal(['p1', 4, 'Dentist, private']));
    if (q.url === `/${SECRET}/moved.ics`) { a.writeHead(302, { location: `https://127.0.0.1:${far.address().port}/cal.ics` }); return a.end(); }
    if (q.url === '/moved.ics') { a.writeHead(301, { location: '/public/holidays.ics' }); return a.end(); }
    if (q.url === '/cal.ics') return send(cal(['f1', 6, 'From the other site']));
    if (q.method === 'PROPFIND' || q.method === 'REPORT') {
      // A calendar server (CalDAV): the account is asked at this site, its calendars lie at the other one.
      q.resume();
      if (q.headers.authorization !== `Basic ${Buffer.from('amy:app-pass').toString('base64')}`) { a.writeHead(401, { 'www-authenticate': 'Basic realm="cal"' }); return a.end(); }
      const multi = (...rs) => { const text = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/">${rs.map(([href, prop]) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${prop}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`; a.writeHead(207, { 'content-type': 'application/xml; charset=utf-8', 'content-length': Buffer.byteLength(text) }); a.end(text); };
      const tag = `<cs:getctag>${davMore ? 'c2' : 'c1'}</cs:getctag>`, kind = (also) => `<d:resourcetype><d:collection/>${also}</d:resourcetype>`, comp = (n) => `<c:supported-calendar-component-set><c:comp name="${n}"/></c:supported-calendar-component-set>`;
      if (name === 'site' && q.url === '/.well-known/caldav') { a.writeHead(301, { location: '/dav/' }); return a.end(); }
      if (name === 'site' && q.url === '/dav/') return multi(['/dav/', '<d:current-user-principal><d:href>/dav/principals/amy/</d:href></d:current-user-principal>']);
      if (name === 'site' && q.url === '/dav/principals/amy/') return multi(['/dav/principals/amy/', `<c:calendar-home-set><d:href>https://127.0.0.1:${far.address().port}/home/amy/</d:href></c:calendar-home-set>`]);
      if (name === 'far' && q.url === '/home/amy/' && q.method === 'PROPFIND') return multi(['/home/amy/', kind('')], ['/home/amy/work/', `${kind('<c:calendar/>')}<d:displayname>Work</d:displayname>${tag}${comp('VEVENT')}`], ['/home/amy/todo/', `${kind('<c:calendar/>')}<d:displayname>To do</d:displayname>${comp('VTODO')}`], ['/home/amy/inbox/', `${kind('<c:schedule-inbox/>')}<d:displayname>Inbox</d:displayname>`]);
      if (name === 'far' && q.url === '/home/amy/work/' && q.method === 'PROPFIND') return multi(['/home/amy/work/', tag]);
      if (name === 'far' && q.url === '/home/amy/work/' && q.method === 'REPORT') return multi(['/home/amy/work/a.ics', `<c:calendar-data><![CDATA[${cal(['w1', 2, 'Sprint review'])}]]></c:calendar-data>`], ['/home/amy/work/b.ics', `<c:calendar-data>${cal(['w2', 8, 'Planning &amp; lunch'])}</c:calendar-data>`], ...(davMore ? [['/home/amy/work/c.ics', `<c:calendar-data>${cal(['w3', 9, 'Retrospective'])}</c:calendar-data>`]] : []));
      a.writeHead(404); return a.end();
    }
    if (q.url === '/page') { a.writeHead(200, { 'content-type': 'text/html' }); return a.end('<html><script>window.__pwned = 1</script></html>'); }
    a.writeHead(404); a.end('no');
  });
  srv.listen(0, '127.0.0.1', () => r(srv));
});
const site = await serve('site'), far = await serve('far');
const BASE = `https://127.0.0.1:${site.address().port}`;

const b = await chromium.launch();
const mk = async (email) => {
  const ctx = await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'en-GB', viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  await ctx.addInitScript((root) => localStorage.setItem('mail-test-root', root), cert.root);
  const p = await ctx.newPage(); p.setDefaultTimeout(12_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const open = async (p) => {
  if (!(await p.isVisible('.toolspage'))) { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  if (!(await p.isVisible('.toolspage'))) await p.click('button[name=folder-productivity]');
  await p.click('button[name=tool-calendar]'); await p.waitForSelector('.calendar[data-ready=true]');
};
const list = async (p) => { await p.click('button[name=cal-file]'); await p.click('button[name=cal-subs]'); await p.waitForSelector('.calsubs'); };
const shut = (p) => p.click('.calsubs header button[aria-label=Close]');
const has = (p, title) => p.waitForSelector(`[data-item="${title}"]`, { timeout: 8000 }).then(() => true, () => false);
const count = (p, title) => p.locator(`[data-item="${title}"]`).count();
const subscribe = async (p, address, name = '') => { await p.fill('input[name=sub-address]', address); if (name) await p.fill('input[name=sub-name]', name); await p.waitForTimeout(200); };
const alert = (p) => p.$eval('.calsubs [role=alert]', (e) => e.textContent).catch(() => '');
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
try {
  const A = await mk(`subs-ann-${s}@example.com`);
  await guard(A);
  await A.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await A.waitForTimeout(2000); await A.waitForSelector('.sidebar');
  await open(A); await A.click('button[name=cal-list]'); await list(A);

  // What is no calendar is refused, and nothing is kept.
  await subscribe(A, `${BASE}/page`); await A.click('button[name=sub-save]');
  check('a page that is no calendar is refused', await until(async () => /not a calendar/.test(await alert(A))));
  await subscribe(A, `http://127.0.0.1:${site.address().port}/public/holidays.ics`); await A.click('button[name=sub-save]');
  check('plain http is refused before anything is asked', await until(async () => /Only https/.test(await alert(A))) && !seen.some((q) => q.url === '/public/holidays.ics'));

  // A public calendar, written the webcal way, through a step to its new place on the same site.
  await subscribe(A, `webcal://127.0.0.1:${site.address().port}/moved.ics`);
  check('a public address is not taken for a secret', !(await A.isChecked('input[name=sub-secret]')));
  await A.click('button[name=sub-save]'); await A.waitForSelector('[data-sub="Harbour holidays"]');
  check('the calendar is followed under its own name, with its events', (await A.getAttribute('[data-sub="Harbour holidays"]', 'data-events')) === '2');
  const asked = seen.filter((q) => q.url === '/public/holidays.ics').at(-1);
  check('the site was asked for the calendar and told nothing else', !!asked && !asked.headers.cookie && !asked.headers.referer && !asked.headers.origin && asked.headers['user-agent'] === 'GateCape-Calendar/1');
  await shot(A, 'subs-list'); await shut(A);
  check('its events are in the calendar', (await has(A, 'Harbour day')) && (await has(A, 'Lighthouse day')));
  await A.click('[data-item="Harbour day"]');
  check('an event of it says where it is from and cannot be changed', (await A.getAttribute('.calshow [data-from]', 'data-from')) === 'Harbour holidays' && !(await A.$('.calshow button[name=ev-edit]')) && !(await A.$('.calshow button[name=ev-delete]')));
  await shot(A, 'subs-event'); await A.click('.calshow header button[aria-label=Close]');
  const kept = await A.evaluate(async () => { const m = await import('/src/lib/calendar/subs.ts'); const l = await m.subs(); return { l, got: await m.subGot(l[0].id), own: (await import('/src/lib/calendar/store.ts')).calendarEvents().length }; });
  check('they live apart from own events, and bring no reminder', kept.own === 0 && kept.got.events.length === 2 && kept.got.events.every((e) => e.remind === undefined));

  // Asked again: unchanged it is not sent a second time; changed it brings the new event.
  await list(A); let n = seen.length;
  await A.click('button[name=subs-refresh]');
  check('an unchanged calendar is not sent again', await until(() => seen.length > n) && seen.at(-1).headers['if-none-match'] === '"v1"' && await until(async () => (await A.textContent('button[name=subs-refresh]')) === 'Fetch again') && (await A.getAttribute('[data-sub="Harbour holidays"]', 'data-events')) === '2');
  more = true;
  await A.click('button[name=subs-refresh]');
  check('a changed one brings its new event', await until(async () => (await A.getAttribute('[data-sub="Harbour holidays"]', 'data-events')) === '3'));
  await A.click('[data-sub="Harbour holidays"] button[name=sub-show]');
  check('a hidden calendar says so', await until(async () => (await A.textContent('[data-sub="Harbour holidays"] button[name=sub-show]')) === 'Show'));
  await shut(A);
  check('and its events are out of the calendar', (await count(A, 'Harbour day')) === 0 && (await count(A, 'Regatta day')) === 0);
  await list(A); await A.click('[data-sub="Harbour holidays"] button[name=sub-show]'); await until(async () => (await A.textContent('[data-sub="Harbour holidays"] button[name=sub-show]')) === 'Hide'); await shut(A);
  check('shown again, they are back', await has(A, 'Regatta day'));

  // A secret address. Without a Vault it is not kept anywhere.
  await list(A); await A.click('button[name=subs-add]');
  await subscribe(A, `${BASE}/${SECRET}/basic.ics`, 'My own');
  check('a private link is ticked as secret by itself', await until(() => A.isChecked('input[name=sub-secret]')));
  await A.click('button[name=sub-save]');
  check('without a Vault a secret address is not kept, and not asked', await until(async () => /no Vault yet/.test(await alert(A))) && !seen.some((q) => q.url.includes(SECRET)));
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, 'lamp otter cobalt ferry');
  await A.reload(); await A.waitForSelector('.sidebar'); await open(A); await A.click('button[name=cal-list]'); await list(A); await A.click('button[name=subs-add]');
  const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) { if (true) { await p.click('.vaskbox button[name=vault-face]'); return; } await p.click('.vaskbox button[name=vault-use-password]'); } await p.fill('.vaskbox input[type=password]', 'lamp otter cobalt ferry'); await p.keyboard.press('Enter'); };
  // Its site sends it on to another site: not followed.
  await subscribe(A, `${BASE}/${SECRET}/moved.ics`); await until(() => A.isChecked('input[name=sub-secret]')); await A.click('button[name=sub-save]');
  check('a secret address is not followed to another site', await until(async () => /another site/.test(await alert(A))) && !seen.some((q) => q.site === 'far'));
  await subscribe(A, `${BASE}/${SECRET}/basic.ics`, 'My own'); await A.click('button[name=sub-save]');
  await unlock(A); await A.waitForSelector('[data-sub="My own"]');
  check('with a Vault it is followed, and the list says where the address is', /secret address in the Vault/.test(await A.textContent('[data-sub="My own"]')) && (await A.getAttribute('[data-sub="My own"]', 'data-events')) === '1');
  const all = await A.evaluate(async () => { const m = await import('/src/lib/calendar/subs.ts'); return { subs: await m.subs(), items: await m.subItems() }; });
  const mine = all.subs.find((x) => x.name === 'My own');
  check('the list holds the Vault entry and the site, never the address', !JSON.stringify(all).includes('private-') && /^[0-9a-f-]{36}$/.test(mine.vault) && mine.site === BASE && !mine.address);
  await shut(A); check('its event is in the calendar', await has(A, 'Dentist, private'));
  // After a reload the address is in the Vault alone: fetching again asks for it.
  await A.reload(); await A.waitForSelector('.sidebar'); await open(A); await A.click('button[name=cal-list]');
  check('what was fetched is still there with no connection asked', await has(A, 'Dentist, private'));
  await list(A); n = seen.filter((q) => q.url === `/${SECRET}/basic.ics`).length;
  await A.click('button[name=subs-refresh]'); await unlock(A);
  check('fetching it again reads the address from the Vault, behind its lock', await until(() => seen.filter((q) => q.url === `/${SECRET}/basic.ics`).length === n + 1));
  await until(async () => (await A.textContent('button[name=subs-refresh]')) === 'Fetch again');

  // Another device of the same person takes the list as it travels (lib/tools/sync.ts); a stranger's nonsense is not taken.
  const B = await mk(`subs-ben-${s}@example.com`);
  const took = await B.evaluate(async (items) => { const m = await import('/src/lib/calendar/subs.ts'); const a = await m.takeSubs([...items, { k: 'calendar.sub', id: crypto.randomUUID(), v: Date.now(), d: { name: 'Bad', colour: 1, address: 'javascript:alert(1)' } }, { k: 'calendar.sub', id: crypto.randomUUID(), v: Date.now(), d: { name: 'Plain', colour: 1, address: 'http://example.org/a.ics' } }]); return { a, l: await m.subs() }; }, all.items);
  check('the list as another device takes it: both calendars, nothing else, no address of the secret one', took.a === true && took.l.length === 2 && took.l.map((x) => x.name).sort().join() === 'Harbour holidays,My own' && !JSON.stringify(took.l).includes('private-'));
  await open(B); await B.click('button[name=cal-list]');
  check('the other device fetches the public one for itself', await has(B, 'Harbour day'));

  // An account at a calendar server (CalDAV). Its calendars lie at another site than the one typed.
  const inVault = async (f, x) => { const w = A.evaluate(f, x); await unlock(A); return w; };
  const dav = (site, method) => seen.filter((q) => q.site === site && (method ? q.method === method : q.method === 'PROPFIND' || q.method === 'REPORT'));
  const farKnows = () => seen.some((q) => q.site === 'far' && q.headers.authorization);
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' }).catch(() => {}); // this test opens more lines in a minute than an account may
  await A.click('button[name=subs-add]'); await A.click('button[name=mode-account]');
  const connect = async (pw) => { await A.fill('input[name=dav-server]', `127.0.0.1:${site.address().port}`); await A.fill('input[name=dav-user]', 'amy'); await A.fill('input[name=dav-password]', pw); await A.click('button[name=dav-connect]'); };
  await connect('wrong');
  check('a wrong password is said in words', await until(async () => /refuses this name and password/.test(await alert(A))));
  await connect('app-pass'); await A.waitForSelector('[data-other]');
  check('calendars at another site: the site is shown and asked first, nothing sent there yet', (await A.textContent('[data-other]')) === `127.0.0.1:${far.address().port}` && !farKnows());
  await A.screenshot({ path: `${SHOTS}/account-other-site.png` });
  await A.click('button[name=dav-stay]');
  check('No: the name and password never reach the other site', await until(async () => /were not sent there/.test(await alert(A))) && !farKnows());
  await connect('app-pass'); await A.click('button[name=dav-go]'); await A.waitForSelector('[data-dav="Work"]');
  check('only calendars that hold events are offered', (await A.$$eval('[data-dav]', (l) => l.map((x) => x.dataset.dav).join())) === 'Work');
  await A.screenshot({ path: `${SHOTS}/account-calendars.png` });
  await A.click('button[name=dav-save]'); await unlock(A); await A.waitForSelector('[data-sub="Work"][data-events="2"]');
  check('the account\'s calendar is in the list', /account, password in the Vault/.test(await A.textContent('[data-sub="Work"]')));
  await shut(A);
  check('its events are in the calendar, read as text', await has(A, 'Sprint review') && await has(A, 'Planning & lunch'));
  check('the list that travels to other devices has no password', await A.evaluate(async () => { const m = await import('/src/lib/calendar/subs.ts'); const t = JSON.stringify(await m.subItems()); return t.includes('/home/amy/work/') && !t.includes('app-pass') && !t.includes('amy"'); }));
  check('the password went to the two sites of the account and nowhere else', seen.filter((q) => q.headers.authorization).every((q) => q.method === 'PROPFIND' || q.method === 'REPORT'));
  await A.reload(); await A.waitForSelector('.sidebar'); await open(A); await A.click('button[name=cal-list]'); await list(A);
  let reports = dav('far', 'REPORT').length, asks = dav('far', 'PROPFIND').length;
  await A.click('button[name=subs-refresh]'); await unlock(A);
  check('fetching again asks the Vault, then the server only whether anything changed', await until(() => dav('far', 'PROPFIND').length === asks + 1) && await until(async () => (await A.textContent('button[name=subs-refresh]')) === 'Fetch again') && dav('far', 'REPORT').length === reports);
  check('after discovery the first site is not asked again', dav('site').every((q) => ['/.well-known/caldav', '/dav/', '/dav/principals/amy/'].includes(q.url)));
  davMore = true; await A.click('button[name=subs-refresh]'); await A.waitForSelector('[data-sub="Work"][data-events="3"]'); await shut(A);
  check('a new event at the server arrives', await has(A, 'Retrospective'));
  check('an answer that declares a document type is not read', await A.evaluate(async () => { const m = await import('/src/lib/calendar/dav.ts'); try { m.readXml('<!DOCTYPE d [<!ENTITY a "b">]><multistatus xmlns="DAV:">&a;</multistatus>'); return false; } catch { return true; } }));
  await list(A); await A.click('[data-sub="Work"] button[name=sub-remove]'); await A.click('[data-sub="Work"] button[name=sub-drop]'); await unlock(A);
  check('removing the account\'s last calendar removes its Vault entry', await until(async () => !(await A.$('[data-sub="Work"]'))) && (await inVault(async (site) => (await import('/src/lib/vault/apps.ts')).vaultFind('password', site, 'for the test'), `https://127.0.0.1:${far.address().port}`)) === null);

  // Removing.
  await A.click('[data-sub="Harbour holidays"] button[name=sub-remove]'); await A.click('[data-sub="Harbour holidays"] button[name=sub-drop]');
  check('a removed calendar is gone from the list', await until(async () => !(await A.$('[data-sub="Harbour holidays"]'))));
  await shut(A); check('and from the calendar', (await count(A, 'Harbour day')) === 0 && (await count(A, 'Dentist, private')) >= 1);
  // A list entry that names somebody else's Vault entry (the list can come from another device) cannot delete it.
  const other = await inVault(async () => (await import('/src/lib/vault/apps.ts')).vaultSave({ kind: 'password', name: 'Bank', site: 'https://bank.example', secret: 'not a calendar' }, 'for the test'));
  const there = () => inVault(async () => { const m = await import('/src/lib/vault/apps.ts'); return (await m.vaultReadAll([window.__other, window.__mine], 'for the test')).map((e) => !!e); });
  await A.evaluate(async (other) => { window.__other = other; const m = await import('/src/lib/calendar/subs.ts'); window.__mine = (await m.subs()).find((x) => x.name === 'My own').vault; }, other);
  await inVault(async () => { const w = await import('/src/lib/calendar/follow.ts'); await w.unfollow({ id: crypto.randomUUID(), name: 'Trick', colour: 0, vault: window.__other, site: 'https://bank.example' }); });
  check('a list entry cannot remove another password of the Vault', (await there()).join() === 'true,true');
  await list(A); await A.click('[data-sub="My own"] button[name=sub-remove]'); await A.click('[data-sub="My own"] button[name=sub-drop]'); await unlock(A);
  check('removing a calendar with a secret address removes its own Vault entry', await until(async () => !(await A.$('[data-sub="My own"]'))) && (await there()).join() === 'true,false');
  await shut(A);
  check('nothing a site sent was run', !(await A.evaluate(() => window.__pwned)));
  check('no errors in the pages', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { for (const c of b.contexts()) for (const p of c.pages()) { console.log('ALERTS', await p.$$eval('[role=alert],[data-suberror]', (l) => l.map((x) => x.textContent)).catch(() => [])); await p.screenshot({ path: '/tmp/subs-fail.png' }).catch(() => {}); break; } console.log('FAILED', e.message.split('\n')[0], e.stack.split('\n').find((l) => l.includes('calendar-subs.mjs'))); ok = false; }
await b.close(); site.close(); far.close();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
