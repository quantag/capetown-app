// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the Monitor, against a web site and an SSH server that this test plays itself. Adding a site and a
// server, what a check says (fine, an error page, nothing there), the history, checks by themselves while the window
// is open, the look inside a server through the SSH client (and where it stops: an unknown key, a changed key, a
// password that would have to be typed), a phone, what the server's route refuses, and the list for other devices.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const req = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url));
const { Server, utils } = req('ssh2');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080', SHOTS = process.env.SHOTS ?? '';
const errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const s = Date.now(), W = '.modal.monitor';

// ---------- a web site ----------
const site = { mode: 'ok', asked: [] };
const web = createServer((q, r) => {
  site.asked.push({ url: q.url, method: q.method, agent: q.headers['user-agent'], cookie: q.headers.cookie, auth: q.headers.authorization });
  if (q.url === '/health') { r.writeHead(site.health === 'broken' ? 500 : 200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ status: site.health ?? 'UP', checks: { db: { status: 'UP' } }, secret: 'words of the service' })); }
  r.writeHead(site.mode === 'down' ? 503 : q.url === '/gone' ? 404 : 200, { 'content-type': 'text/html' });
  r.end('<h1>secret words of the page</h1>');
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const WEB = `http://127.0.0.1:${web.address().port}`;
// A port where nothing listens.
const closed = createServer(); await new Promise((r) => closed.listen(0, '127.0.0.1', r)); const CLOSED = closed.address().port; await new Promise((r) => closed.close(r));

// ---------- an SSH server ----------
const ANSWER = `@up\n864000.5 1\n@load\n0.42 0.36 0.30 1/200 999\n@cpu\n4\n@mem\nMemTotal:       16000000 kB\nMemAvailable:   10000000 kB\nSwapTotal:             0 kB\nSwapFree:              0 kB\n@disk\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/sda1 100000000 91000000 9000000 91% /\n/dev/sdb1 500000000 100000000 400000000 20% /data\n@os\nLinux 6.8.0-51-generic\nUbuntu 24.04.1 LTS\n@failed\nnginx.service loaded failed failed A web server\n@restart\n@end\n`;
const seen = { tries: [], keys: new Set(), commands: [], shells: 0 };
const srv = new Server({ hostKeys: [generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })] }, (c) => {
  c.on('error', () => {});
  c.on('authentication', (x) => {
    seen.tries.push(`${x.username}/${x.method}`);
    if (x.username === 'ann') return x.method === 'password' && x.password === 'right' ? x.accept() : x.reject(['password']);
    if (x.method !== 'publickey') return x.reject(['publickey']);
    const k = [...seen.keys].map((p) => utils.parseKey(p)).find((p) => p.type === x.key.algo && p.getPublicSSH().equals(x.key.data));
    return k && (!x.signature || k.verify(x.blob, x.signature, x.hashAlgo) === true) ? x.accept() : x.reject(['publickey']);
  });
  c.on('ready', () => c.on('session', (accept) => {
    const ses = accept();
    ses.on('pty', (a) => a?.());
    ses.on('shell', (a) => { seen.shells++; a().write('Welcome\r\n$ '); });
    ses.on('exec', (a, _r, info) => { seen.commands.push(info.command); const io = a(); io.stderr.write('a warning that is not part of the answer\n'); io.write(ANSWER); io.exit(0); io.end(); });
  }));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const SSH = srv.address().port;

const b = await chromium.launch();
const tools = async (p, phone) => { if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-development]'); };
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
}
const state = (p, x) => p.waitForSelector(`${W}[data-monitor=${x}]`);
const row = (p, name) => p.locator(`${W} button[name=mon-row]`, { hasText: name });
const level = (p, name, want) => p.waitForFunction(([n, l]) => [...document.querySelectorAll('.modal.monitor button[name=mon-row]')].some((r) => r.textContent.includes(n) && r.dataset.level === l && !r.dataset.busy), [name, want], { timeout: 20_000 }).then(() => true, () => false);
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {}) : null);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/monitor/store.ts')).read());
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.monitor'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });
const reset = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });

