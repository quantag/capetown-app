// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The app Server (Apps, Tools): only for an admin with a passkey. It shows the nodes, the machine, the services and the
// alerts; each button says what it will do and asks for the passkey for exactly that. The service on the machine
// (deploy/control.py) is played here, in the folder CONTROL_DIR; its own rules are in apps/server/test/control.test.ts.
// Needs no LiveKit.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const APP = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const DIR = process.env.CONTROL_DIR ?? '/tmp/e2e/control';
const pg = createRequire(new URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const { Redis } = createRequire(new URL('../apps/server/package.json', import.meta.url))('ioredis');
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const one = async (q, a = []) => (await db.query(q, a)).rows[0];
const SERVER = fileURLToPath(new URL('../apps/server', import.meta.url)), SHOTS = process.env.SERVER_SHOTS;
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v, !v && more !== undefined ? more : ''); if (!v) ok = false; };
const until = async (f, ms = 15000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 150)); } };

// ---------- the service on the machine, played ----------
for (const d of ['ask', 'state']) mkdirSync(`${DIR}/${d}`, { recursive: true });
for (const f of readdirSync(`${DIR}/ask`)) rmSync(`${DIR}/ask/${f}`, { recursive: true });
const GB = 2 ** 30, H = 3_600_000, began = Date.now() - 50 * H;
let nodes = [], doing = null, done = [], waiting = [], silent = false, slow = 0;
const mkNode = (i) => ({ name: `api-${i}`, id: `api-${i}`, away: false, ready: true, out: false, run: 'running', since: began, restarts: 0, mem: 210 * 2 ** 20 + i * 2 ** 22, health: 'healthy' });
nodes = [1, 2, 3].map(mkNode);
const svc = (name, mem) => ({ name, run: 'running', since: began, restarts: 0, mem, health: '' });
const services = [svc('db', 1.3 * GB), svc('redis', 14 * 2 ** 20), svc('calls', 96 * 2 ** 20), svc('monitor', 71 * 2 ** 20)];
let drives = [{ at: '/', total: 226 * GB, free: 96 * GB, used: 119 * GB, holds: ['system', 'database'] }, { at: '/mnt/files', total: 196 * GB, free: 161 * GB, used: 25 * GB, holds: ['files'], pc: 20 * GB, pcUsed: 3 * GB }, { at: '/mnt/other', total: 50 * GB, free: 10 * GB, used: 40 * GB, holds: [], secret: 'x' }];
const tell = () => {
  if (silent) return rmSync(`${DIR}/state/state.json`, { force: true });
  writeFileSync(`${DIR}/state/new`, JSON.stringify({ v: 1, at: Date.now(), docker: true, most: 9, nodes, services, disk: { free: 96 * GB, total: 226 * GB }, drives, doing, done, waiting, secret: 'not for the page' }));
  renameSync(`${DIR}/state/new`, `${DIR}/state/state.json`);
};
// What the nodes and the monitor say of themselves, in the shared store (node.ts, monitor.ts).
const MIN = 60_000, log = [{ at: Date.now() - 26 * H, code: 'calls', down: true }, { at: Date.now() - 26 * H + 4 * MIN, code: 'calls', down: false }];
const speak = async () => {
  for (const [i, n] of nodes.entries()) if (n.run === 'running') await redis.hset('capetown:s:h:nodes', n.id, JSON.stringify({ id: n.id, host: n.id, pid: 1, version: '1.287.0', since: n.since, at: Date.now(), load1: 1.86, cores: 16, memUsed: 11.2 * GB, memTotal: 30 * GB, rss: n.mem, diskFree: 161 * GB, diskTotal: 196 * GB, sockets: 14 + 3 * i }));
  await redis.set('capetown:s:v:monitor:picture', JSON.stringify({ at: Date.now(), state: { parts: Object.fromEntries(['api', 'loop', 'gate', 'site', 'db', 'redis', 'calls', 'disk', 'cert'].map((c) => [c, { down: false, since: began }])) }, log }), 'PX', 60_000);
};
const speaking = setInterval(() => { speak().catch(() => {}); }, 2000);
await db.query(`INSERT INTO file_mirror (id, at, files, bytes, free, total, room) VALUES (1, now() - interval '3 minutes', 1240, 5368709120, 107374182400, 214748364800, 161061273600) ON CONFLICT (id) DO UPDATE SET at = excluded.at, files = excluded.files, bytes = excluded.bytes, free = excluded.free, total = excluded.total, room = excluded.room, note = ''`);
const asked = [];
const turn = setInterval(() => {
  for (const f of readdirSync(`${DIR}/ask`).filter((x) => /^[0-9a-f]{32}\.json$/.test(x))) {
    const a = JSON.parse(readFileSync(`${DIR}/ask/${f}`, 'utf8')), id = f.slice(0, 32), at = Date.now(); rmSync(`${DIR}/ask/${f}`);
    asked.push(a); doing = { id, do: a.do, to: a.to, at };
    setTimeout(() => {
      const n = nodes.find((x) => x.name === a.to);
      if (a.do === 'out') n.out = true;
      if (a.do === 'in') n.out = false;
      if (a.do === 'restart' && n) n.since = Date.now();
      if (a.do === 'count') nodes = Array.from({ length: +a.to }, (_, i) => nodes[i] ?? mkNode(i + 1));
      // A data node: what makes things less safe waits a day, and can be called back (deploy/control.py)
      const later = ['data-off', 'copies-off', 'data-limit'].includes(a.do);
      if (later) waiting.push({ id, do: a.do, to: a.to, at, due: at + 24 * H });
      if (a.do === 'data-undo') waiting = waiting.filter((w) => w.to.split(' ')[0] !== a.to);
      done.unshift({ id, do: a.do, to: a.to, at, ended: Date.now(), how: later ? 'waits' : 'ok' }); doing = null; tell();
    }, slow);
  }
  tell();
}, 300);
tell(); await speak();

