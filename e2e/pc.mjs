// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// PC in Apps, Development: only an admin with a passkey has it. The first start says that it is not end-to-end
// encrypted; a terminal types into the machine and shows what comes back, a second one opens, the screen's size goes
// along, the terminal comes back after the window was closed; it is turned off and erased; and the machine of an account
// that is suspended or deleted is stopped or erased. FM opens the machine's files beside a folder of the computer and
// copies both ways, and one press installs Java in a terminal of its own.
// The service with the machines (deploy/pc) is played here, on the socket file PC_DOOR: it needs a server of its own to
// run. PC_REAL=1 leaves that socket alone, for a run against the real one. Needs no LiveKit.
import { createRequire } from 'node:module';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const APP = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const DOOR = process.env.PC_DOOR ?? '/tmp/e2e/pc.sock', REAL = process.env.PC_REAL === '1';
const pg = createRequire(new URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const SERVER = fileURLToPath(new URL('../apps/server', import.meta.url));
/** Not the waiting kind: this process plays the service, which must go on answering. */
const run = promisify(execFile);
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v, !v && more !== undefined ? more : ''); if (!v) ok = false; };
const until = async (f, ms = 15000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 150)); } };

// ---------- the service, played ----------
const pcs = new Map(), sizes = [], erased = [], fileLines = new Set();
// The files are served by the real program, as in a machine, from a new folder here.
const SFTP = process.env.SFTP_SERVER ?? '/usr/lib/openssh/sftp-server', HOME = realpathSync(mkdtempSync('/tmp/pc-files-'));
mkdirSync(`${HOME}/target`); writeFileSync(`${HOME}/target/orders.jar`, 'PK-the-finished-file');
const serveFiles = (s) => {
  const run = spawn(SFTP, [], { cwd: HOME }), over = (why) => { if (!fileLines.delete(over)) return; run.kill(); if (!s.destroyed) s.end(frame(1, Buffer.from(JSON.stringify({ end: why })))); };
  fileLines.add(over); let had = Buffer.alloc(0);
  s.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: pc\r\n\r\n'); s.write(frame(0, Buffer.from('R')));
  run.stdout.on('data', (b) => s.write(frame(0, b))); run.on('exit', () => over('exit'));
  s.on('data', (b) => { had = Buffer.concat([had, b]); while (had.length >= 5 && had.length >= 5 + had.readUInt32BE(1)) { const n = 5 + had.readUInt32BE(1); run.stdin.write(had.subarray(5, n)); had = had.subarray(n); } });
  for (const e of ['end', 'close', 'error']) s.on(e, () => { over('closed'); s.destroy(); });
};
const about = (id) => { const m = pcs.get(id); return { is: m ? (m.on ? 'on' : 'off') : 'none', terminals: m?.on ? [...m.shells.keys()] : [], ready: true, left: { cpu: 1, bytes: 1 }, limits: { cpus: 1, memory: 2 ** 30, disk: 3 * 2 ** 30, idle: 30, unused: 30, terminals: 4 } }; };
const frame = (k, b) => { const h = Buffer.alloc(5); h[0] = k; h.writeUInt32BE(b.length, 1); return Buffer.concat([h, b]); };
const off = (m) => { m.on = false; for (const s of m.shells.values()) s.viewer?.end(frame(1, Buffer.from('{"end":"stopped"}'))); m.shells.clear(); for (const f of [...fileLines]) f('stopped'); };
let door = null;
if (!REAL) {
  rmSync(DOOR, { force: true });
  door = createServer((q, a) => {
    const [, , id, what] = q.url.split('?')[0].split('/'), say = (x) => a.end(JSON.stringify(x));
    if (q.url === '/list') return say(Object.fromEntries([...pcs].map(([k, m]) => [k, m.on])));
    if (what === 'start') { if (!pcs.has(id)) pcs.set(id, { shells: new Map() }); pcs.get(id).on = true; }
    if (what === 'stop' && pcs.has(id)) off(pcs.get(id));
    if (q.method === 'DELETE') { if (pcs.has(id)) off(pcs.get(id)); pcs.delete(id); erased.push(id); }
    say(about(id));
  });
  door.on('upgrade', (q, s) => {
    const u = new URL(q.url, 'http://x'), m = pcs.get(u.pathname.split('/')[2]), n = Number(u.searchParams.get('n'));
    if (u.pathname.endsWith('/files')) return serveFiles(s);
    let t = m.shells.get(n); if (!t) m.shells.set(n, (t = { back: 'root@pc:~# ' }));
    sizes.push([+u.searchParams.get('cols'), +u.searchParams.get('rows')]); t.viewer = s;
    const say = (x) => { t.back += x; t.viewer.write(frame(0, Buffer.from(x))); };
    s.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: pc\r\n\r\n'); s.write(frame(0, Buffer.from(t.back)));
    let had = Buffer.alloc(0), line = '';
    s.on('error', () => {});
    s.on('data', (b) => {
      had = Buffer.concat([had, b]);
      while (had.length >= 5 && had.length >= 5 + had.readUInt32BE(1)) {
        const len = had.readUInt32BE(1), kind = had[0], body = had.subarray(5, 5 + len).toString(); had = had.subarray(5 + len);
        if (kind === 1) { const z = JSON.parse(body); sizes.push([z.cols, z.rows]); continue; }
        for (const c of body) if (c === '\r') {
          say('\r\n'); const sum = /^echo \$\(\((\d+)\*(\d+)\)\)$/.exec(line);
          if (sum) say(`${sum[1] * sum[2]}\r\n`);
          if (line === 'exit') { s.end(frame(1, Buffer.from('{"end":"exit"}'))); m.shells.delete(n); return; }
          line = ''; say('root@pc:~# ');
        } else { line += c; say(c); }
      }
    });
  });
  await new Promise((r) => door.listen(DOOR, r));
}