try {
  await reset();
  const A = await open({ viewport: { width: 1200, height: 800 } }, `mon${s}@x.com`);
  await tools(A); await A.click('button[name=tool-monitor]'); await state(A, 'empty');
  check('an empty Monitor says what it is for and asks nothing', /sites and servers are up/.test(await A.textContent(W)) && site.asked.length === 0);
  await shot(A, 'test-empty');

  // A web site.
  await A.click('button[name=mon-add-web]'); await state(A, 'form');
  await A.fill('input[name=mon-url]', 'not a site'); await A.click('button[name=mon-save]');
  check('what is no web address is said', /not a web address/.test(await A.textContent(`${W} .monform .error`)));
  await A.fill('input[name=mon-url]', `${WEB}/`); await A.fill('input[name=mon-name]', 'My shop'); await A.click('button[name=mon-save]');
  await state(A, 'list');
  check('a new site is checked at once and answers', await level(A, 'My shop', 'ok'));
  check('the site got one plain GET, with nothing of the account', site.asked.length === 1 && site.asked[0].method === 'GET' && site.asked[0].url === '/' && site.asked[0].agent === 'GateCape-Monitor/1.0 (+https://gatecape.com/apps/tools/monitor/)' && !site.asked[0].cookie && !site.asked[0].auth, JSON.stringify(site.asked));
  check('the top says so', /It answers/.test(await A.textContent(`${W} [data-montop]`)));

  await A.click('button[name=mon-add]'); await A.fill('input[name=mon-url]', `${WEB}/gone`); await A.fill('input[name=mon-name]', 'Old page'); await A.click('button[name=mon-save]');
  check('a page that is not there is bad', await level(A, 'Old page', 'bad') && /404 \(Page not found\)/.test(await row(A, 'Old page').textContent()));
  await A.click('button[name=mon-add]'); await A.fill('input[name=mon-url]', `http://127.0.0.1:${CLOSED}/`); await A.fill('input[name=mon-name]', 'Nothing there'); await A.click('button[name=mon-save]');
  check('a port where nothing listens', await level(A, 'Nothing there', 'bad') && /refused/.test(await row(A, 'Nothing there').textContent()));
  check('the top counts them', /2 of 3 do not answer/.test(await A.textContent(`${W} [data-montop]`)), await A.textContent(`${W} [data-montop]`));

  // One site: its facts, a check on a press, the history.
  site.mode = 'down';
  await row(A, 'My shop').click(); await state(A, 'one');
  check('one site shows status and time', /Status\s*200/.test(await A.textContent(`${W} .monfacts`)) && /Answer in/.test(await A.textContent(`${W} .monfacts`)));
  await A.click('button[name=mon-check]');
  await A.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'bad');
  check('a site that breaks is bad at the next check', /503 \(Service unavailable\)/.test(await A.textContent(`${W} [data-monone]`)));
  site.mode = 'ok';
  await A.click('button[name=mon-check]');
  await A.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'ok');
  const k1 = await kept(A), shop = k1.list.find((w) => w.name === 'My shop');
  check('the checks are kept, in order', k1.marks[shop.id].map((m) => m.level).join() === 'ok,bad,ok' && /Of 3 checks\s*66.7% good/.test(await A.textContent(`${W} .monfacts`)), JSON.stringify(k1.marks[shop.id]));
  check('nothing of the page itself is kept', !JSON.stringify(k1).includes('secret words'));

  // Change and remove.
  await A.click('button[name=mon-edit]'); await A.fill('input[name=mon-name]', 'The shop'); await A.click('button[name=mon-save]'); await state(A, 'one');
  check('a new name keeps the history', (await kept(A)).marks[shop.id].length === 3 && (await A.textContent(`${W} header b`)) === 'The shop');
  await A.click('button[name=mon-back]'); await row(A, 'Old page').click(); await A.click('button[name=mon-drop]'); await A.click('button[name=mon-dropyes]'); await state(A, 'list');
  check('a removed one is gone with its checks', !(await kept(A)).list.some((w) => w.name === 'Old page') && Object.keys((await kept(A)).marks).length === 2);

  // By itself while the window is open.
  const before = site.asked.length;
  await A.evaluate(async () => { const m = await import('/src/lib/monitor/store.ts'); await m.change((k) => { for (const id of Object.keys(k.marks)) for (const x of k.marks[id]) x.t -= 400; }); });
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-monitor]'); await state(A, 'list');
  await A.waitForFunction(() => [...document.querySelectorAll('.modal.monitor button[name=mon-row]')].every((r) => !r.dataset.busy)); await A.waitForTimeout(300);
  check('what is older than five minutes is checked when the window opens', site.asked.length === before + 1, `${site.asked.length - before}`);
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-monitor]'); await state(A, 'list'); await A.waitForTimeout(600);
  check('and what is fresh is not asked again', site.asked.length === before + 1);
  await A.click('button[name=mon-every-15]');
  await A.waitForSelector('button[name=mon-every-15].on');
  check('how often is kept', (await kept(A)).every === 15);
  await A.click('button[name=mon-every-1440]'); await A.waitForSelector('button[name=mon-every-1440].on');
  check('longer times can be chosen: 30 min, 1 h, 24 h', (await kept(A)).every === 1440 && (await A.$$eval('.modal.monitor .seg[aria-label="How often"] button', (b) => b.map((x) => x.textContent).join('|'))) === '1 min|5 min|15 min|30 min|1 h|24 h');
  await A.setViewportSize({ width: 360, height: 740 }); await A.waitForTimeout(200);
  check('the six times fit a narrow phone', await A.evaluate(() => { const m = document.querySelector('.modal.monitor'), s = m.querySelector('.seg[aria-label="How often"]').getBoundingClientRect(), b = m.getBoundingClientRect(); return s.left >= b.left && s.right <= b.right + 0.5 && document.documentElement.scrollWidth <= innerWidth; }));
  await shot(A, 'monitor-every');
  await A.setViewportSize({ width: 1200, height: 800 });
  await A.click('button[name=mon-every-15]'); await A.waitForSelector('button[name=mon-every-15].on');

  // A server by its address.
  await A.click('button[name=mon-add]'); await A.click('button[name=mon-kind-ssh]');
  await A.fill('input[name=mon-host]', '127.0.0.1'); await A.fill('input[name=mon-port]', String(SSH)); await A.fill('input[name=mon-name]', 'Box'); await A.click('button[name=mon-save]');
  check('a server answers at its SSH port', await level(A, 'Box', 'ok'));
  await row(A, 'Box').click(); await state(A, 'one');
  check('with its greeting, and nobody signed in', /Greets as\s*ssh2js/.test(await A.textContent(`${W} .monfacts`)) && seen.tries.length === 0, await A.textContent(`${W} .monfacts`));
  check('with no server of the SSH client there is no look inside', !!(await A.$(`${W} [data-nolook]`)) && !(await A.$('button[name=mon-look]')));
  await A.click('button[name=mon-back]');
  await A.click('button[name=mon-add]'); await A.click('button[name=mon-kind-ssh]'); await A.fill('input[name=mon-host]', '127.0.0.1'); await A.fill('input[name=mon-port]', String(web.address().port)); await A.fill('input[name=mon-name]', 'Not SSH'); await A.click('button[name=mon-save]');
  check('a web server at that port is no SSH server', await level(A, 'Not SSH', 'bad') && /not as an SSH server/.test(await row(A, 'Not SSH').textContent()));
  await shot(A, 'test-list');

  // The look inside, through the SSH client.
  const made = await A.evaluate(async ([port]) => {
    const c = await import('/src/lib/ssh/client.ts'), st = await import('/src/lib/ssh/store.ts');
    const k = await c.makeKey('test'), key = crypto.randomUUID(), byKey = crypto.randomUUID(), byWord = crypto.randomUUID();
    await st.change((b) => {
      b.keys.push({ id: key, name: 'Test key', type: k.type, public: k.public, print: k.print, text: k.private, locked: false });
      b.servers.push({ id: byKey, name: 'Beta', host: '127.0.0.1', port, user: 'key', auth: 'key', keyId: key }, { id: byWord, name: 'Gamma', host: '127.0.0.1', port, user: 'ann', auth: 'password' });
    });
    return { public: k.public, byKey, byWord };
  }, [SSH]);
  seen.keys.add(made.public);
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-monitor]'); await state(A, 'list');
  await A.click('button[name=mon-add]'); await A.click('button[name=mon-kind-ssh]'); await A.selectOption('select[name=mon-ssh]', made.byKey); await A.click('button[name=mon-save]');
  check('a server of the SSH client comes with its name', await level(A, 'Beta', 'ok'));
  await row(A, 'Beta').click(); await state(A, 'one');
  await A.click('button[name=mon-look]');
  await A.waitForSelector(`${W} [data-lookerr]`);
  check('a server whose key was never checked is not signed in to', /check its key there/.test(await A.textContent(`${W} [data-lookerr]`)) && seen.tries.length === 0);

  // The first connection, in the SSH client: there the key is shown and accepted.
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-ssh]'); await A.waitForSelector('button[name=ssh-new]');
  await A.click('[data-server="Beta"] button[name=ssh-connect]'); await A.click('button[name=ssh-hostyes]'); await A.waitForSelector('.sxterm:not([hidden])[data-ssh=open]');
  await A.click('.sxwin button[aria-label="Close"]'); await A.click('button[name=ssh-leave]'); await A.waitForSelector('.sxwin', { state: 'detached' });
  const tries = seen.tries.length;
  await A.click('button[name=tool-monitor]'); await state(A, 'list'); await row(A, 'Beta').click(); await A.click('button[name=mon-look]');
  await A.waitForSelector(`${W} [data-inside=warn]`);
  const inside = await A.textContent(`${W} .moninside`);
  check('the look inside shows time, load and system', /Running for\s*10 days/.test(inside) && /0\.42\s+0\.36\s+0\.30/.test(inside) && /Ubuntu 24\.04\.1 LTS/.test(inside), inside);
  check('memory and disks', /Memory/.test(inside) && /5\.7 GB of 15\.3 GB in use/.test(inside) && /Disk \/data/.test(inside) && /381 GB free of 477 GB/.test(inside), inside);
  check('and what to look at', /The disk at \/ is 91% full/.test(inside) && /A service has failed: nginx\.service/.test(inside));
  check('it ran the one command, with no terminal', seen.commands.length === 1 && seen.commands[0].includes('cat /proc/loadavg') && seen.shells === 1 && seen.tries.length > tries, JSON.stringify([seen.commands.length, seen.shells]));
  check('the look is kept on the device', !!(await kept(A)).inside[(await kept(A)).list.find((w) => w.name === 'Beta').id]?.got.disks.length);
  await shot(A, 'test-inside');

  // Where it stops.
  const triesNow = seen.tries.length;
  await A.evaluate(async () => { const st = await import('/src/lib/ssh/store.ts'); await st.change((b) => { for (const h of Object.values(b.hosts)) h.print = 'SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; }); });
  await A.click('button[name=mon-look]'); await A.waitForSelector(`${W} [data-lookerr]`);
  check('a changed key stops the look before anything is sent', /another key/.test(await A.textContent(`${W} [data-lookerr]`)) && seen.tries.length === triesNow && seen.commands.length === 1);
  await A.evaluate(async ([id]) => {
    const st = await import('/src/lib/ssh/store.ts'), m = await import('/src/lib/monitor/store.ts');
    // Back to the key that the server has: the SSH client's own connection wrote it.
    await st.change((b) => { delete b.hosts[Object.keys(b.hosts)[0]]; });
    await m.change((k) => { k.list.push({ id: crypto.randomUUID(), kind: 'ssh', name: 'Gamma', host: '127.0.0.1', port: k.list.find((w) => w.name === 'Beta').port, ssh: id }); });
  }, [made.byWord]);
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-ssh]'); await A.waitForSelector('button[name=ssh-new]');
  await A.click('[data-server="Beta"] button[name=ssh-connect]'); await A.click('button[name=ssh-hostyes]'); await A.waitForSelector('.sxterm:not([hidden])[data-ssh=open]');
  await A.click('.sxwin button[aria-label="Close"]'); await A.click('button[name=ssh-leave]'); await A.waitForSelector('.sxwin', { state: 'detached' });
  await A.click('button[name=tool-monitor]'); await state(A, 'list'); await row(A, 'Gamma').click(); await A.click('button[name=mon-look]');
  await A.waitForSelector(`${W} [data-lookerr]`);
  check('a password that would have to be typed is not asked for here', /only with a password or a key from the Vault/.test(await A.textContent(`${W} [data-lookerr]`)) && !seen.tries.includes('ann/password'), await A.textContent(`${W} [data-lookerr]`));

  // What goes to the person's other devices, and what comes from them.
  const sync = await A.evaluate(async () => {
    const m = await import('/src/lib/monitor/store.ts'), items = await m.monitorItems(), shop = items.find((i) => i.d?.name === 'The shop');
    const took = await m.takeMonitor([{ k: 'monitor', id: shop.id, v: Date.now() + 1000, d: { kind: 'web', name: 'Shop, renamed there', url: shop.d.url } }, { k: 'monitor', id: crypto.randomUUID(), v: Date.now(), d: { kind: 'web', name: 'x', url: 'javascript:alert(1)' } }, { k: 'monitor', id: crypto.randomUUID(), v: Date.now(), d: { kind: 'ssh', name: 'y', host: 'a b', port: 22 } }]);
    const k = await m.read();
    return { items, took, names: k.list.map((w) => w.name), marks: k.marks[shop.id].length };
  });
  check('the list goes to the other devices without results', sync.items.every((i) => i.k === 'monitor' && (i.gone || (i.d && !('marks' in i.d)))) && !JSON.stringify(sync.items).includes('"level"') && sync.items.some((i) => i.gone));
  check('a change from another device is taken, with the checks kept, and nonsense is not', sync.took && sync.names.includes('Shop, renamed there') && !sync.names.includes('x') && !sync.names.includes('y') && sync.marks >= 3, JSON.stringify(sync.names));
  await A.waitForFunction(() => [...document.querySelectorAll('.modal.monitor')].length === 1); await A.click('button[name=mon-back]');
  check('an open window shows it', await row(A, 'Shop, renamed there').count() === 1);

  // What the server's route refuses.
  const token = await A.evaluate(async () => (await import('/src/lib/api.ts')).getToken());
  const ask = (body, t = token) => fetch(`${API}/probe`, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json().catch(() => ({}))]);
  check('nobody without an account', (await ask({ kind: 'web', url: `${WEB}/` }, null))[0] === 401);
  check('no other protocol, no user in the address, no low port', (await Promise.all([ask({ kind: 'web', url: 'ftp://127.0.0.1/' }), ask({ kind: 'web', url: `http://u:p\x40127.0.0.1:${web.address().port}/` }), ask({ kind: 'web', url: 'http://127.0.0.1:25/' }), ask({ kind: 'tcp', host: '127.0.0.1', port: 80 })])).every((r) => r[0] === 400));
  const good = await ask({ kind: 'web', url: `${WEB}/` });
  check('the answer is a status and a time, nothing of the page', good[0] === 200 && JSON.stringify(Object.keys(good[1]).sort()) === '["ms","status","up"]', JSON.stringify(good));
  check('a name that does not exist', JSON.stringify((await ask({ kind: 'web', url: 'http://no-such-name.invalid/' }))[1]) === '{"up":false,"why":"name"}');
  await reset();
  let refused = 0;
  for (let i = 0; i < 16; i++) if ((await ask({ kind: 'web', url: `${WEB}/` }))[0] === 429) refused++;
  check('one site is not asked more than a dozen times a minute', refused === 4, String(refused));
  await reset();

  // A phone.
  const P = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }, `monp${s}@x.com`);
  await tools(P, true); await P.click('button[name=tool-monitor]'); await state(P, 'empty');
  check('the empty Monitor fits a phone', await fits(P));
  await P.click('button[name=mon-add-web]'); await P.fill('input[name=mon-url]', `${WEB}/a/rather/long/address/of/a/page/that/must/not/push/the/window/wider?with=a&long=query`); await P.click('button[name=mon-save]'); await state(P, 'list');
  await P.waitForFunction(() => document.querySelector('.modal.monitor button[name=mon-row]')?.dataset.level === 'ok');
  check('the list fits a phone', await fits(P)); await shot(P, 'test-phone');
  await P.click('button[name=mon-row]'); await state(P, 'one');
  check('one site fits a phone', await fits(P));

  // The third kind: the API of a service, by its health address.
  await A.click('button[name=mon-add]'); await state(A, 'form');
  check('adding starts with the choice of three kinds', await A.locator(`${W} .monform .seg button`).count() === 3);
  await A.click('button[name=mon-kind-api]');
  await A.fill('input[name=mon-url]', `${WEB}/health`); await A.fill('input[name=mon-name]', 'Orders API');
  await A.fill('input[name=mon-status]', '99'); await A.click('button[name=mon-save]');
  check('a status that is none is said', /number from 100 to 599/.test(await A.textContent(`${W} .monform .error`)));
  await A.fill('input[name=mon-status]', ''); await A.selectOption('select[name=mon-how]', 'json');
  await A.fill('input[name=mon-path]', 'checks[0]'); await A.click('button[name=mon-save]');
  check('a field that is not written as one is said', /names with dots/.test(await A.textContent(`${W} .monform .error`)));
  await A.fill('input[name=mon-path]', 'status'); await A.fill('input[name=mon-equals]', 'UP');
  await shot(A, 'test-api-form');
  const askedApi = site.asked.length;
  await A.click('button[name=mon-save]'); await state(A, 'list');
  check('an API whose answer holds the value is fine', await level(A, 'Orders API', 'ok'));
  check('it got one GET with no key', site.asked.length === askedApi + 1 && site.asked.at(-1).url === '/health' && site.asked.at(-1).method === 'GET' && !site.asked.at(-1).auth && !site.asked.at(-1).cookie);
  await row(A, 'Orders API').click(); await state(A, 'one');
  check('one API says what it is asked to be like', /It is well when it answers with a status from 200 to 299, and in the answer status is UP\./.test(await A.textContent(`${W} [data-want]`)));
  site.health = 'DEGRADED';
  await A.click('button[name=mon-check]');
  await A.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'bad');
  check('another value is bad, and said', /In its answer status is not UP\./.test(await A.textContent(`${W} [data-monone]`)), await A.textContent(`${W} [data-monone]`));
  site.health = 'broken';
  await A.click('button[name=mon-check]');
  await A.waitForFunction(() => /500/.test(document.querySelector('.modal.monitor [data-monone]')?.textContent ?? ''));
  check('an error status is bad', /It answers with 500 \(Server error\), not with a status from 200 to 299\./.test(await A.textContent(`${W} [data-monone]`)), await A.textContent(`${W} [data-monone]`));
  delete site.health;
  await shot(A, 'test-api');
  check('nothing of the answer is kept', !JSON.stringify(await kept(A)).includes('words of the service'));
  await A.click('button[name=mon-edit]'); await state(A, 'form');
  check('changing it shows what was set', await A.inputValue('input[name=mon-path]') === 'status' && await A.inputValue('input[name=mon-equals]') === 'UP' && await A.inputValue('select[name=mon-how]') === 'json');
  await A.selectOption('select[name=mon-how]', 'text'); await A.fill('input[name=mon-text]', '"status":"UP","checks"'); await A.fill('input[name=mon-ms]', '5000'); await A.click('button[name=mon-save]'); await state(A, 'one');
  await A.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'ok');
  check('a text in the answer works as well', /within 5000 ms, and the answer holds/.test(await A.textContent(`${W} [data-want]`)));
  const api1 = await ask({ kind: 'api', url: `${WEB}/health`, want: { path: 'checks.db.status', equals: 'UP' } });
  check('the route says yes or no, and nothing of the answer', api1[0] === 200 && api1[1].match === true && JSON.stringify(Object.keys(api1[1]).sort()) === '["match","ms","status","up"]', JSON.stringify(api1));
  const api2 = await ask({ kind: 'api', url: `${WEB}/health`, want: { path: 'checks.cache', equals: 'UP' } });
  check('a field that is not there', api2[1].match === false && api2[1].miss === 'field' && !JSON.stringify(api2).includes('words'), JSON.stringify(api2));
  check('no header, no key and no other method can be asked for', (await Promise.all([ask({ kind: 'api', url: `${WEB}/health`, want: { text: 'UP', header: 'x' } }), ask({ kind: 'api', url: `${WEB}/health`, headers: { authorization: 'Bearer x' }, want: { text: 'x', path: 'a', equals: 'b' } }), ask({ kind: 'api', url: `${WEB}/health`, want: { path: 'a[0]', equals: '' } })])).every((r) => r[0] === 400));
  // Alerts for it, by the same rules.
  await A.waitForSelector(`${W} [data-alert=off] input[name=mon-alert]:not([disabled])`);
  await A.click('input[name=mon-alert]'); await A.waitForSelector(`${W} [data-alert=on]`);
  const runApi = async () => (await (await fetch(`${API}/dev/watches-run`, { method: 'POST' })).json()).notes.map((n) => n.note);
  const wApi = async () => (await (await fetch(`${API}/probe/watches`, { headers: { authorization: `Bearer ${token}` } })).json()).watches;
  check('the server watches the API with what its answer must hold', (await wApi()).length === 1 && (await wApi())[0].kind === 'api' && (await wApi())[0].want.text === '"status":"UP","checks"' && (await runApi()).length === 0, JSON.stringify(await wApi()));
  site.health = 'DOWN';
  const apiDown = [...await runApi(), ...await runApi()];
  check('a wrong answer twice in a row is an alert', apiDown.length === 1 && apiDown[0].s === 'down', JSON.stringify(apiDown));
  delete site.health;
  const apiUp = [...await runApi(), ...await runApi()];
  check('and right again is told', apiUp.length === 1 && apiUp[0].s === 'up', JSON.stringify(apiUp));
  await A.click('input[name=mon-alert]'); await A.waitForSelector(`${W} [data-alert=off]`);
  await A.click('button[name=mon-back]'); await state(A, 'list');

  // A server that reports by itself: for one that cannot be reached from outside.
  const bt = (method, path, body, t = token) => fetch(`${API}/probe/beats${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => [r.status, await r.json().catch(() => ({}))]);
  const beatsRun = async (ago, ours) => (await (await fetch(`${API}/dev/beats-run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ago, ours }) })).json()).notes.map((n) => n.note).filter((n) => n.t === 'beat');
  const call = (url, init) => fetch(url, init).then((r) => r.status);
  await fetch(`${API}/dev/beats-run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ago: 0, ours: false, clear: true }) });
  await row(A, 'Box').click(); await state(A, 'one');
  await A.waitForSelector(`${W} [data-beat=off] input[name=mon-beat]:not([disabled])`);
  check('reporting is off and says what it means', /keeps the name of this entry for the alert and the time of the last call/.test(await A.textContent(`${W} [data-beat]`)) && /sees the address the calls come from, but does not keep it/.test(await A.textContent(`${W} [data-beat]`)) && (await bt('GET', ''))[1].beats.length === 0);
  await A.click('input[name=mon-beat]'); await A.waitForSelector(`${W} [data-cron]`);
  const cron = await A.textContent(`${W} [data-cron] pre`), url1 = cron.split(' ').at(-1);
  check('turned on, there is one line for cron', new RegExp(`^\\* \\* \\* \\* \\* curl -fsS -m 10 -o /dev/null ${API.replace(/[.]/g, '\\.')}/beat/[A-Za-z0-9_-]{43}$`).test(cron), cron.replace(/beat\/.*/, 'beat/...'));
  const b1 = (await bt('GET', ''))[1];
  check('the server has the label and no report yet', b1.beats.length === 1 && b1.beats[0].name === 'Box' && b1.beats[0].lastAt === null && b1.max === 10 && !JSON.stringify(b1).includes(url1.slice(-43)) && await A.getAttribute(`${W} [data-beat]`, 'data-beat') === 'wait', JSON.stringify(b1).slice(0, 200));
  await shot(A, 'test-beat');
  check('a server that never reported is not called silent', (await beatsRun(5000, false)).length === 0);
  check('the call is taken, with nothing else needed', await call(url1) === 204 && await call(url1, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'not json at all' }) === 204);
  check('a token that is none is not found', await call(`${API}/beat/${'A'.repeat(43)}`) === 404 && await call(`${API}/beat/short`) === 404 && await call(`${API}/beat/${url1.slice(-43)}x`) === 404 && await call(`${url1}/`) === 404 && await call(`${url1}/x/y`) === 404);
  check('the server knows the time of the call', (await bt('GET', ''))[1].beats[0].lastAt > Date.now() / 1000 - 60 && (await beatsRun(0, false)).length === 0);
  check('silence that may be our own is held back', (await beatsRun(400, true)).length === 0 && (await bt('GET', ''))[1].beats[0].down === false);
  const silent = await beatsRun(0, false), silent2 = await beatsRun(0, false);
  check('five minutes of silence are told once, with the label', silent.length === 1 && JSON.stringify(silent[0]) === JSON.stringify({ t: 'beat', l: 'Box', s: 'down' }) && silent2.length === 0 && (await bt('GET', ''))[1].beats[0].down === true, JSON.stringify([silent, silent2]));
  await reset();
  await call(url1); await new Promise((r) => setTimeout(r, 400));
  const again = await beatsRun(0, false);
  check('the next call is told as "reports again"', again.length === 1 && again[0].s === 'up' && again[0].l === 'Box' && (await bt('GET', ''))[1].beats[0].down === false, JSON.stringify(again));
  check('a hold lets go by itself after a quarter of an hour', (await beatsRun(600, true)).length === 0 && (await beatsRun(700, true)).length === 1);
  await reset(); await call(url1); await new Promise((r) => setTimeout(r, 400)); await beatsRun(0, false);
  // The line is shown once; a new address replaces the old one.
  await A.click('button[name=mon-back]'); await state(A, 'list');
  check('the list marks a reporting server', await row(A, 'Box').locator('.monbell').count() === 1);
  await row(A, 'Box').click(); await state(A, 'one'); await A.waitForSelector(`${W} [data-beat=on]`);
  check('later the line is not shown again', !(await A.$(`${W} [data-cron]`)) && /Last report at/.test(await A.textContent(`${W} [data-beatsay]`)));
  await A.click('button[name=mon-cron-new]'); await A.waitForSelector(`${W} [data-cron]`);
  const url2 = (await A.textContent(`${W} [data-cron] pre`)).split(' ').at(-1);
  await reset();
  check('a new address replaces the old one', url2 !== url1 && await call(url1) === 404 && await call(url2) === 204);
  // What the routes refuse, and the limits.
  const id2 = () => crypto.randomUUID();
  check('nobody without an account, and not another account', (await bt('GET', '', null, null))[0] === 401 && (await bt('PUT', `/${id2()}`, { name: 'x', fresh: true }, null))[0] === 401 && (await bt('DELETE', `/${b1.beats[0].id}`, null, 'not-a-token'))[0] === 401);
  const made2 = [];
  for (let i = 0; i < 10; i++) made2.push(await bt('PUT', `/${id2()}`, { name: `n${i}`, fresh: true }));
  check('ten at most for one account', made2.filter((r) => r[0] === 200 && /\/beat\/[A-Za-z0-9_-]{43}$/.test(r[1].url)).length === 9 && made2[9][0] === 409 && made2[9][1].code === 'full', JSON.stringify(made2.map((r) => r[0])));
  check('a label with a line break is refused', (await bt('PUT', `/${(await bt('GET', ''))[1].beats[0].id}`, { name: 'a\nb' }))[0] === 400);
  await reset();
  let misses = 0, refusedAt = -1;
  for (let i = 0; i < 34; i++) { const st = await call(`${API}/beat/${'B'.repeat(43)}`); if (st === 404) misses++; else if (refusedAt < 0) refusedAt = i; }
  check('who tries tokens is refused before the database is asked', misses === 30 && refusedAt === 30 && await call(url2) === 429, `${misses} ${refusedAt}`);
  await reset();
  const { readdirSync, readFileSync, existsSync } = await import('node:fs');
  const logs = process.env.E2E_LOGS ?? '/tmp/e2e/logs';
  const logged = existsSync(logs) ? readdirSync(logs).filter((f) => /^api\d*\.log$/.test(f)).map((f) => readFileSync(`${logs}/${f}`, 'utf8')).join('\n') : '';
  check('the server\'s log names no token', !logged.includes(url1.slice(-43)) && !logged.includes(url2.slice(-43)) && (!logged || logged.includes('"/beat/-"')) && !/Route [A-Z]+:\/beat/.test(logged));
  for (const x of (await bt('GET', ''))[1].beats) if (x.name !== 'Box') await bt('DELETE', `/${x.id}`);
  await A.click('input[name=mon-beat]'); await A.waitForSelector(`${W} [data-beat=off]`);
  check('turned off, the server has nothing and the address is dead', (await bt('GET', ''))[1].beats.length === 0 && await call(url2) === 404);
  await reset();
  await A.click('button[name=mon-back]'); await state(A, 'list');

  // Alerts while the app is closed: our server watches what the person turns the switch on for, and nothing else.
  const tokenP = await P.evaluate(async () => (await import('/src/lib/api.ts')).getToken());
  const w = (method, path, body, t = token) => fetch(`${API}/probe/watches${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => [r.status, await r.json().catch(() => ({}))]);
  const run = async () => (await (await fetch(`${API}/dev/watches-run`, { method: 'POST' })).json()).notes.map((n) => n.note).filter((n) => String(n.h).endsWith(`:${web.address().port}`) || String(n.h).endsWith(`:${SSH}`));
  const HOSTNAME = `127.0.0.1:${web.address().port}`;
  site.mode = 'ok';
  check('nothing is watched before a switch is turned on', (await w('GET', ''))[1].watches.length === 0 && (await run()).length === 0);
  await row(A, 'Shop, renamed there').click(); await state(A, 'one');
  await A.waitForSelector(`${W} [data-alert=off] input[name=mon-alert]:not([disabled])`);
  check('the switch is off and says what it means', /GateCape’s server keeps this address, until you turn this off/.test(await A.textContent(`${W} .monalert`)) && /never gets a password or a key/.test(await A.textContent(`${W} .monalert`)));
  await A.click('input[name=mon-alert]'); await A.waitForSelector(`${W} [data-alert=on]`);
  const on1 = (await w('GET', ''))[1];
  check('turned on, the server keeps that one address', on1.watches.length === 1 && on1.watches[0].url === `${WEB}/` && on1.max === 10 && /every 5 minutes, around the clock/.test(await A.textContent(`${W} .monalert`)), JSON.stringify(on1));
  check('where notifications are off, that is said', !!(await A.$(`${W} [data-quiet]`)) === (await A.evaluate(() => Notification.permission !== 'granted')));
  await shot(A, 'test-alert');
  const asked0 = site.asked.length;
  check('a site that answers brings no alert', (await run()).length === 0 && site.asked.length === asked0 + 1 && site.asked.at(-1).method === 'GET' && !site.asked.at(-1).cookie && !site.asked.at(-1).auth, `${site.asked.length - asked0}`);
  site.mode = 'down';
  const first = await run(), second = await run(), third = await run();
  check('one failed check alone is no alarm', first.length === 0, JSON.stringify(first));
  check('the second in a row is, once, to the device', second.length === 1 && JSON.stringify(second[0]) === JSON.stringify({ t: 'site', h: HOSTNAME, s: 'down' }) && third.length === 0, JSON.stringify([second, third]));
  check('the server says so to the app', (await w('GET', ''))[1].watches[0].down === true);
  site.mode = 'ok';
  const back1 = await run(), back2 = await run(), back3 = await run();
  check('back up is told once, after two good checks', back1.length === 0 && back2.length === 1 && back2[0].s === 'up' && back2[0].h === HOSTNAME && back3.length === 0, JSON.stringify([back1, back2, back3]));
  site.mode = 'down'; await run(); site.mode = 'ok';
  const flap = [...await run(), ...await run()];
  check('one hiccup between good checks is no alarm', flap.length === 0, JSON.stringify(flap));
  await A.click('button[name=mon-back]'); await state(A, 'list');
  check('the list marks what is watched', await row(A, 'Shop, renamed there').locator('.monbell').count() === 1 && await A.locator(`${W} .monbell`).count() === 1);

  // The watch follows a changed address, and ends with the switch or with the entry.
  await row(A, 'Shop, renamed there').click(); await A.click('button[name=mon-edit]'); await A.fill('input[name=mon-url]', `${WEB}/other`); await A.click('button[name=mon-save]'); await state(A, 'one');
  await A.waitForSelector(`${W} [data-alert=on]`);
  const moved = (await w('GET', ''))[1].watches;
  check('a changed address is watched in place of the old one', moved.length === 1 && moved[0].url === `${WEB}/other`, JSON.stringify(moved));
  await A.click('input[name=mon-alert]'); await A.waitForSelector(`${W} [data-alert=off]`);
  check('turned off, the address is gone from the server', (await w('GET', ''))[1].watches.length === 0);
  await A.click('input[name=mon-alert]'); await A.waitForSelector(`${W} [data-alert=on]`);
  await A.click('button[name=mon-drop]'); await A.click('button[name=mon-dropyes]'); await state(A, 'list');
  check('removing the entry ends its watch', (await w('GET', ''))[1].watches.length === 0 && await A.locator(`${W} .monbell`).count() === 0);

  // A server: only whether SSH answers.
  const id = () => crypto.randomUUID(), box = id();
  const triesW = seen.tries.length;
  check('a server can be watched by its SSH port', (await w('PUT', `/${box}`, { kind: 'ssh', host: '127.0.0.1', port: SSH }))[0] === 200 && (await run()).length === 0 && seen.tries.length === triesW);
  check('the same once more changes nothing', (await w('PUT', `/${box}`, { kind: 'ssh', host: '127.0.0.1', port: SSH }))[0] === 200 && (await w('GET', ''))[1].watches.length === 1);

  // What the routes refuse.
  check('nobody without an account', (await w('GET', '', null, null))[0] === 401 && (await w('PUT', `/${id()}`, { kind: 'web', url: `${WEB}/` }, null))[0] === 401 && (await w('DELETE', `/${box}`, null, null))[0] === 401);
  check('no other protocol, no low port, no made-up id', (await Promise.all([w('PUT', `/${id()}`, { kind: 'web', url: 'ftp://127.0.0.1/' }), w('PUT', `/${id()}`, { kind: 'web', url: 'http://127.0.0.1:25/' }), w('PUT', `/${id()}`, { kind: 'tcp', host: '127.0.0.1', port: 80 }), w('PUT', '/not-an-id', { kind: 'web', url: `${WEB}/` })])).every((r) => r[0] === 400));
  check('one account does not see or end the watches of another', (await w('GET', '', null, tokenP))[1].watches.length === 0 && (await w('DELETE', `/${box}`, null, tokenP))[1].was === false && (await w('GET', ''))[1].watches.length === 1);
  const fill = [];
  for (let i = 0; i < 10; i++) fill.push((await w('PUT', `/${id()}`, { kind: 'web', url: `${WEB}/n${i}` }))[0]);
  const over = await w('PUT', `/${id()}`, { kind: 'web', url: `${WEB}/more` });
  check('ten at most for one account', fill.filter((x) => x === 200).length === 9 && fill[9] === 409 && over[0] === 409 && over[1].code === 'full' && (await w('GET', ''))[1].watches.length === 10, JSON.stringify([fill, over]));
  const two = await Promise.all([w('PUT', `/${id()}`, { kind: 'web', url: `${WEB}/a` }, tokenP), w('PUT', `/${id()}`, { kind: 'web', url: `${WEB}/b` }, tokenP)]);
  check('another account has its own count', two.every((r) => r[0] === 200));
  await A.waitForFunction(() => !document.querySelector('.modal.monitor button[name=mon-row][data-busy]'));
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-monitor]'); await state(A, 'list');
  await row(A, 'Nothing there').click(); await state(A, 'one');
  await A.waitForSelector(`${W} [data-alert=off] input[name=mon-alert][disabled]`);
  check('with the places taken the switch says so', /as many as it does for one account already/.test(await A.textContent(`${W} .monalert`)));
  await reset();
  let changes = 0;
  for (let i = 0; i < 45; i++) { const r = await w('PUT', `/${box}`, { kind: 'web', url: `${WEB}/c${i}` }); if (r[0] === 200) changes++; else if (r[0] !== 429) changes = -100; }
  check('changing a watch again and again is no way around the places of a day', changes === 40, String(changes));
  // What the app does not know is left alone; what was removed on this device is ended at the next opening.
  const left = (await w('GET', ''))[1].watches.length;
  check('watches set from elsewhere are not ended by opening the window', left === 10, String(left));
  for (const x of (await w('GET', ''))[1].watches) await w('DELETE', `/${x.id}`);
  for (const x of (await w('GET', '', null, tokenP))[1].watches) await w('DELETE', `/${x.id}`, null, tokenP);
  check('all of them can be ended', (await w('GET', ''))[1].watches.length === 0);
  await reset();

  check('no errors on the pages', errors.length === 0, errors.join(' | '));
} catch (e) { console.log('FAILED:', e.message.split('\n').slice(0, 6).join('\n')); ok = false; }
await b.close(); web.close(); srv.close();
console.log(ok ? 'ALL PASSED' : 'SOME FAILED');
process.exit(ok ? 0 : 1);
