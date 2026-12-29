// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Development: Projects. A project with Dev and Prod, a server, a database and a web address made from it, a server that
// is there already added with a press, the VPN of an environment chosen for a new server, the mark of the environment in the
// terminal, shell commands as tests, a suite of the Tester with the values and the secret of each environment, the question
// before Prod, something deleted in its own tool, and a phone. The SSH server and the web service are played here.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:https';
import { certificates } from './fixtures/mail-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { Server } = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('ssh2');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.PROJ_SHOTS ?? '';
const MASTER = 'lamp otter cobalt ferry', PASS = 'pass-of-the-server-77', DEVKEY = 'dev-token-4411', PRODKEY = 'prod-token-9922', s = Date.now(), W = '.prbox';
const errors = [], ours = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${more}`}`); if (!v) ok = false; };

const seen = { tries: [], commands: [], asked: [] };
const sshd = await new Promise((r) => { const srv = new Server({ hostKeys: [generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'pkcs1', format: 'pem' } }).privateKey] }, (c) => {
  c.on('error', () => {});
  c.on('authentication', (a) => { if (a.method === 'password') seen.tries.push(`${a.username}:${a.password}`); return a.method === 'password' && a.password === PASS ? a.accept() : a.reject(['password']); });
  c.on('session', (acc) => { const x = acc();
    x.on('pty', (a) => a?.()); x.on('shell', (a) => { const ch = a(); ch.write('$ '); ch.on('data', (d) => { if (String(d).includes('exit')) { ch.exit(0); ch.end(); } }); });
    x.on('exec', (a, _r, info) => { seen.commands.push(info.command); const ch = a(), p = spawn('sh', ['-c', info.command]); p.stdout.on('data', (d) => ch.write(d)); p.stderr.on('data', (d) => ch.stderr.write(d)); p.on('close', (code) => { ch.exit(code ?? 1); ch.end(); }); ch.on('close', () => p.kill()); });
  });
}); srv.listen(0, '127.0.0.1', () => r(srv)); });
const cert = certificates();
const web = (key) => new Promise((r) => { const srv = createServer(cert.good, (q, a) => { seen.asked.push(`${key} ${q.url} ${q.headers.authorization ?? ''}`); const good = q.headers.authorization === `Bearer ${key}`; a.writeHead(good ? 200 : 401, { 'content-type': 'application/json' }); a.end(JSON.stringify({ ok: good })); }); srv.listen(0, '127.0.0.1', () => r(srv)); });
const dev = await web(DEVKEY), prod = await web(PRODKEY), base = (x) => `https://127.0.0.1:${x.address().port}`;
const port = sshd.address().port;