const b = await chromium.launch(), s = Date.now(), errors = [];
async function mk(tag, viewport = { width: 1000, height: 760 }, more = {}) {
  const ctx = await b.newContext({ viewport, ...more }), p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p.goto(APP); await p.fill('input[type=email]', `${tag}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const { id } = (await db.query('SELECT id FROM users WHERE email=$1', [`${tag}${s}@x.com`])).rows[0];
  await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [id, `${tag}${s}`]);
  return { p, id, name: `${tag}${s}` };
}
const call = (u, method, path) => u.p.evaluate(async ([url, method]) => { const r = await fetch(url, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}` } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [API + path, method]);
/** What the line says to a first frame. */
const line = (u, first) => u.p.evaluate(([url, first]) => new Promise((done) => { const w = new WebSocket(url); w.onopen = () => w.send(first.replace('TOKEN', globalThis.capetown.session.token)); w.onclose = (e) => done(e.reason); w.onmessage = (e) => { if (typeof e.data === 'string') { done('open'); w.close(); } }; }), [`${API.replace('http', 'ws')}/pc`, first]);
const FIRST = '{"token":"TOKEN","n":1,"cols":80,"rows":24}';
const dev = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-development]'); await p.waitForSelector('button[name=tool-ssh]'); };
const screen = (p) => p.evaluate(() => [...document.querySelectorAll('.sxterm:not([hidden]) .xterm-rows > div')].map((x) => x.textContent.replace(/\u00a0/g, ' ').trimEnd()).filter(Boolean).join('\n'));
const shows = (p, t) => until(async () => (await screen(p)).includes(t));
const close = (p) => p.click('.backdrop.top header button[aria-label=Close]');
const admin = async (u) => {
  await u.p.click('button[title="Menu"]'); await u.p.click('.menu button:has-text("Settings")'); await u.p.waitForSelector('.settings');
  await u.p.click('.settings .rowbtn:has-text("Privacy and Security")'); await u.p.click('.settings .rowbtn:has-text("Passkeys")');
  await u.p.fill('input[name=passkeyname]', 'Test key'); await u.p.click('.passkeys button:has-text("Add a passkey")');
  await u.p.click('.modal.confirm button:has-text("Continue")'); await u.p.waitForSelector('.codelist', { timeout: 15000 });
  await u.p.click('.modal.codes button:has-text("I saved them")'); await u.p.waitForSelector('.passkey:has-text("Test key")');
  execFileSync('node', ['--import', 'tsx', 'src/cli.ts', 'admin', 'grant', `@${u.name}`], { cwd: SERVER, env: process.env });
  await u.p.reload(); await u.p.waitForSelector('.sidebar'); await until(() => u.p.evaluate(() => globalThis.capetown.role === 'admin'));
};
try {
  // Somebody who is no admin
  const A = await mk('ada');
  await dev(A.p); check('an ordinary user has no PC card', !(await A.p.$('button[name=tool-pc]')));
  check('and is refused by every address', (await call(A, 'GET', '/pc/state')).status === 403 && (await call(A, 'POST', '/pc/stop')).status === 403 && (await call(A, 'DELETE', '/pc')).status === 403);
  check('and by the line', (await line(A, FIRST)) === 'unauthorized');
  check('nobody without a session', (await fetch(`${API}/pc/state`)).status === 401);

  const M = await mk('mia'); await admin(M);
  for (const [name, f] of [['no size', '{"token":"TOKEN","n":1}'], ['a terminal that is no number', '{"token":"TOKEN","n":"1/../x","cols":80,"rows":24}'], ['a giant screen', '{"token":"TOKEN","n":1,"cols":9999,"rows":24}']]) check(`the line refuses ${name}`, (await line(M, f)) === 'protocol');
  check('its files do not make a machine before it was started in its own window', (await line(M, '{"token":"TOKEN","files":true}')) === 'none');
  check('nothing was started by that', (await call(M, 'GET', '/pc/state')).body.is === 'none');

  await dev(M.p); await M.p.click('button[name=tool-pc]'); await M.p.waitForSelector('[data-pc=none]');
  check('it says before the first start that the server can read it', /Not end-to-end encrypted/.test(await M.p.textContent('[data-open-to-server]')));
  if (process.env.PC_SHOTS) await M.p.screenshot({ path: `${process.env.PC_SHOTS}/pc-first.png` });
  await M.p.click('button[name=pc-start]'); await M.p.waitForSelector('[data-pcterm=open]', { timeout: 20000 });
  check('a terminal opens', await shows(M.p, 'root@pc:~#'), await screen(M.p));
  await M.p.keyboard.type('echo $((41*271))'); await M.p.keyboard.press('Enter');
  check('what is typed runs in the machine', await shows(M.p, '11111'), await screen(M.p));
  check('the start is written down, once', (await db.query('SELECT count(*)::int AS n FROM pc_starts WHERE user_id=$1', [M.id])).rows[0].n === 1);
  const id = (await db.query('SELECT id FROM pcs WHERE user_id=$1', [M.id])).rows[0].id;
  check('the machine has a name that is not the account', /^[0-9a-f]{64}$/.test(id));
  if (door) { const n = sizes.length; await M.p.setViewportSize({ width: 700, height: 600 }); check('a new size goes to the machine', await until(() => sizes.length > n && sizes.at(-1)[0] < sizes[0][0]), sizes); await M.p.setViewportSize({ width: 1000, height: 760 }); }
  if (process.env.PC_SHOTS) { await M.p.keyboard.type(process.env.PC_TYPE ?? '', { delay: 5 }); await M.p.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, Number(process.env.PC_WAIT ?? 500))); await M.p.screenshot({ path: `${process.env.PC_SHOTS}/pc-terminal.png` }); }
  await M.p.click('button[name=pc-more]'); await until(async () => (await M.p.$$('[data-pcterm=open]')).length === 2);
  check('a second terminal is a new one', (await shows(M.p, 'root@pc:~#')) && !(await screen(M.p)).includes('11111'));
  await M.p.keyboard.type('exit'); await M.p.keyboard.press('Enter');
  check('exit closes its terminal only', await until(async () => (await M.p.$$('button[name=pc-tab]')).length === 1));

  // Closing the window leaves everything as it is
  await close(M.p); await M.p.click('button[name=tool-pc]'); await M.p.waitForSelector('[data-pc=on]');
  await M.p.click('button[name=pc-start]'); await M.p.waitForSelector('[data-pcterm=open]');
  check('the same terminal comes back with what it said', await shows(M.p, '11111'), await screen(M.p));
  await M.p.click('button[name=pc-home]'); await M.p.waitForSelector('[data-pc=on]');

  // Java, in a terminal of its own
  await M.p.click('button[name=pc-java]'); await M.p.waitForSelector('button[name=pc-java-21]'); if (process.env.PC_SHOTS) await M.p.screenshot({ path: `${process.env.PC_SHOTS}/pc-java.png` });
  await M.p.click('button[name=pc-java-17]'); await M.p.waitForSelector('[data-pcterm=open]:not([hidden])');
  check('one press types the way to Java into a new terminal', (await until(async () => (await screen(M.p)).replace(/\n/g, '').includes('install -y openjdk-17-jdk-headless maven'))) && (await M.p.$$('button[name=pc-tab]')).length === 2, await screen(M.p));
  if (door) check('and only there', !pcs.get(id).shells.get(1).back.includes('openjdk'));
  await M.p.click('button[name=pc-home]'); await M.p.waitForSelector('[data-pc=on]');

  // Its files in FM, beside a folder of the computer (one of the page's own store stands in)
  const folder = async (p, name, tool) => { await p.click('button[title="Menu"]').catch(() => {}); if (await p.$('.menu button[name=menuapps]')) await p.click('.menu button[name=menuapps]'); await p.click(`button[name=folder-${name}]`); await p.click(`button[name=tool-${tool}]`); };
  if (door && existsSync(SFTP)) {
    const p = M.p, W = '[data-panel="1"]', names = (n) => p.$$eval(`[data-panel="${n}"] .fmrow`, (l) => l.map((x) => x.dataset.name).join()), lists = (n, want) => until(async () => !(await p.$('[data-job]')) && (await names(n)) === want, 8000);
    const goTo = async (t) => { for (const c of t) await p.keyboard.press(c); await p.keyboard.press('Escape'); }, go = async (k) => { await p.keyboard.press(k); await p.waitForSelector('input[name=fm-line]'); await p.keyboard.press('Enter'); };
    await p.reload(); await p.waitForSelector('.sidebar'); await until(() => p.evaluate(() => globalThis.capetown.role === 'admin'));
    await p.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('mine', { create: true }); });
    await folder(p, 'productivity', 'fm'); await p.waitForSelector('[data-fm]');
    await p.keyboard.press('Alt+F2'); await p.waitForSelector('[data-fm-places]');
    check('FM names the PC as a place, and that it is not encrypted', /not end-to-end encrypted/.test(await p.textContent('[data-id=pc]')) && !(await p.$('[data-fm-places] button[aria-label="Change PC"]')));
    if (process.env.PC_SHOTS) await p.screenshot({ path: `${process.env.PC_SHOTS}/fm-places.png` });
    await p.click('[data-id=pc]'); await p.waitForSelector(`${W}[data-path="${HOME}"] .fmrow`);
    check('the home folder of the PC is shown', await lists(1, '..,target'), await names(1));
    await p.keyboard.press('Alt+F1'); await p.click('[data-id=here]'); await p.waitForSelector('[data-panel="0"] .fmnone');
    if ((await p.getAttribute('.fmpanel.on', 'data-panel')) !== '1') await p.keyboard.press('Tab');
    await goTo('target'); await p.keyboard.press('Enter'); await p.waitForSelector(`${W}[data-path="${HOME}/target"]`); await lists(1, '..,orders.jar'); await goTo('orders');
    if (process.env.PC_SHOTS) await p.screenshot({ path: `${process.env.PC_SHOTS}/fm-pc.png` });
    await go('F5'); check('F5 takes a finished file from the PC', await lists(0, 'orders.jar'), await names(0));
    await p.keyboard.press('Tab'); await goTo('orders'); await p.keyboard.press('F6'); await p.waitForSelector('input[name=fm-line]'); await p.fill('input[name=fm-line]', 'copy.jar'); await p.keyboard.press('Enter'); await lists(0, 'copy.jar');
    await goTo('copy'); await go('F5'); check('and puts one there', await lists(1, '..,copy.jar,orders.jar'), await names(1)); check('whole', readFileSync(`${HOME}/target/copy.jar`, 'utf8') === 'PK-the-finished-file');
    await p.keyboard.press('Tab'); await p.keyboard.press('Shift+F4'); await p.waitForSelector('input[name=fm-line]'); await p.fill('input[name=fm-line]', 'run.sh'); await p.keyboard.press('Enter'); await p.waitForSelector('textarea[name=fm-area]'); await p.keyboard.type('mvn package'); await p.keyboard.press('Control+s'); await p.waitForSelector('[data-fm-edit=saved]');
    const told = () => readFileSync(`${HOME}/target/run.sh`, 'utf8');
    await p.click('textarea[name=fm-area]'); await p.keyboard.press('Control+End'); await p.keyboard.type(' -q'); await p.waitForSelector('[data-fm-edit=changed]'); await p.keyboard.press('Control+s'); await p.waitForSelector('[data-fm-edit=saved]');
    check('a text is written and saved again there', told() === 'mvn package -q', told()); await p.keyboard.press('Escape'); await p.waitForSelector('[data-fm-edit]', { state: 'detached' });
    for (const f of [...fileLines]) f('idle');
    check('when the PC stops, its files go from the window', await until(async () => !(await names(1)), 8000), await names(1));
    await close(p); check('closing FM leaves no line open', await until(() => !fileLines.size));
    await p.reload(); await p.waitForSelector('.sidebar'); await until(() => p.evaluate(() => globalThis.capetown.role === 'admin'));
    await folder(p, 'development', 'pc'); await p.waitForSelector('[data-pc=on]');
  } else if (door) console.log(`NOTE: ${SFTP} is not here, so the files in FM were not tried`);
  await M.p.click('button[name=pc-stop]'); await M.p.click('button[name=pc-stopyes]'); await M.p.waitForSelector('[data-pc=off]', { timeout: 20000 });
  check('it can be turned off', true);
  await M.p.click('button[name=pc-erase]'); await M.p.click('button[name=pc-eraseyes]'); await M.p.waitForSelector('[data-pc=none]', { timeout: 20000 });
  check('and erased, here and in the list', !(await db.query('SELECT 1 FROM pcs WHERE user_id=$1', [M.id])).rowCount);

  // What happens to the account happens to the machine (sweepPcs, every minute; run here at once)
  const sweep = () => run('node', ['--import', 'tsx', '-e', "const {sweepPcs}=await import('./src/pc.ts');const {pool}=await import('./src/db.ts');console.log(await sweepPcs());await pool.end();process.exit(0)"], { cwd: SERVER, env: process.env });
  if (!(process.env.PC_KEY?.length >= 32)) throw new Error('PC_KEY is not set: run it through e2e/run-all.sh');
  await M.p.click('button[name=pc-start]'); await M.p.waitForSelector('[data-pcterm=open]', { timeout: 20000 });
  await sweep(); check('an admin\u2019s machine goes on', (await call(M, 'GET', '/pc/state')).body.is === 'on');
  await db.query("UPDATE users SET suspended_until=now()+interval '1 day' WHERE id=$1", [M.id]);
  await sweep();
  await db.query('UPDATE users SET suspended_until=NULL WHERE id=$1', [M.id]);
  check('a suspended account\u2019s machine is stopped, not erased', await until(async () => (await call(M, 'GET', '/pc/state')).body?.is === 'off'));
  await db.query('DELETE FROM users WHERE id=$1', [M.id]); await sweep();
  check('a deleted account\u2019s machine is erased', !(await db.query('SELECT 1 FROM pcs WHERE id=$1', [id])).rowCount && (!door || erased.at(-1) === id));
  check('no errors in the page', !errors.length, errors);
} catch (e) { console.log('FAILED', e.message); ok = false; } finally { await b.close(); await db.end(); door?.close(); door?.closeAllConnections?.(); }
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
