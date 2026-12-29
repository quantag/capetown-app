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
let nodes = [], doing = null, done = [], silent = false, slow = 0;
const mkNode = (i) => ({ name: `api-${i}`, id: `api-${i}`, away: false, ready: true, out: false, run: 'running', since: began, restarts: 0, mem: 210 * 2 ** 20 + i * 2 ** 22, health: 'healthy' });
nodes = [1, 2, 3].map(mkNode);
const svc = (name, mem) => ({ name, run: 'running', since: began, restarts: 0, mem, health: '' });
const services = [svc('db', 1.3 * GB), svc('redis', 14 * 2 ** 20), svc('calls', 96 * 2 ** 20), svc('monitor', 71 * 2 ** 20)];
const tell = () => {
  if (silent) return rmSync(`${DIR}/state/state.json`, { force: true });
  writeFileSync(`${DIR}/state/new`, JSON.stringify({ v: 1, at: Date.now(), docker: true, most: 9, nodes, services, disk: { free: 96 * GB, total: 226 * GB }, doing, done, secret: 'not for the page' }));
  renameSync(`${DIR}/state/new`, `${DIR}/state/state.json`);
};
// What the nodes and the monitor say of themselves, in the shared store (node.ts, monitor.ts).
const MIN = 60_000, log = [{ at: Date.now() - 26 * H, code: 'calls', down: true }, { at: Date.now() - 26 * H + 4 * MIN, code: 'calls', down: false }];
const speak = async () => {
  for (const [i, n] of nodes.entries()) if (n.run === 'running') await redis.hset('capetown:s:h:nodes', n.id, JSON.stringify({ id: n.id, host: n.id, pid: 1, version: '1.287.0', since: n.since, at: Date.now(), load1: 1.86, cores: 16, memUsed: 11.2 * GB, memTotal: 30 * GB, rss: n.mem, diskFree: 161 * GB, diskTotal: 196 * GB, sockets: 14 + 3 * i }));
  await redis.set('capetown:s:v:monitor:picture', JSON.stringify({ at: Date.now(), state: { parts: Object.fromEntries(['api', 'loop', 'gate', 'site', 'db', 'redis', 'calls', 'disk', 'cert'].map((c) => [c, { down: false, since: began }])) }, log }), 'PX', 60_000);
};
const speaking = setInterval(() => { speak().catch(() => {}); }, 2000);
await db.query(`INSERT INTO file_mirror (id, at, files, bytes, free) VALUES (1, now() - interval '3 minutes', 1240, 5368709120, 107374182400) ON CONFLICT (id) DO UPDATE SET at = excluded.at, files = excluded.files, bytes = excluded.bytes, free = excluded.free, note = ''`);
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
      done.unshift({ id, do: a.do, to: a.to, at, ended: Date.now(), how: 'ok' }); doing = null; tell();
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
const W = '[role=dialog][aria-label=Server]';
const last = () => one('SELECT action, detail, actor FROM mod_log ORDER BY id DESC LIMIT 1');
try {
  const [A, M] = await Promise.all([mk('ada', false), mk('mia', true)]);
  check('nobody without a session gets the address', (await fetch(`${API}/control`)).status === 401 && (await fetch(`${API}/control/ask`, { method: 'POST' })).status === 401);
  check('an ordinary user gets none of the three', (await call(A, '/control')).status === 404 && (await call(A, '/control/ask', 'POST', { do: 'restart', to: 'api-1' })).status === 404 && (await call(A, '/control/do', 'POST', { response: {} })).status === 404);
  await tools(A.p);
  check('and has no Server card', (await A.p.$('button[name=tool-server]')) === null);
  await addPasskey(M.p);
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${M.name}`], { cwd: SERVER, env: process.env });
  await tools(M.p);
  await M.p.click('button[name=tool-server]'); await M.p.waitForSelector(`${W}[data-server=door] [data-node=api-3]`, { timeout: 20000 });
  check('the admin sees three nodes that answer', (await M.p.$$(`${W} [data-node^=api-][data-ready="1"]`)).length === 3);
  check('the machine and the services', /Load.*cores?.*Memory.*System disk.*Files disk/s.test(await M.p.textContent(`${W} [data-machine]`)) && (await M.p.$$(`${W} [data-service]`)).length === 4 && /answers in/.test(await M.p.textContent(`${W} [data-service=db]`)));
  check('the mirror of the files', /1,240 files.*5\.0 GB.*100 GB free/s.test(await M.p.textContent(`${W} [data-mirror=ok]`).catch(() => '')));
  const got = await call(M, '/control');
  check('nothing of the file goes out that is not named', got.status === 200 && !JSON.stringify(got.body).includes('not for the page'));
  check('the alerts of the monitor', /Calls works again.*Calls stopped working/s.test(await M.p.textContent(`${W} [data-alerts]`)));
  check('version and connections of a node', /version 1\.287\.0/.test(await M.p.textContent(`${W} [data-node=api-2]`)) && /Open connections17/.test(await M.p.textContent(`${W} [data-node=api-2]`)));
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
  await M.p.waitForSelector(`${W}[data-server=view] [data-no-door]`, { timeout: 25000 });
  check('without the service there are no buttons', (await M.p.$$(`${W} .svbtns button, ${W} [name^=sv-]`)).length === 0 && (await M.p.$$(`${W} [data-node]`)).length >= 1 && (await opt({ do: 'restart', to: 'api-1' })).status === 503);
  silent = false; nodes[2] = { ...nodes[2], ready: false, run: 'exited', since: Date.now(), restarts: 2 };

  // A phone, and a passkey that was used too long ago
  await M.p.setViewportSize({ width: 390, height: 844 });
  await M.p.waitForSelector(`${W} [data-node=api-3][data-ready="0"]`, { timeout: 25000 });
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
