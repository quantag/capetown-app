// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The settings of the tools on all of a person's devices: a device that is linked gets the servers of the SSH client
// with their pinned keys, the mailboxes of Mail and the towns of Weather; later changes and deletions follow; no
// password and nothing that a device sealed for itself travels; a key of a server is never replaced from outside;
// an entry of the Vault that another device names counts only if it names the place itself.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SETTINGS_SHOTS;
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tools = async (p, phone) => { if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-development]'); };
const ssh = (p) => p.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook());
const mail = (p) => p.evaluate(async () => (await import('/src/lib/mail/store.ts')).loadBook());
const weather = (p) => p.evaluate(async () => (await import('/src/lib/weather/store.ts')).read());
const dbBook = (p) => p.evaluate(async () => (await import('/src/lib/db/store.ts')).loadBook());
const tester = (p) => p.evaluate(async () => (await import('/src/lib/tester/store.ts')).read());
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };
const MASTER = 'lamp otter cobalt ferry', id = () => crypto.randomUUID();
const ids = { alpha: id(), beta: id(), gamma: id(), sealed: id(), locked: id(), box: id() };

try {
  const A = await page({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await signIn(A, `set${s}\x40x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar'); await guard(A);
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await A.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await A.waitForTimeout(2000); await A.waitForSelector('.sidebar');
  // What the first device has: a Vault with a password that names its place and one from before that does not; servers; keys; a mailbox; towns.
  const entries = await A.evaluate(async (m) => {
    const v = await import('/src/lib/vault/vault.ts'), st = await import('/src/lib/ssh/store.ts');
    await v.create(m, 'me');
    const placed = await v.save({ kind: 'password', name: 'SSH Alpha', user: 'ann', site: st.vaultSite({ user: 'ann', host: 'alpha.example', port: 22 }), note: 'SSH server alpha.example:22', secret: 'pw-alpha' });
    const before = await v.save({ kind: 'password', name: 'SSH Beta', user: 'bob', note: 'SSH server beta.example:2222', secret: 'pw-beta' });
    const key = await v.save({ kind: 'ssh', name: 'SSH key Vaulted', public: 'ssh-ed25519 AAAAvault', print: 'SHA256:vault', secret: 'PRIVATE-IN-VAULT' });
    const box = await v.save({ kind: 'password', name: 'Mail ann', user: 'ann\x40example.org', note: 'Mailbox at imap.example.org', secret: 'pw-mail' });
    v.lock();
    return { placed, before, key, box };
  }, MASTER);
  const keyV = id();
  await A.evaluate(async ([ids, e, keyV]) => {
    const st = await import('/src/lib/ssh/store.ts'), ml = await import('/src/lib/mail/store.ts'), wx = await import('/src/lib/weather/store.ts');
    await st.change((b) => {
      b.servers.push({ id: ids.alpha, name: 'Alpha', host: 'alpha.example', port: 22, user: 'ann', auth: 'password', vault: e.placed });
      b.servers.push({ id: ids.beta, name: 'Beta', host: 'beta.example', port: 2222, user: 'bob', auth: 'password', vault: e.before });
      b.servers.push({ id: ids.gamma, name: 'Gamma', host: 'gamma.example', port: 22, user: 'root', auth: 'password', sealed: 'SEALED-ON-THE-FIRST-DEVICE' });
      b.keys.push({ id: ids.sealed, name: 'Only here', type: 'ssh-ed25519', public: 'ssh-ed25519 AAAAhere', print: 'SHA256:here', text: '', locked: false, sealed: 'SEALED-KEY' });
      b.keys.push({ id: ids.locked, name: 'With passphrase', type: 'ssh-ed25519', public: 'ssh-ed25519 AAAAlock', print: 'SHA256:lock', text: 'PRIVATE-LOCKED-TEXT', locked: true });
      b.keys.push({ id: keyV, name: 'Vaulted', type: 'ssh-ed25519', public: 'ssh-ed25519 AAAAvault', print: 'SHA256:vault', text: '', locked: false, vault: e.key });
      b.hosts['alpha.example:22'] = { type: 'ssh-ed25519', print: 'SHA256:alpha-pinned' };
      b.hosts['nobody.example:22'] = { type: 'ssh-ed25519', print: 'SHA256:no-server' };
      b.safe = { cred: 'CRED', salt: 'SALT', box: 'BOX' };
    });
    await ml.change((b) => { b.accounts.push({ id: ids.box, name: 'Ann', address: 'ann\x40example.org', user: 'ann\x40example.org', kind: 'imap', in: { host: 'imap.example.org', port: 993, security: 'tls' }, out: { host: 'smtp.example.org', port: 465, security: 'tls' }, vault: e.box }); });
    await wx.write({ places: [{ name: 'Bonn', country: 'DE', zone: 'Europe/Berlin', lat: 50.73, lon: 7.1 }, { name: 'Lviv', country: 'UA', zone: 'Europe/Kyiv', lat: 49.84, lon: 24.03 }], at: null, temp: 'f', wind: 'ms', mine: true, got: {} });
    const ts = await import('/src/lib/tester/store.ts');
    await ts.change((k) => { k.suites.push({ id: ts.newId(), name: 'Shop API', vars: [{ name: 'base', value: 'https://api.shop.example' }, { name: 'key', secret: true, vault: e.placed }], steps: [{ ...ts.newStep(), name: 'Health', url: '{{base}}/health', checks: [{ on: 'status', op: 'is', value: '200' }] }] }); });
    await ts.keepLast((await ts.read()).suites[0].id, { at: Date.now(), steps: {} });
    const db = await import('/src/lib/db/store.ts');
    await db.change((k) => { k.conns.push({ id: crypto.randomUUID(), name: 'Shop', host: 'db.shop.example', port: 5432, user: 'shop', database: 'shop' }); k.kept.push({ id: crypto.randomUUID(), name: 'Count', sql: 'SELECT count(*) FROM orders' }); k.certs['db.shop.example:5432'] = 'ab'.repeat(32); });
  }, [ids, entries, keyV]);

  // Another device of the same person is linked.
  const B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const wires = []; // nothing of the settings goes to the server in the clear
  A.on('request', (r) => { if (/\/messages$/.test(r.url()) && r.method() === 'POST') wires.push(r.postData() ?? ''); });
  await signIn(B, `set${s}\x40x.com`); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  check('a new device gets the servers', await until(async () => (await ssh(B)).servers.length === 3, 40000));
  const sb = await ssh(B), at = (n) => sb.servers.find((x) => x.name === n);
  check('with address, user and port', at('Beta')?.host === 'beta.example' && at('Beta').port === 2222 && at('Beta').user === 'bob' && at('Alpha').id === ids.alpha);
  check('and the names of their entries in the Vault, marked as named by another device', at('Alpha').vault === entries.placed && at('Alpha').came === true && at('Beta').came === true);
  check('with the pinned key of a server, and no key without a server', sb.hosts['alpha.example:22']?.print === 'SHA256:alpha-pinned' && !sb.hosts['nobody.example:22']);
  check('nothing that the first device sealed for itself came along', !JSON.stringify(sb).includes('SEALED') && !sb.safe && !at('Gamma').sealed && !at('Gamma').vault);
  const kb = (n) => sb.keys.find((k) => k.name === n);
  check('a key in the Vault is named, the others are only names', kb('Vaulted')?.vault === entries.key && !kb('Vaulted').away && kb('Only here')?.away === true && kb('With passphrase')?.away === true && !JSON.stringify(sb).includes('PRIVATE'));
  check('the mailbox came, without a password', await until(async () => (await mail(B)).accounts.length === 1) && await mail(B).then((m) => { const a = m.accounts[0]; return a.address === 'ann\x40example.org' && a.out.host === 'smtp.example.org' && a.vault === entries.box && a.came === true && !a.sealed; }));
  check('the towns and units came', await until(async () => (await weather(B)).places.length === 2) && await weather(B).then((w) => w.places[1].name === 'Lviv' && w.temp === 'f' && w.wind === 'ms'));
  check('the databases of DB came: the connection, the kept statement and the certificate it was told to keep, and no password', await until(async () => (await dbBook(B)).conns.length === 1) && await dbBook(B).then((k) => k.conns[0].host === 'db.shop.example' && k.conns[0].user === 'shop' && !k.conns[0].vault && k.kept[0]?.sql === 'SELECT count(*) FROM orders' && k.certs['db.shop.example:5432'] === 'ab'.repeat(32)));
  check('the suite of the Tester came, with its requests and the name of its secret', await until(async () => (await tester(B)).suites.length === 1) && await tester(B).then((k) => { const x = k.suites[0]; return x.name === 'Shop API' && x.steps[0].url === '{{base}}/health' && x.steps[0].checks[0].value === '200' && x.vars[1].secret === true && x.vars[1].vault === entries.placed && !Object.keys(k.last).length; }));
  if (!wires.length || wires.some((w) => /alpha\.example|imap\.example|Lviv|shop\.example/.test(w))) console.log('NOTE wires', wires.length, wires.filter((w) => /example|Lviv/.test(w)).map((w) => w.slice(0, 300)));
  check('the server saw none of it in the clear', wires.length > 0 && !wires.some((w) => /alpha\.example|imap\.example|Lviv|shop\.example/.test(w)));

  // An entry that another device names counts only if it names the place itself; the old kind only on the device that kept it.
  const fits = (p) => p.evaluate(async ([ids, m]) => {
    const st = await import('/src/lib/ssh/store.ts'), ml = await import('/src/lib/mail/store.ts'), b = await st.loadBook(), a = (await ml.loadBook()).accounts[0];
    const alpha = b.servers.find((x) => x.id === ids.alpha), beta = b.servers.find((x) => x.id === ids.beta);
    const placed = { user: 'ann', site: st.vaultSite(alpha), note: '' }, old = { user: 'bob', site: '', note: 'SSH server beta.example:2222' }, oldMail = { user: a.user, site: '', note: 'Mailbox at imap.example.org' };
    return { placed: st.keptFor(placed, alpha), old: st.keptFor(old, beta), elsewhere: st.keptFor(placed, { ...alpha, host: 'evil.example' }), mail: ml.keptFor(oldMail, a), tricky: st.vaultSite({ user: 'a', host: 'b\x40c', port: 22 }) !== st.vaultSite({ user: 'a\x40b', host: 'c', port: 22 }) };
  }, [ids, MASTER]);
  const fa = await fits(A), fb = await fits(B);
  check('on the device that kept it an entry from before still fits', fa.placed && fa.old && fa.mail && !fa.elsewhere && fa.tricky);
  check('on the other device only an entry that names its place fits', fb.placed && !fb.old && !fb.mail && !fb.elsewhere);

  // The windows show it, and follow.
  await tools(B, true); await B.click('button[name=tool-ssh]'); await B.waitForSelector('[data-server="Alpha"]');
  check('the SSH client of the new device lists the servers', (await B.$$('[data-server]')).length === 3);
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/servers-new-device.png` });
  await B.click('button[name=ssh-keys]'); check('a key that is elsewhere says so', /another of your devices/.test(await B.textContent('[data-key="Only here"]')) && /in the Vault/.test(await B.textContent('[data-key="Vaulted"]')));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/keys-new-device.png` });
  await B.click('button[name=ssh-back]');
  await tools(A); await A.click('button[name=tool-ssh]'); await A.waitForSelector('[data-server="Alpha"]');
  // A change on the new device, through the form.
  await B.click('[data-server="Gamma"] button[name=ssh-edit]'); await B.fill('input[name=ssh-name]', 'Gamma two'); await B.click('button[name=ssh-save]'); await B.waitForSelector('[data-server="Gamma two"]');
  check('a change comes to the first device while its window is open', await A.waitForSelector('[data-server="Gamma two"]', { timeout: 20000 }).then(() => true, () => false));
  check('and what that device sealed for itself stays with it', (await ssh(A)).servers.find((x) => x.id === ids.gamma).sealed === 'SEALED-ON-THE-FIRST-DEVICE' && (await ssh(A)).keys.find((k) => k.id === ids.sealed).sealed === 'SEALED-KEY');
  // Another address: the sealed password belonged to the old one.
  await B.click('[data-server="Gamma two"] button[name=ssh-edit]'); await B.fill('input[name=ssh-host]', 'gamma2.example'); await B.click('button[name=ssh-save]'); await B.waitForSelector('button[name=ssh-new]');
  check('with another address a sealed password is dropped', await until(async () => { const g = (await ssh(A)).servers.find((x) => x.id === ids.gamma); return g.host === 'gamma2.example' && !g.sealed; }));
  // Deleted on one, gone on the other; a key that is only a name elsewhere does not take the real one along.
  await A.click('[data-server="Beta"] button[name=ssh-edit]'); await A.click('button[name=ssh-delete]'); await A.click('button[name=ssh-deleteyes]');
  check('a deleted server goes from the other device', await B.waitForFunction(() => !document.querySelector('[data-server="Beta"]'), null, { timeout: 20000 }).then(() => true, () => false));
  await B.click('button[name=ssh-keys]'); await B.click('[data-key="Only here"] button[name=ssh-dropkey]'); await B.click('button[name=ssh-dropyes]');
  await B.waitForFunction(() => !document.querySelector('[data-key="Only here"]')); await A.waitForTimeout(3000);
  check('deleting the name of a key elsewhere leaves the key where it is kept', (await ssh(A)).keys.some((k) => k.id === ids.sealed && k.sealed === 'SEALED-KEY'));
  await B.click('button[name=ssh-back]');
  // The key of a server is never replaced by what another device says.
  await B.evaluate(async () => { const st = await import('/src/lib/ssh/store.ts'); await st.change((b) => { b.hosts['alpha.example:22'] = { type: 'ssh-ed25519', print: 'SHA256:changed-elsewhere' }; b.servers.find((x) => x.name === 'Alpha').name = 'Alpha one'; }); });
  check('a rename arrives', await A.waitForSelector('[data-server="Alpha one"]', { timeout: 20000 }).then(() => true, () => false));
  check('but the pinned key of the server stays as this device knows it', (await ssh(A)).hosts['alpha.example:22'].print === 'SHA256:alpha-pinned');

  // What a device missed while it was away comes when it asks.
  await B.evaluate(async (nid) => {
    const { secureGet, secureSet } = await import('/src/lib/storage.ts'), b = await secureGet('ssh');
    b.servers.push({ id: nid, name: 'Missed', host: 'missed.example', port: 22, user: 'root', auth: 'password', v: Date.now() });
    await secureSet('ssh', b);
  }, id());
  await A.evaluate(async () => { window.capetown.toolsAsked = 0; await window.capetown.askTools(); });
  check('a device that asks gets what it lacks', await A.waitForSelector('[data-server="Missed"]', { timeout: 20000 }).then(() => true, () => false));

  // Mail and Weather follow as well.
  await B.evaluate(async () => { const ml = await import('/src/lib/mail/store.ts'); await ml.change((b) => { b.accounts[0].name = 'Ann B.'; }); });
  check('a change of a mailbox arrives', await until(async () => (await mail(A)).accounts[0].name === 'Ann B.'));
  check('and the entry of the Vault that this device kept itself is still its own', !(await mail(A)).accounts[0].came && (await mail(A)).accounts[0].vault === entries.box);
  await A.evaluate(async () => { const wx = await import('/src/lib/weather/store.ts'), k = await wx.read(); await wx.write({ ...k, places: k.places.slice(0, 1) }); });
  check('a town taken away goes from the other device', await until(async () => (await weather(B)).places.length === 1));
  await B.evaluate(async () => { const wx = await import('/src/lib/weather/store.ts'), k = await wx.read(); await wx.write({ ...k, got: { x: 1 } }); });
  await A.waitForTimeout(1500); check('a forecast that was fetched is no change of the settings', (await weather(A)).v === (await weather(B)).v);
  // Astro: the town and what the map shows are the same on both; the orbits that a device fetched are its own.
  const astro = (p) => p.evaluate(async () => (await import('/src/lib/astro/store.ts')).read());
  await A.evaluate(async () => { const as = await import('/src/lib/astro/store.ts'), k = await as.read(); await as.write({ ...k, place: { name: 'Lviv', country: 'UA', zone: 'Europe/Kyiv', lat: 49.84, lon: 24.02 }, lines: false }); });
  check('the town and the choices of Astro arrive', await until(async () => { const k = await astro(B); return k.place?.name === 'Lviv' && k.lines === false && k.names === true; }));
  await B.evaluate(async () => { const as = await import('/src/lib/astro/store.ts'), k = await as.read(); await as.write({ ...k, sats: false, orbits: { o: { made: Date.now(), sats: [{ name: 'X', id: 5, epoch: '2026-12-27T00:00:00', mm: 15, ecc: 0.001, inc: 50, node: 1, peri: 2, anom: 3, bstar: 0, dot: 0, ddot: 0 }] }, asked: Date.now() } }); });
  check('and a change goes back, without the orbits', await until(async () => (await astro(A)).sats === false) && !(await astro(A)).orbits && (await astro(A)).v === (await astro(B)).v && !!(await astro(B)).orbits);
  // PDFs: a signature drawn on one device is there to be placed on the other; the PDFs themselves stay where they are.
  const signs = (p) => p.evaluate(async () => (await (await import('/src/lib/pdf/store.ts')).listSigns()).map((x) => `${x.id} ${x.colour} ${x.ink.lines.length}`).join(','));
  await A.evaluate(async () => { const ps = await import('/src/lib/pdf/store.ts'); await ps.keepSign({ id: '11111111-2222-4333-8444-555555555555', colour: '#1a3fa8', ink: { w: 120, h: 40, pen: 1.6, lines: [[4, 30, 40, 8, 70, 32], [60, 20, 110, 22]] } }); });
  check('a signature of PDFs arrives', await until(async () => (await signs(B)) === '11111111-2222-4333-8444-555555555555 #1a3fa8 2'), await signs(B));
  await B.evaluate(async () => { const ps = await import('/src/lib/pdf/store.ts'); await ps.dropSign('11111111-2222-4333-8444-555555555555'); });
  check('and one taken away goes from the other device', await until(async () => (await signs(A)) === ''), await signs(A));
  // Food: who one is (for the day's needs and the alcohol estimate) and the diary itself.
  const foodMe = (p) => p.evaluate(async () => (await import('/src/lib/food/store.ts')).readMe());
  const foodDay = (p) => p.evaluate(async () => { const fs = await import('/src/lib/food/store.ts'); return (await fs.entriesOf([fs.dayOf(Date.now())])).map((e) => `${e.name} ${e.g}`).sort().join(); });
  await A.evaluate(async () => { const fs = await import('/src/lib/food/store.ts'); await fs.writeMe({ sex: 'f', kg: 64, cm: 170, born: 1990, move: 2, country: 'DE', fresh: true }); const t = Date.now(), n = [52, 0.3, 0.2, 0, 14, 10, 2.4, 1, 0, 86, 0];
    await fs.saveEntries([{ id: crypto.randomUUID(), day: fs.dayOf(t), t, name: 'Apple', g: 180, n }, { id: crypto.randomUUID(), day: fs.dayOf(t), t, name: 'Bread', g: 56, n }]); });
  check('the details of Food arrive', await until(async () => { const m = await foodMe(B); return m.kg === 64 && m.country === 'DE' && m.fresh === true; }));
  check('and the diary of the day', await until(async () => (await foodDay(B)) === 'Apple 180,Bread 56'), await foodDay(B));
  await B.evaluate(async () => { const fs = await import('/src/lib/food/store.ts'), day = fs.dayOf(Date.now()), l = await fs.entriesOf([day]); await fs.dropEntries([{ id: l.find((e) => e.name === 'Bread').id, day }]); await fs.saveEntries([{ ...l.find((e) => e.name === 'Apple'), g: 90 }]); });
  check('an entry deleted and one changed on the other device go back', await until(async () => (await foodDay(A)) === 'Apple 90'), await foodDay(A));
  await B.evaluate(async () => { const ts = await import('/src/lib/tester/store.ts'); await ts.change((k) => { k.suites[0].steps[0].name = 'Is it up'; }); });
  check('a change of a suite arrives', await until(async () => (await tester(A)).suites[0]?.steps[0].name === 'Is it up'));
  await B.evaluate(async () => { const db = await import('/src/lib/db/store.ts'); await db.change((k) => { k.conns[0].database = 'orders'; k.kept = []; }); });
  check('a change of a database connection arrives, and a statement no longer kept goes', await until(async () => { const k = await dbBook(A); return k.conns[0]?.database === 'orders' && k.kept.length === 0; }));
  // The tools that fill the whole browser window (ui/Full.tsx) do so on each computer.
  await A.evaluate(async () => (await import('/src/lib/fullWindow.ts')).setFull('calendar', true));
  await A.evaluate(async () => { (await import('/src/lib/mailCols.ts')).putCols('300 0'); await (await import('/src/lib/mail/unfold.ts')).keepUnfolded('box', ['\nTrips']); });
  check('a tool that fills the whole window does so on the other device', await until(() => B.evaluate(() => localStorage.getItem('capetown.full') === 'calendar'), 60000));
  check('the widths of the columns in Mail and the folders open in it came too', await until(() => B.evaluate(async () => localStorage.getItem('capetown.mailcols') === '300 0' && (await (await import('/src/lib/mail/unfold.ts')).unfolded('box')).join() === '\nTrips'), 60000));
  await A.evaluate(async () => { const db = await import('/src/lib/db/store.ts'); await db.change((k) => { k.conns = []; }); });
  check('a deleted database connection goes from the other device', await until(async () => (await dbBook(B)).conns.length === 0));
  await A.evaluate(async () => { const ts = await import('/src/lib/tester/store.ts'); await ts.change((k) => { k.suites = []; }); });
  check('a deleted suite goes from the other device', await until(async () => (await tester(B)).suites.length === 0));
  // Towns from before the devices shared them: two devices that each chose their own end with all of them.
  const before = (p, places) => p.evaluate(async (places) => { const { secureSet } = await import('/src/lib/storage.ts'); await secureSet('weather', { places, at: null, temp: 'c', wind: 'kmh', got: {} }); }, places);
  await before(A, [{ name: 'Graz', country: 'AT', zone: 'Europe/Vienna', lat: 47.07, lon: 15.44 }, { name: 'Bonn', country: 'DE', zone: 'Europe/Berlin', lat: 50.73, lon: 7.1 }]);
  await before(B, [{ name: 'Odesa', country: 'UA', zone: 'Europe/Kyiv', lat: 46.48, lon: 30.73 }]);
  await A.waitForTimeout(50);
  await B.evaluate(async () => { window.capetown.toolsAsked = 0; await window.capetown.askTools(); });
  const names = async (p) => (await weather(p)).places.map((x) => x.name).sort().join(',');
  check('towns chosen before the update reach the other device, and nobody loses theirs', await until(async () => (await names(A)) === 'Bonn,Graz,Odesa' && (await names(B)) === 'Bonn,Graz,Odesa', 30000));
  check('and both hold the same version', (await weather(A)).v === (await weather(B)).v);
  // One device alone has such towns, the other none at all.
  // What the two still tell each other about the towns above must have arrived, or it comes after the change made here.
  await A.waitForTimeout(2500);
  await B.evaluate(async () => { const { secureDelete } = await import('/src/lib/storage.ts'); await secureDelete('weather'); });
  await before(A, [{ name: 'Turin', country: 'IT', zone: 'Europe/Rome', lat: 45.07, lon: 7.69 }]);
  await B.evaluate(async () => { window.capetown.toolsAsked = 0; await window.capetown.askTools(); });
  check('towns from before the update come to a device that has none', await until(async () => (await names(B)) === 'Turin', 30000), `${await names(A)} / ${await names(B)}`);
  // Nonsense from another device is not taken.
  const bad = await A.evaluate(async () => {
    const st = await import('/src/lib/ssh/store.ts'), n = (await st.loadBook()).servers.length, u = () => crypto.randomUUID(), now = Date.now();
    await st.takeSsh([
      { k: 'ssh.server', id: u(), v: now, d: { name: 'x', host: 'a b', port: 22, user: 'r', auth: 'password' } },
      { k: 'ssh.server', id: u(), v: now + 3 * 86400000, d: { name: 'x', host: 'ok.example', port: 22, user: 'r', auth: 'password' } },
      { k: 'ssh.server', id: 'not-an-id', v: now, d: { name: 'x', host: 'ok.example', port: 22, user: 'r', auth: 'password' } },
      { k: 'ssh.server', id: u(), v: now, d: { name: 'x', host: 'ok.example', port: 22, user: 'r', auth: 'password', vault: 'x', sealed: 'S', password: 'P' } },
      { k: 'ssh.server', id: u(), v: now, d: { name: 'x', host: 'ok.example', port: 0, user: 'r', auth: 'password' } },
    ]);
    const b = await st.loadBook();
    return b.servers.length === n && !JSON.stringify(b).includes('"password":"P"');
  });
  check('a list with nonsense in it changes nothing', bad);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