const b = await chromium.launch(), errors = [], s = Date.now();
async function mk(tag, withAuth, more = {}) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, ...more });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  if (withAuth) {
    const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  }
  const email = `${tag}${s}@x.com`;
  await p.goto(APP); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const { id } = await one('SELECT id FROM users WHERE email=$1', [email]);
  await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [id, `${tag}${s}`]);
  return { p, id, name: `${tag}${s}` };
}
const call = (u, path, method = 'GET', body) => u.p.evaluate(async ([api, path, method, body]) => {
  const r = await fetch(api + path, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [API, path, method, body]);
/** The passkey's answer to these options, as the page would send it. */
const answer = (u, optionsJSON) => u.p.evaluate(async (o) => {
  const un = (x) => Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), en = (x) => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const c = await navigator.credentials.get({ publicKey: { ...o, challenge: un(o.challenge), allowCredentials: (o.allowCredentials ?? []).map((a) => ({ ...a, id: un(a.id) })) } });
  return { id: c.id, rawId: en(c.rawId), type: c.type, clientExtensionResults: {}, response: { authenticatorData: en(c.response.authenticatorData), clientDataJSON: en(c.response.clientDataJSON), signature: en(c.response.signature), userHandle: c.response.userHandle ? en(c.response.userHandle) : undefined } };
}, optionsJSON);
const addPasskey = async (p) => {
  await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.waitForSelector('.settings');
  await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test key'); await p.click('.passkeys button:has-text("Add a passkey")');
  await p.click('.modal.confirm button:has-text("Continue")'); await p.waitForSelector('.codelist', { timeout: 15000 });
  await p.click('.modal.codes button:has-text("I saved them")'); await p.waitForSelector('.passkey:has-text("Test key")');
};
const tools = async (p) => { await p.goto(APP + '/app'); await p.waitForSelector('.sidebar'); await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-tools]'); await p.waitForSelector('button[name=tool-math]'); };
const mine = async (p) => { await tools(p); await p.click('button[name=folderback]'); await p.click('button[name=folder-admin]'); };
const W = '[role=dialog][aria-label=Server]';
// Of this test's admin alone: tests beside this one write into the same log.
let lastOf = '';
const last = () => one('SELECT action, detail, actor FROM mod_log WHERE actor = $1 ORDER BY id DESC LIMIT 1', [lastOf]);
try {
  const [A, M] = await Promise.all([mk('ada', false), mk('mia', true)]);
  lastOf = M.id;
  check('nobody without a session gets the address', (await fetch(`${API}/control`)).status === 401 && (await fetch(`${API}/control/ask`, { method: 'POST' })).status === 401);
  check('an ordinary user gets none of the three', (await call(A, '/control')).status === 404 && (await call(A, '/control/ask', 'POST', { do: 'restart', to: 'api-1' })).status === 404 && (await call(A, '/control/do', 'POST', { response: {} })).status === 404);
  await tools(A.p);
  check('and has no Server card', (await A.p.$('button[name=tool-server]')) === null);
  await addPasskey(M.p);
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${M.name}`], { cwd: SERVER, env: process.env });
  await mine(M.p);
  await M.p.click('button[name=tool-server]'); await M.p.waitForSelector(`${W}[data-server=door] [data-node=api-3]`, { timeout: 20000 });
  check('the admin sees three nodes that answer', (await M.p.$$(`${W} [data-node^=api-][data-ready="1"]`)).length === 3);
  check('the machine and the services', /Load.*cores?.*Memory/s.test(await M.p.textContent(`${W} [data-machine]`)) && (await M.p.$$(`${W} [data-service]`)).length === 5 && /answers in/.test(await M.p.textContent(`${W} [data-service=db]`)));
  check('the mirror of the files', /1,240 files.*5\.0 GB.*100 GB free/s.test(await M.p.textContent(`${W} [data-mirror=ok]`).catch(() => '')));
  const got = await call(M, '/control');
  {
    const st = async (q) => (await M.p.textContent(`${W} [data-storage] ${q}`).catch(() => '')) ?? '';
    check('storage: every drive of this server, used, total and free', (await M.p.$$(`${W} [data-drives=this] [data-drive]`)).length === 3 && /System drive.*119 GB used of 226 GB · 96 GB free.*GateCape: database/s.test(await st('[data-drives=this]')) && /Files drive.*25 GB used of 196 GB · 161 GB free.*\/mnt\/files.*GateCape: .*uploaded file.*PC: disk reserved 20 GB, 3\.0 GB of it in use.*Other: (4\.\d|5\.0) GB/s.test(await st('[data-drives=this]')) && /System, Docker and everything else: 1\d\d GB/.test(await st('[data-drives=this]')), await st('[data-drives=this]'));
    check('storage: the drive of the mirror on the other server', /Mirror drive.*100 GB used of 200 GB · 100 GB free.*mirror of 1,240 files, 5\.0 GB, at most 150 GB.*Other: 95 GB/s.test(await st('[data-drives=mirror]')), await st('[data-drives=mirror]'));
    check('storage: the sum over all servers', /367 GB free of 672 GB on 4 drives of 2 servers/.test(await st('[data-storage-sum]')), await st('[data-storage-sum]'));
    if (SHOTS) { await M.p.locator(`${W} [data-drives=mirror]`).scrollIntoViewIfNeeded(); await M.p.screenshot({ path: `${SHOTS}/server-storage.png` }); await M.p.locator(`${W} .besum`).scrollIntoViewIfNeeded(); }
  }
  check('nothing of the file goes out that is not named', got.status === 200 && !JSON.stringify(got.body).includes('not for the page'));
  check('the alerts of the monitor', /Calls works again.*Calls stopped working/s.test(await M.p.textContent(`${W} [data-alerts]`)));
  check('version and connections of a node', /version 1\.287\.0/.test(await M.p.textContent(`${W} [data-node=api-2]`)) && /17 connections/.test(await M.p.textContent(`${W} [data-node=api-2]`)));
  // One card for each server: its name, what runs on it, what it does for the other
  {
    const card = (id, q = '') => M.p.textContent(`${W} [data-card=${id}] ${q}`).catch(() => '');
    check('a card for each server, with a name', (await M.p.getAttribute(`${W} .servers`, 'data-cards')) === '2' && (await card('main', '[data-card-name]')) === 'Server 1' && (await card('mirror', '[data-card-name]')) === 'Server 2');
    check('the main server says what runs on it', /GateCape service × 3.*Database.*Redis.*Calls.*Monitor.*File store.*PC/s.test(await card('main', '[data-runs]')) && /mirrored on Server 2/.test(await card('main', '[data-card-top]')), await card('main', '[data-card-top]'));
    check('the other server says what it does for the main one', /Mirror of the files/.test(await card('mirror', '[data-runs]')) && /Mirrors the uploaded files of Server 1/.test(await card('mirror', '[data-card-top]')) && !!(await M.p.$(`${W} [data-card=mirror] [data-mirror=ok]`)) && !!(await M.p.$(`${W} [data-card=mirror] [data-drives=mirror]`)) && !(await M.p.$(`${W} [data-card=mirror] [data-node]`)));
    check('the nodes, the machine and the services stand in the card of the main server', (await M.p.$$(`${W} [data-card=main] [data-node^=api-]`)).length === 3 && !!(await M.p.$(`${W} [data-card=main] [data-machine]`)) && (await M.p.$$(`${W} [data-card=main] [data-service]`)).length === 5);
    await M.p.click(`${W} [data-card=main] button[name=name-server]`); await M.p.fill(`${W} input[name=name-server-text]`, '  Cape   One '); await M.p.click(`${W} button[name=name-server-save]`);
    await M.p.waitForFunction((w) => document.querySelector(`${w} [data-card=main] [data-card-name]`)?.textContent === 'Cape One', W, { timeout: 15000 });
    check('the admin gives a server a name, and the other card uses it', /Mirrors the uploaded files of Cape One/.test(await card('mirror', '[data-card-top]')) && (await call(M, '/control')).body.names.main === 'Cape One');
    const noted = await last();
    check('the staff log says that a server was named, not how', noted.action === 'server-named' && noted.detail === 'main' && !/Cape/.test(JSON.stringify(noted)));
    const put = (who, body) => call(who, '/control/name', 'PUT', body);
    check('nobody else names a server, and a name is one line of plain text', (await put(A, { id: 'main', name: 'x' })).status === 404 && (await put(M, { id: 'main', name: '<b>x</b>' })).status === 400 && (await put(M, { id: '../x', name: 'x' })).status === 400 && (await put(M, { id: 'main', name: 'x'.repeat(41) })).status === 400 && (await put(M, { id: 'main', name: 'x', more: 1 })).status === 400);
    check('and only a server that is there gets a name', (await put(M, { id: 'nowhere', name: 'x' })).status === 404 && (await one("SELECT count(*)::int AS n FROM servers WHERE id = 'nowhere'")).n === 0 && (await put(M, { id: 'mirror', name: 'Cape Far' })).status === 200 && (await put(M, { id: 'mirror', name: '' })).status === 200);
    if (SHOTS) { await M.p.locator(`${W} [data-card=main] [data-card-head]`).scrollIntoViewIfNeeded(); await M.p.screenshot({ path: `${SHOTS}/server-cards.png` }); await M.p.locator(`${W} [data-card=mirror]`).scrollIntoViewIfNeeded(); await M.p.screenshot({ path: `${SHOTS}/server-cards-2.png` }); }
    check('a name can be taken away again', (await put(M, { id: 'main', name: '' })).status === 200 && (await call(M, '/control')).body.names.main === undefined);
    // The rows that the programs on the server write (data nodes): any number of servers, each with what it does
    await db.query("INSERT INTO servers (id) VALUES ('main'), ('data1'), ('data2') ON CONFLICT DO NOTHING");
    await db.query("UPDATE servers SET name = 'Cape Two' WHERE id = 'data1'");
    await db.query(`INSERT INTO services (server, kind, of, state, at, note, facts) VALUES
      ('data1', 'mirror', 'main', 'ok', now(), '', '{"files": 1240, "bytes": 5368709120, "free": 107374182400, "total": 214748364800, "room": 161061273600, "secret": "no"}'),
      ('data1', 'dbcopy', 'main', 'ok', now() - interval '2 minutes', '', '{"bytes": 1048576, "trial": "ok"}'),
      ('data2', 'room', 'main', 'emptying', now(), '', '{"files": 10, "bytes": 1048576, "free": 1073741824, "total": 2147483648, "left": 7}')`);
    await db.query('INSERT INTO storage_policy (id, copies) VALUES (1, 2) ON CONFLICT (id) DO UPDATE SET copies = 2');
    try {
      await M.p.waitForSelector(`${W} [data-card=data2]`, { timeout: 30000 });
      const top = await card('main', '[data-card-top]');
      check('with the rows of the data nodes: a card for each, by its name', (await M.p.getAttribute(`${W} .servers`, 'data-cards')) === '3' && (await card('data1', '[data-card-name]')) === 'Cape Two' && (await card('data2', '[data-card-name]')) === 'Server 3' && !(await M.p.$(`${W} [data-card=mirror]`)));
      check('the main server says who mirrors it, who adds room, where the copies go and how many copies', /mirrored on Cape Two\./.test(top) && /Server 3 adds room/.test(top) && /copies of its database go to Cape Two/.test(top) && /kept on 2 servers/.test(top), top);
      check('a server with two services shows both with their state', /Mirror of the files.*heard.*1,240 files.*5\.0 GB.*100 GB free there/s.test(await card('data1', '[data-run=mirror]')) && /Copies of the database.*newest 2 min ago.*1 MB.*can be read back/s.test(await card('data1', '[data-run=dbcopy]')), await card('data1', '[data-run=dbcopy]'));
      check('a server that is being emptied says so', /More room for files.*being emptied: 7 files still to move/s.test(await card('data2', '[data-run=room]')) && (await M.p.getAttribute(`${W} [data-card=data2] [data-run=room]`, 'data-state')) === 'warn');
      check('and its drive stands in its card', /200 GB/.test(await card('data1', '[data-drives=data1]')) && /2\.0 GB/.test(await card('data2', '[data-drives=data2]')));
      const body = JSON.stringify((await call(M, '/control')).body.services);
      check('only numbers by name leave the rows', !/secret/.test(body) && /"trial":"ok"/.test(body));
      if (SHOTS) { await M.p.locator(`${W} [data-card=data1]`).scrollIntoViewIfNeeded(); await M.p.screenshot({ path: `${SHOTS}/server-cards-3.png` }); }
      // Setting a data node from the app: what makes things less safe is asked for, waits a day and can be called back
      const D1 = `${W} [data-card=data1]`, before = asked.length;
      check('a data node has its switches, a server that only adds room has none yet', !!(await M.p.$(`${D1} [data-run=mirror] button[name=data-off]`)) && !!(await M.p.$(`${D1} [data-run=mirror] button[name=data-limit]`)) && !!(await M.p.$(`${D1} [data-run=dbcopy] button[name=copies-off]`)) && !(await M.p.$(`${W} [data-card=data2] .svbtns button`)) && !(await M.p.$(`${W} [data-card=main] [name^=data-]`)));
      await M.p.click(`${D1} button[name=data-off]`);
      const q = await M.p.textContent('.svask');
      check('switching a mirror off says by the server\'s name what happens, and that it waits a day', /Cape Two \(data1\): take no new files\?/.test(q) && /24 hours/.test(q) && /call it back/.test(q) && asked.length === before, q);
      await M.p.click('.svask button[name=sv-yes]');
      await M.p.waitForSelector(`${D1} [data-waiting="1"]`, { timeout: 30000 });
      check('the service was asked for exactly that', asked.length === before + 1 && asked.at(-1).do === 'data-off' && asked.at(-1).to === 'data1', asked.at(-1));
      check('what was asked stands on the card with the hour it takes effect', /Asked, not done yet.*Cape Two \(data1\) takes no new files\. It takes effect /s.test(await M.p.textContent(`${D1} [data-waiting]`)) && /Asking that Cape Two \(data1\) takes no new files: asked\. It is done a day later/.test(await M.p.textContent(`${W} [data-done]`)), await M.p.textContent(`${W} [data-done]`));
      check('and the staff log has it', (await last()).action === 'server-data-off' && (await last()).detail === 'data1');
      await M.p.click(`${D1} button[name=data-limit]`);
      check('the limit starts at what it is', (await M.p.inputValue(`${D1} input[name=data-limit-gb]`)) === '150');
      await M.p.fill(`${D1} input[name=data-limit-gb]`, '100'); await M.p.click(`${D1} button[name=data-limit-set]`);
      check('a limit is asked for in GB', /Cape Two \(data1\): at most 100 GB of files\?/.test(await M.p.textContent('.svask')));
      await M.p.click('.svask button[name=sv-yes]'); await M.p.waitForSelector(`${D1} [data-waiting="2"]`, { timeout: 30000 });
      check('with the server and the number, nothing else', asked.at(-1).do === 'data-limit' && asked.at(-1).to === 'data1 100');
      if (SHOTS) { await M.p.locator(`${D1} [data-waiting]`).scrollIntoViewIfNeeded(); await M.p.screenshot({ path: `${SHOTS}/server-data-node.png` }); }
      await M.p.click(`${D1} button[name=data-undo]`); await M.p.click('.svask button[name=sv-yes]');
      await M.p.waitForSelector(`${D1} [data-waiting]`, { state: 'detached', timeout: 30000 });
      check('Call back drops all that waits for this server', asked.at(-1).do === 'data-undo' && asked.at(-1).to === 'data1' && waiting.length === 0);
      for (const a of [{ do: 'data-off', to: '../x' }, { do: 'data-limit', to: 'data1 0' }, { do: 'data-limit', to: 'data1 5; reboot' }, { do: 'data-remove', to: 'data1' }]) check(`not asked for: ${JSON.stringify(a)}`, (await call(M, '/control/ask', 'POST', a)).status === 400);
      await until(async () => (await call(M, '/control')).body.door?.doing === null);
      asked.length = 0;  // the checks below count from here
    } finally {
      await db.query('DELETE FROM services'); await db.query('DELETE FROM storage_policy'); await db.query("DELETE FROM servers");
    }
    await M.p.waitForSelector(`${W} [data-card=mirror]`, { timeout: 30000 });
    lastOf = M.id;
  }
  check('the nodes are short rows under one plain sentence, and the machine stands once', /3 copies of the GateCape service .*one after another/.test(await M.p.textContent(`${W} [data-what]`)) && (await M.p.$$(`${W} [data-nodes] [data-node^=api-]`)).length === 3 && !/cores|free of/.test(await M.p.textContent(`${W} [data-nodes]`)) && (await M.p.$$(`${W} [data-machine]`)).length === 1, await M.p.textContent(`${W} [data-nodes]`));
  check('what only the page in Settings showed is here: the database in full, housekeeping, what the monitor checks', /PostgreSQL \d+.*\d+ accounts?.*approved devices?/.test(await M.p.textContent(`${W} [data-service=db]`)) && /on time|late/.test(await M.p.textContent(`${W} [data-service=cleanup]`)) && /API.*Database.*work/.test(await M.p.textContent(`${W} [data-checks]`)));
  if (SHOTS) await M.p.screenshot({ path: `${SHOTS}/server.png` });

  // A press: the words first, then the passkey, then the ask and the log
  slow = 1500;
  await M.p.click(`${W} [data-node=api-2] button[name=sv-out]`);
  check('a press says first what it will do', /Take api-2 out\?/.test(await M.p.textContent('.svask')) && asked.length === 0);
  await M.p.click('.svask button[name=sv-no]');
  check('Cancel does nothing', (await M.p.$('.svask')) === null && asked.length === 0);
  await M.p.click(`${W} [data-node=api-2] button[name=sv-out]`); await M.p.click('.svask button[name=sv-yes]');
  await M.p.waitForSelector(`${W} [data-doing="out api-2"]`);
  check('while it is done the buttons rest', await M.p.isDisabled(`${W} [data-node=api-1] button[name=sv-restart]`));
  await M.p.waitForSelector(`${W} [data-node=api-2][data-out="1"]`, { timeout: 15000 });
  check('the service was asked for exactly that', asked.length === 1 && asked[0].do === 'out' && asked[0].to === 'api-2' && Object.keys(asked[0]).length === 3, asked);
  const l = await last();
  check('it stands in the staff log', l.action === 'server-out' && l.detail === 'api-2' && l.actor === M.id);
  check('and in the list of what was done', /api-2 taken out/.test(await M.p.textContent(`${W} [data-done]`)));
  await M.p.waitForSelector(`${W} [data-node=api-2] button[name=sv-in]:enabled`);
  await M.p.click(`${W} [data-node=api-2] button[name=sv-in]`); await M.p.click('.svask button[name=sv-yes]');
  await M.p.waitForSelector(`${W} [data-node=api-2][data-out="0"]`, { timeout: 15000 });
  await M.p.waitForSelector(`${W} button[name=sv-more]:enabled`);
  await M.p.click(`${W} button[name=sv-more]`); await M.p.click('.svask button[name=sv-yes]');
  await M.p.waitForSelector(`${W} [data-count="4"]`, { timeout: 15000 });
  check('one node more', asked.at(-1).do === 'count' && asked.at(-1).to === '4');
  await M.p.waitForSelector(`${W} button[name=sv-restart-calls]:enabled`);
  await M.p.click(`${W} button[name=sv-restart-calls]`);
  check('restarting the calls says that calls end', /Every call that is under way ends/.test(await M.p.textContent('.svask')));
  await M.p.click('.svask button[name=sv-no]');
  slow = 0;

  // Past the window: the challenge is for one action, once, one session
  const opt = async (a) => (await call(M, '/control/ask', 'POST', a));
  const n = asked.length;
  for (const a of [{ do: 'stop', to: 'api-1' }, { do: 'restart', to: 'db' }, { do: 'restart', to: 'api-1; reboot' }, { do: 'restart', to: 'api-1', more: 1 }, { do: 'count', to: 3 }]) check(`not asked for: ${JSON.stringify(a)}`, (await opt(a)).status === 400);
  const o = await opt({ do: 'restart', to: 'api-3' }), r = await answer(M, o.body);
  check('what is done comes from the challenge, not from the answer', (await call(M, '/control/do', 'POST', { response: r, do: 'restart', to: 'api-1' })).status === 400);
  check('an answer opens no sign-in and no other confirmation', (await call(M, '/auth/confirm', 'POST', { response: r })).status === 401 && (await call(M, '/auth/passkey/verify', 'POST', { response: r })).status === 401);
  check('the right answer does it', (await call(M, '/control/do', 'POST', { response: r })).status === 200 && await until(() => asked.length === n + 1) && asked.at(-1).to === 'api-3', asked);
  check('the same answer again does nothing', (await call(M, '/control/do', 'POST', { response: r })).status === 401);
  await until(async () => (await door()).doing === null);
  async function door() { return JSON.parse(readFileSync(`${DIR}/state/state.json`, 'utf8')); }
  const two = await opt({ do: 'restart', to: 'api-3' }), r2 = await answer(M, two.body);
  const both = await Promise.all([call(M, '/control/do', 'POST', { response: r2 }), call(M, '/control/do', 'POST', { response: r2 })]);
  check('two answers with one challenge do it once', both.filter((x) => x.status === 200).length === 1);
  await until(() => asked.length === n + 2); await until(async () => (await door()).doing === null);
  const c = await call(M, '/auth/confirm/options', 'POST'), rc = await answer(M, c.body);
  check('a confirmation for something else is none for a server', (await call(M, '/control/do', 'POST', { response: rc })).status === 401);
  const g = await opt({ do: 'restart', to: 'api-3' }), rg = await answer(M, g.body);
  await db.query("UPDATE users SET role='moderator' WHERE id=$1", [M.id]);
  check('the role taken away in between', (await call(M, '/control/do', 'POST', { response: rg })).status === 404);
  await db.query("UPDATE users SET role='admin' WHERE id=$1", [M.id]);
  await db.query("UPDATE passkeys SET by_key_at=now() WHERE user_id=$1", [M.id]);
  check('a passkey that a recovery key added counts after a week', (await opt({ do: 'restart', to: 'api-3' })).status === 403);
  await db.query('UPDATE passkeys SET by_key_at=NULL WHERE user_id=$1', [M.id]);
  nodes[0].out = nodes[1].out = nodes[3].out = true; await new Promise((x) => setTimeout(x, 700));
  check('the last node that answers stays', (await opt({ do: 'out', to: 'api-3' })).status === 409 && (await opt({ do: 'restart', to: 'api-3' })).status === 409 && (await opt({ do: 'count', to: '2' })).status === 409);
  nodes.forEach((x) => { x.out = false; });
  check('nothing more was asked of the machine', asked.length === n + 2, asked.slice(n));

  // Without the service the app shows, and has no buttons
  silent = true; tell();
  await M.p.waitForSelector(`${W}[data-server=view] [data-no-door]`, { timeout: 45000 });
  check('without the service there are no buttons', (await M.p.$$(`${W} .svbtns button, ${W} [name^=sv-]`)).length === 0 && (await M.p.$$(`${W} [data-node]`)).length >= 1 && (await opt({ do: 'restart', to: 'api-1' })).status === 503);
  silent = false; nodes[2] = { ...nodes[2], ready: false, run: 'exited', since: Date.now(), restarts: 2 };

  // A phone, and a passkey that was used too long ago
  await M.p.setViewportSize({ width: 390, height: 844 });
  await M.p.waitForSelector(`${W} [data-node=api-3][data-ready="0"]`, { timeout: 45000 });
  check('a node that stopped is seen', /Does not run: stopped/.test(await M.p.textContent(`${W} [data-node=api-3]`)) && (await M.p.getAttribute(`${W} .besum`, 'data-good')) === '0');
  check('nothing sticks out on a phone', await M.p.evaluate((w) => { const x = document.querySelector(`${w} .body`); return x.scrollWidth <= x.clientWidth + 1; }, W));
  if (SHOTS) await M.p.screenshot({ path: `${SHOTS}/server-phone.png` });
  await db.query("UPDATE sessions SET passkey_at = now() - interval '1 hour' WHERE user_id=$1", [M.id]);
  await M.p.waitForSelector('button[name=server-refresh]', { timeout: 25000 });
  await M.p.click('button[name=server-refresh]'); await M.p.waitForSelector('button[name=server-refresh]', { state: 'detached', timeout: 20000 });
  check('when the passkey is old the page waits for a press', true);
} catch (e) { console.log('FAILED', e.message); ok = false; }
if (errors.length) { console.log('page errors', errors); ok = false; }
clearInterval(turn); clearInterval(speaking); silent = true; tell();
await redis.hdel('capetown:s:h:nodes', ...Array.from({ length: 9 }, (_, i) => `api-${i + 1}`)); await redis.del('capetown:s:v:monitor:picture'); redis.disconnect();
await b.close(); await db.end();
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