const b = await chromium.launch();
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached' });
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const through = async (p, sel) => { for (let i = 0; i < 4; i++) { await p.waitForSelector(`.vaskbox, ${sel}`); if (await p.$(sel)) return; await unlock(p); await gone(p, '.vaskbox'); } await p.waitForSelector(sel); };
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const limits = () => fetch(`${process.env.API_URL ?? 'http://localhost:8080'}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
const kept = (p) => p.evaluate(async () => (await import('/src/lib/projects/store.ts')).read());
const env = (p, n) => p.click(`button[name=proj-env]:has-text("${n}")`);
const add = async (p, part, kind) => { await p.click(`[data-part="${part}"] button[name=proj-add]`); await p.click(`button[name=proj-kind-${kind}]`); };
const openIt = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-development]'); await p.click('button[name=tool-projects]'); await p.waitForSelector(W); };
/** Fills the form of a new server that the project opened. */
const server = async (p, user, name) => { await p.waitForSelector('.fmserver input[name=ssh-host]'); await p.fill('input[name=ssh-host]', '127.0.0.1'); await p.fill('input[name=ssh-user]', user); await p.fill('input[name=ssh-port]', String(port)); await p.fill('input[name=ssh-name]', name); };

try {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 }, locale: 'en-GB', deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addInitScript((root) => localStorage.setItem('mail-test-root', root), cert.root);
  const A = await ctx.newPage(); A.setDefaultTimeout(15_000); A.on('pageerror', (e) => errors.push(e.message)); A.on('request', (r) => ours.push(`${r.url()} ${r.postData() ?? ''}`)); A.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await A.goto(URL_); await A.fill('input[type=email]', `proj${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")'); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  const cdp = await ctx.newCDPSession(A); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, hasPrf: true, isUserVerified: true, automaticPresenceSimulation: true } });
  for (const m of ['/src/lib/vault/vault.ts', '/src/ui/ProjectsInChats.tsx', '/src/ui/FmServer.tsx', '/src/ui/Ssh.tsx', '/src/ui/Tester.tsx', '/src/ui/Db.tsx', '/src/lib/projects/run.ts']) { await A.evaluate((x) => import(x), m).catch(() => {}); await A.waitForTimeout(600); await A.waitForSelector('.sidebar'); }
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  await limits();

  // ---------- a project ----------
  await openIt(A); check('with no project it says what it is for', !!(await A.$('[data-empty]'))); await shot(A, 'empty');
  await A.click('button[name=proj-new]'); await A.fill('input[name=proj-name]', 'Web shop'); await A.keyboard.press('Enter'); await A.waitForSelector('[data-part=Dev]');
  check('it begins with Dev and Prod', (await A.locator('button[name=proj-env]').allTextContents()).join() === 'Dev,Prod' && (await A.getAttribute('button[name=proj-env]:has-text("Prod")', 'data-colour')) === 'prod');

  // ---------- a server, made from the project ----------
  await add(A, 'Dev', 'ssh'); await shot(A, 'pick-empty'); await A.click('button[name=proj-fresh]'); await server(A, 'ann', 'Dev server'); await A.fill('input[name=ssh-password]', PASS); await shot(A, 'server-form'); await A.click('button[name=ssh-save]'); await through(A, '[data-item=ssh]');
  const book = await A.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook());
  check('the server is in the SSH client, with its password in the Vault', book.servers.length === 1 && !!book.servers[0].vault && book.servers[0].name === 'Dev server', JSON.stringify(book.servers));
  check('and in the project, as a link', (await kept(A)).projects[0].items.map((i) => `${i.kind} ${i.ref === book.servers[0].id}`).join() === 'ssh true');
  // The first connection shows the key of the server; the terminal says which environment it is.
  await A.click('[data-item=ssh] button[name=proj-item]'); await through(A, 'button[name=ssh-hostyes]'); await A.click('button[name=ssh-hostyes]'); await through(A, '[data-ssh=open]');
  check('a press opens the terminal, marked as Dev', (await A.getAttribute('.sxwin [data-envbar]', 'data-envbar')) === 'Dev' && seen.tries.join() === `ann:${PASS}`, seen.tries.join()); await shot(A, 'terminal-dev');
  await A.click('button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]'); await gone(A, '.sxwin'); check('closing it leads back to the project', !!(await A.$('[data-part=Dev]')));

  // ---------- Prod: its VPN is chosen for a new server ----------
  const vpnId = await A.evaluate(async () => { const id = crypto.randomUUID(); await (await import('/src/lib/vpn/store.ts')).change((k) => { k.profiles.push({ id, name: 'Data centre', text: 'client\ndev tun\nproto tcp\nremote vpn.example.com 443\ncipher AES-256-GCM', parts: [] }); }); return id; });
  await env(A, 'Prod'); await A.waitForSelector('[data-part=Prod]'); await add(A, 'Prod', 'vpn'); await A.click('[data-pick="Data centre"] button'); await A.waitForSelector('[data-part=Prod] [data-item=vpn]'); check('a profile that is there already is added with a press', true);
  await add(A, 'Prod', 'ssh'); await A.click('button[name=proj-fresh]'); await A.waitForSelector('.fmserver select[name=ssh-via]'); check('a new server of Prod goes through the VPN of Prod', (await A.inputValue('select[name=ssh-via]')) === vpnId);
  // The played server is not behind a VPN, so this one goes directly.
  await server(A, 'root', 'Prod server'); await A.selectOption('select[name=ssh-via]', ''); await A.fill('input[name=ssh-password]', PASS); await A.click('button[name=ssh-save]'); await through(A, '[data-part=Prod] [data-item=ssh]');
  check('a server that does not go through the VPN of its environment says so', /not through the VPN/.test(await A.textContent('[data-part=Prod] [data-item=ssh]')));
  await A.click('[data-part=Prod] [data-item=ssh] button[name=proj-more]'); await A.click('button[name=proj-usevpn]'); await A.waitForSelector('.fmserver select[name=ssh-via]'); check('and offers it, with the VPN chosen', (await A.inputValue('select[name=ssh-via]')) === vpnId && (await A.inputValue('input[name=ssh-name]')) === 'Prod server');
  await A.click('.fmserver button[name=ssh-back]'); if (await A.$('button[name=tool-closeyes]')) await A.click('button[name=tool-closeyes]'); await gone(A, '.fmserver');

  // ---------- a database and a web address ----------
  await add(A, 'Prod', 'db'); await A.click('button[name=proj-fresh]'); await A.waitForSelector('input[name=db-host]'); await A.fill('input[name=db-host]', 'db.example.com'); await A.fill('input[name=db-user]', 'shop'); await A.fill('input[name=db-name]', 'Shop data'); await A.click('button[name=db-save]'); await A.waitForSelector('[data-part=Prod] [data-item=db]');
  check('a new database is in DB and in the project', (await A.evaluate(async () => (await import('/src/lib/db/store.ts')).loadBook())).conns.map((c) => c.name).join() === 'Shop data' && !(await A.$('input[name=db-host]')));
  await add(A, 'Prod', 'link'); await A.fill('input[name=proj-url]', 'https://ann:pw' + '@shop.example.com'); await A.click('button[name=proj-savelink]'); check('a web address with a password in it is not taken', !!(await A.waitForSelector(`${W} [role=alert]`)));
  await A.fill('input[name=proj-url]', 'shop.example.com'); await A.click('button[name=proj-savelink]'); await A.waitForSelector('[data-item=link]');
  await env(A, 'Dev'); await A.waitForSelector('[data-part=Dev]'); check('Dev does not show what is only for Prod', (await A.locator('[data-item]').count()) === 1);

  // ---------- commands as tests ----------
  const command = async (cmd, name, on) => { await A.click('button[name=proj-addcommand]'); await A.fill('textarea[name=proj-cmd]', cmd); await A.selectOption('select[name=proj-cmdserver]', { label: on }); await A.fill('input[name=proj-cmdname]', name); await A.click('button[name=proj-savecommand]'); await A.waitForSelector(`[data-command="${name}"]`); };
  const last = (n) => A.waitForSelector(`[data-command="${n}"] [data-last]`).then((e) => e.getAttribute('data-last'));
  await command('echo all good', 'Good', 'Dev server'); await command('echo before; echo "it is broken" >&2; exit 3', 'Broken', 'Dev server'); await command('echo real', 'On prod', 'Prod server');
  check('nothing ran by itself', seen.commands.length === 0); await limits();
  await A.click('[data-command=Good] button[name=proj-runcommand]'); await through(A, '[data-command=Good] [data-out]'); check('a command that ends well has passed, with what it printed', (await last('Good')) === 'ok' && /all good/.test(await A.textContent('[data-command=Good] [data-out]')));
  await A.click('[data-command=Broken] button[name=proj-runcommand]'); await through(A, '[data-command=Broken] [data-out]'); check('one that ends with 3 has failed, and its errors are shown', (await last('Broken')) === 'bad' && /Failed with 3/.test(await A.textContent('[data-command=Broken]')) && /before\s+it is broken/.test(await A.textContent('[data-command=Broken] [data-out]')), await A.textContent('[data-command=Broken]')); await shot(A, 'commands');
  const ran = seen.commands.length; await A.click('[data-command="On prod"] button[name=proj-runcommand]'); await A.waitForSelector('button[name=proj-prodyes]'); check('a command on a server of Prod asks first, also when Dev is chosen, and shows what it runs and where', seen.commands.length === ran && (await A.textContent('[data-whole]')) === 'echo real' && /Prod server/.test(await A.textContent('[data-where]')) && !(await A.$('[data-unknown]'))); await shot(A, 'prod-question');
  await A.click('button[name=proj-prodno]'); await A.waitForTimeout(300); check('Cancel runs nothing', seen.commands.length === ran);
  await A.click('[data-command="On prod"] button[name=proj-runcommand]'); await A.click('button[name=proj-prodyes]'); await through(A, '[data-command="On prod"] [data-out]'); check('and with a yes it runs there', (await last('On prod')) === 'ok' && seen.tries.at(-1) === `root:${PASS}`);

  // ---------- a command that another device changed ----------
  const bySync = (name, cmd) => A.evaluate(async ([name, cmd]) => { const m = await import('/src/lib/projects/store.ts'), [i] = await m.projectItems(), d = structuredClone(i); d.v += 1; d.d.commands.find((c) => c.name === name).command = cmd; return m.takeProjects([d]); }, [name, cmd]);
  check('a change comes from another device', await bySync('Good', 'echo other words')); const had = seen.commands.length;
  await A.click('[data-command=Good] button[name=proj-runcommand]'); await A.waitForSelector('button[name=proj-runyes]'); check('what another device changed is shown as a whole before it runs', !!(await A.$('[data-unknown]')) && (await A.textContent('[data-whole]')) === 'echo other words' && /Dev server/.test(await A.textContent('[data-where]')) && seen.commands.length === had); await shot(A, 'changed-elsewhere');
  await A.click('button[name=proj-prodno]'); await A.click('[data-command=Good] button[name=proj-runcommand]'); await A.waitForSelector('[data-unknown]'); check('after Cancel it asks again', seen.commands.length === had);
  await A.click('button[name=proj-runyes]'); await through(A, '[data-command=Good] [data-out]'); check('with a yes it runs', /other words/.test(await A.textContent('[data-command=Good] [data-out]')));
  const twice = seen.commands.length; await limits(); await A.click('[data-command=Good] button[name=proj-runcommand]'); for (let i = 0; i < 80 && seen.commands.length === twice; i++) { await unlock(A).catch(() => {}); await A.waitForTimeout(100); } check('and the next time without a question', seen.commands.length === twice + 1 && !(await A.$('[data-unknown]'))); await A.waitForSelector('[data-command=Good] [data-out]');

  // ---------- one suite, two environments ----------
  const values = async (url) => { await A.click('button[name=proj-vars]'); await A.click('button[name=proj-varadd]'); await A.fill('input[name=proj-varvalue]', url); await A.press('input[name=proj-varvalue]', 'Tab'); await A.click('button[name=proj-vars]'); await A.waitForFunction((u) => document.querySelector('[data-part=vars]').textContent.includes(u), url); };
  await values(base(dev)); await env(A, 'Prod'); await values(base(prod)); await env(A, 'Dev');
  await A.click('button[name=proj-addsuite]'); await A.click('button[name=proj-fresh]'); await A.waitForSelector('[data-tester=suite]'); check('a new suite opens in the Tester, against Dev', (await A.getAttribute('[data-tsenv]', 'data-tsenv')) === 'Dev');
  await A.click('button[name=tester-addsecret]'); await A.waitForSelector('[data-var=token]'); await A.click('button[name=tester-add]'); await A.waitForSelector('[data-tester=step]'); await A.fill('input[name=tester-stepname]', 'Health'); await A.fill('input[name=tester-url]', '{{base}}/health');
  await A.selectOption('select[name=tester-auth]', 'bearer'); await A.fill('input[name=tester-authtoken]', '{{token}}');
  await A.click('button[name=tester-back]'); await A.waitForSelector('[data-tester=suite]'); await A.click('.tester button[aria-label=Close]'); await gone(A, '.tester'); await A.waitForSelector('[data-item=suite]'); check('the suite stands in the project', true);
  const secret = async (site, value) => { await through(A, 'input[name=tester-secret]'); const says = await A.textContent('.tsask'); await A.fill('input[name=tester-secret]', value); await A.click('button[name=tester-secretok]'); return says.includes(site); };
  const sum = () => through(A, '[data-sum]').then(() => A.textContent('[data-sum]'));
  await A.click('button[name=proj-runsuite]'); check('the token of Dev is asked for, and for its service', await secret(base(dev), DEVKEY)); check('it runs against Dev', /1 of 1 passed/.test(await sum()) && seen.asked.at(-1) === `${DEVKEY} /health Bearer ${DEVKEY}`, seen.asked.join(' | ')); await shot(A, 'suite-dev');
  await A.click('button[name=tester-back]'); await gone(A, '.tester'); await A.waitForSelector('[data-item=suite] [data-last]'); check('the result stands in the project for Dev', /1 of 1 passed/.test(await A.textContent('[data-item=suite]')));
  await env(A, 'Prod'); check('and not for Prod', /not run in Prod/.test(await A.textContent('[data-item=suite]')));
  const asked = seen.asked.length; await A.click('button[name=proj-runsuite]'); await A.waitForSelector('button[name=tester-prodyes]'); check('against Prod it asks first', seen.asked.length === asked); await shot(A, 'suite-prod-question');
  await A.click('button[name=tester-prodyes]'); check('the token of Dev is not taken for Prod: its own is asked for', await secret(base(prod), PRODKEY)); check('it runs against Prod', /1 of 1 passed/.test(await sum()) && seen.asked.at(-1) === `${PRODKEY} /health Bearer ${PRODKEY}`);
  const before = seen.asked.length; await A.click('button[name=tester-run]'); await A.click('button[name=tester-prodyes]'); await unlock(A); await gone(A, '.vaskbox');
  for (let i = 0; i < 80 && seen.asked.length === before; i++) await A.waitForTimeout(100); check('the second time its token comes from the Vault', seen.asked.length === before + 1 && seen.asked.at(-1).endsWith(PRODKEY) && !(await A.$('input[name=tester-secret]'))); await A.waitForSelector('button[name=tester-run]');
  check('no token ever went to the other service', !seen.asked.some((x) => (x.startsWith(DEVKEY) && x.includes(`Bearer ${PRODKEY}`)) || (x.startsWith(PRODKEY) && x.includes(`Bearer ${DEVKEY}`))));
  await A.click('button[name=tester-back]'); await gone(A, '.tester'); await A.waitForSelector('[data-item=suite] [data-last]'); await shot(A, 'prod');
  const all = JSON.stringify(await kept(A)) + JSON.stringify(await A.evaluate(async () => (await import('/src/lib/tester/store.ts')).read())); check('no secret is in a project or a suite', ![PASS, DEVKEY, PRODKEY].some((x) => all.includes(x)));
  const store = await kept(A); check('each environment names an entry of the Vault of its own', new Set(store.projects[0].envs.map((e) => e.vars.find((v) => v.name === 'token')?.vault)).size === 2);

  // ---------- the mark, settings, something that is gone ----------
  await A.click('[data-part=Prod] [data-item=ssh] button[name=proj-item]'); await through(A, '[data-ssh=open]'); check('a terminal on Prod is red', (await A.getAttribute('.sxwin [data-envbar]', 'data-colour')) === 'prod'); await shot(A, 'terminal-prod');
  await A.click('button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]'); await gone(A, '.sxwin');
  await A.evaluate(async () => { await (await import('/src/lib/ssh/store.ts')).change((k) => { k.servers = k.servers.filter((x) => x.name !== 'Prod server'); }); (await import('/src/lib/tools/changed.ts')).arrived(); });
  await A.waitForSelector('[data-part=Prod] [data-item=ssh] [data-lost]'); check('a server that was deleted in the SSH client is shown as gone, under its name', (await A.getAttribute('[data-part=Prod] [data-item=ssh]', 'data-name')) === 'Prod server');
  await A.click('[data-part=Prod] [data-item=ssh] button[name=proj-item]'); await A.click('button[name=proj-remove]'); await gone(A, '[data-part=Prod] [data-item=ssh]');
  await A.click('button[name=proj-settings]'); await A.click('button[name=proj-envadd]'); await shot(A, 'settings'); await A.click('button[name=proj-savesettings]'); await A.waitForSelector('button[name=proj-env]:has-text("Staging")'); check('an environment is added, and the others keep what they have', (await kept(A)).projects[0].envs.map((e) => e.vars.length).join() === '2,2,0');
  await A.reload(); await A.waitForSelector('.sidebar'); await openIt(A); await A.click('button[name=proj-open]'); check('all of it is there after a reload', (await A.locator('button[name=proj-env]').count()) === 3 && !!(await A.$('[data-command=Good] [data-last=ok]')));
  await A.click('button[name=proj-back]'); await A.waitForSelector('[data-project="Web shop"]'); await shot(A, 'list');

  // ---------- a phone ----------
  await A.setViewportSize({ width: 390, height: 844 }); await A.click('button[name=proj-open]'); await A.waitForSelector('[data-part=Dev]'); await shot(A, 'phone');
  check('on a phone nothing sticks out', await A.evaluate(() => [...document.querySelectorAll('.prbox .body *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || e.closest('.prtabs') || r.right <= innerWidth + 1; })));
  await A.click('[data-part=Dev] button[name=proj-add]'); await shot(A, 'phone-add'); await A.click('button[name=proj-back]');
  await A.click('button[name=proj-settings]'); await A.click('button[name=proj-delete]'); await A.click('button[name=proj-deleteyes]'); await A.waitForSelector('[data-empty]'); check('deleting the project leaves the servers', (await A.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook())).servers.map((x) => x.name).join() === 'Dev server');
  check('nothing secret went to GateCape in the clear', !ours.some((x) => [PASS, DEVKEY, PRODKEY, 'Web shop', 'all good'].some((y) => x.includes(y))));
} catch (e) { check('the test ran to its end', false, e.message); if (SHOTS) for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/fault.png` }).catch(() => {}); }
check('no errors on the page', errors.length === 0, errors.join(' | '));
await b.close(); sshd.close(); dev.close(); prod.close(); dev.closeAllConnections?.(); prod.closeAllConnections?.();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
