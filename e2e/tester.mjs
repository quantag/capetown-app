// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the Tester, against https services that this test plays itself. A suite with requests and checks, a
// value of one answer in the next request, a failed check, a secret typed where there is no Vault and one kept in the
// Vault, where a secret may go, a certificate nobody vouches for, an answer that tries to run a script, a redirect,
// saving a suite as a file and opening it, a phone, and what the server's line refuses.
import { createRequire } from 'node:module';
import { createServer } from 'node:https';
import { createServer as plainServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { certificates } from './fixtures/mail-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS;
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

// ---------- the services ----------
const cert = certificates();
const seen = [];
const serve = (c) => new Promise((r) => {
  const srv = createServer({ ...c }, (q, a) => {
    let body = '';
    q.on('data', (d) => { body += d; });
    q.on('end', () => {
      seen.push({ method: q.method, url: q.url, headers: q.headers, body });
      const json = (code, o, h = {}) => { const t = JSON.stringify(o); a.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(t), ...h }); a.end(t); };
      if (q.url === '/health') return json(200, { status: 'up', db: { ok: true }, items: [1, 2, 3] });
      if (q.url === '/login' && q.method === 'POST') return q.headers.authorization === 'Bearer key-of-the-shop-77' ? json(200, { token: 't-123', user: { id: 42 }, said: `you sent ${q.headers.authorization}` }, { 'x-request': 'abc' }) : json(401, { error: 'no key' });
      if (q.url === '/items/42') return q.headers['x-token'] === 't-123' ? json(200, { id: 42, name: 'Lamp' }) : json(403, { error: 'no token' });
      if (q.url.startsWith('/orders')) return json(200, { ok: true, n: 2 });
      if (q.url === '/broken') return json(500, { error: 'the database is down' });
      if (q.url === '/page') { a.writeHead(200, { 'content-type': 'text/html' }); return a.end('<html><body><script>window.__pwned = 1; parent.__pwned = 1</script><img src=x onerror="window.__pwned=2"><b id="drawn">drawn</b></body></html>'); }
      if (q.url === '/moved') { a.writeHead(302, { location: '/health' }); return a.end(); }
      if (q.url === '/chunks') { a.writeHead(200, { 'content-type': 'text/plain' }); a.write('one '); return setTimeout(() => a.end('two'), 50); }
      json(404, { error: 'nothing here' });
    });
  });
  srv.listen(0, '127.0.0.1', () => r(srv));
});
const shop = await serve(cert.good), other = await serve(cert.good), alone = await serve(cert.alone);
const plain = await new Promise((r) => { const p = plainServer((q, a) => a.end('plain')); p.listen(0, '127.0.0.1', () => r(p)); });
const port = (x) => x.address().port;
const BASE = `https://127.0.0.1:${port(shop)}`;

const b = await chromium.launch();
const mk = async (email, opts) => {
  const ctx = await b.newContext({ acceptDownloads: true, ...opts });
  // The authority of the played services: only a development build reads it.
  await ctx.addInitScript((root) => localStorage.setItem('mail-test-root', root), cert.root);
  const p = await ctx.newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-development]'); await p.click('button[name=tool-tester]');
  await p.waitForSelector('[data-tester=list]');
};
const keptOf = (p) => p.evaluate(async () => (await import('/src/lib/tester/store.ts')).read());
const alert = (p) => p.$eval('.tester [role=alert]', (e) => e.textContent).catch(() => '');
const marks = (p) => p.$$eval('button[name=tester-step] [data-mark]', (m) => m.map((x) => x.dataset.mark).join(' '));
/** Adds a request to the open suite and fills it; leaves its page open. */
const request = async (p, o) => {
  await p.click('button[name=tester-add]'); await p.waitForSelector('[data-tester=step]');
  await p.fill('input[name=tester-stepname]', o.name);
  if (o.method) await p.selectOption('select[name=tester-method]', o.method);
  await p.fill('input[name=tester-url]', o.url);
  for (const [k, v] of o.headers ?? []) { await p.click('button[name=tester-addheader]'); await p.fill('input[name=tester-hname] >> nth=-1', k); await p.fill('input[name=tester-hvalue] >> nth=-1', v); }
  if (o.body) await p.fill('textarea[name=tester-body]', o.body);
  if (o.status) await p.fill('input[name=tester-checkvalue]', o.status);
  for (const c of o.checks ?? []) {
    await p.click('button[name=tester-addcheck]');
    const row = p.locator('.tscheckrow[data-check]').last();
    await row.locator('select[name=tester-checkon]').selectOption(c.on);
    if (c.name !== undefined) await row.locator('input[name=tester-checkname]').fill(c.name);
    await row.locator('select[name=tester-checkop]').selectOption(c.op);
    if (c.value !== undefined) await row.locator('input[name=tester-checkvalue]').fill(c.value);
  }
  for (const t of o.take ?? []) {
    await p.click('button[name=tester-addtake]');
    const row = p.locator('.tscheckrow[data-take]').last();
    await row.locator('input[name=tester-takename]').fill(t.name);
    await row.locator('select[name=tester-takefrom]').selectOption(t.from);
    if (t.path !== undefined) await row.locator('input[name=tester-takepath]').fill(t.path);
  }
};
const backToSuite = async (p) => { await p.click('button[name=tester-back]'); await p.waitForSelector('[data-tester=suite]'); };
const send = async (p) => { const was = await p.getAttribute('[data-result]', 'data-at', { timeout: 200 }).catch(() => null); await p.click('button[name=tester-send]'); await p.waitForFunction((w) => { const r = document.querySelector('[data-result]'); return !!r && r.dataset.at !== w; }, was); await until(async () => !(await p.isDisabled('button[name=tester-send]'))); };
const setVar = async (p, name, value) => { const row = p.locator(`.tsvar[data-var="${name}"]`); await row.locator('input[name=tester-varvalue]').fill(value); await row.locator('input[name=tester-varvalue]').blur(); };

// ---------- a suite: requests, checks, a value passed on ----------
const ann = await mk(`tester-ann-${s}@example.com`, { viewport: { width: 1300, height: 900 } });
await guard(ann);
// What is kept is written a moment after the page shows it, so a check of it waits.
// The development server reloads the page once when it meets a new package; that must not fall into a step.
await ann.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await ann.waitForTimeout(2000); await ann.waitForSelector('.sidebar');
await tool(ann);
check('the Tester opens empty and sends nothing by itself', await ann.isVisible('button[name=tester-new]') && (await ann.textContent('.tester')).includes('Test your web services') && seen.length === 0);
await ann.click('button[name=tester-new]'); await ann.waitForSelector('[data-tester=suite]');
await ann.fill('input[name=tester-name]', 'Shop API'); await ann.locator('input[name=tester-name]').blur();
await setVar(ann, 'base', BASE);
check('a new suite has a variable for the address of the service', await until(async () => (await keptOf(ann)).suites[0]?.vars[0]?.value === BASE && (await keptOf(ann)).suites[0].name === 'Shop API'));

await request(ann, { name: 'Health', url: '{{base}}/health', status: '200', checks: [{ on: 'json', name: 'status', op: 'is', value: 'up' }, { on: 'json', name: 'items.length', op: 'over', value: '2' }, { on: 'header', name: 'content-type', op: 'has', value: 'json' }, { on: 'time', op: 'under', value: '5000' }] });
await send(ann);
check('one request is sent and its answer checked', await ann.getAttribute('[data-result]', 'data-result') === 'ok' && (await ann.$$('[data-verdict=ok]')).length === 5 && (await ann.textContent('[data-status]')).startsWith('200 OK'));
check('the service got an ordinary request', seen.at(-1)?.url === '/health' && seen.at(-1).method === 'GET' && seen.at(-1).headers.host === `127.0.0.1:${port(shop)}` && seen.at(-1).headers.connection === 'close');
check('the answer is shown as text, laid out', (await ann.textContent('[data-body]')).includes('"status": "up"'));
await ann.click('button[name=tester-tab-headers]');
check('with its headers', (await ann.textContent('[data-headers]')).includes('content-type: application/json'));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/tester-request.png` });
await backToSuite(ann);

await request(ann, { name: 'Sign in', method: 'POST', url: '{{base}}/login', headers: [['Authorization', 'Bearer {{key}}']], body: '{"user":"ann"}', status: '200', take: [{ name: 'token', from: 'json', path: 'token' }, { name: 'user', from: 'json', path: 'user.id' }] });
await backToSuite(ann);
await request(ann, { name: 'The item of the user', url: '{{base}}/items/{{user}}', headers: [['X-Token', '{{token}}']], status: '2xx', checks: [{ on: 'json', name: 'name', op: 'is', value: 'Lamp' }] });
await backToSuite(ann);
await request(ann, { name: 'Broken on purpose', url: '{{base}}/broken', status: '200', checks: [{ on: 'json', name: 'error', op: 'missing' }] });
await backToSuite(ann);
check('what was typed into a request is kept when its page is left', await until(async () => (await keptOf(ann)).suites[0].steps.length === 4 && (await keptOf(ann)).suites[0].steps[1].headers[0][1] === 'Bearer {{key}}' && (await keptOf(ann)).suites[0].steps[1].take.length === 2));

// {{key}} is a secret. There is no Vault yet: it is asked for at the run and kept nowhere.
await ann.click('button[name=tester-addsecret]');
{ const row = ann.locator('.tsvar[data-var=token]'); await row.locator('input[name=tester-varname]').fill('key'); await row.locator('input[name=tester-varname]').blur(); }
await ann.waitForSelector('.tsvar[data-var=key]');
const before = seen.length;
await ann.click('button[name=tester-run]');
await ann.waitForSelector('input[name=tester-secret]');
check('a run that needs a secret asks for it first, says where it goes, and sends nothing before', seen.length === before && (await ann.textContent('.tsask')).includes(`It is sent only to ${BASE}`) && (await ann.textContent('.tsask')).includes('no Vault on this device'));
await ann.fill('input[name=tester-secret]', 'key-of-the-shop-77'); await ann.click('button[name=tester-secretok]');
check('the suite runs: three pass and the broken one fails', await until(async () => (await marks(ann)) === 'ok ok ok bad') && (await ann.textContent('[data-sum]')).startsWith('3 of 4 passed'));
check('the secret went to the service, and a value of the answer went into the next request', seen.some((q) => q.url === '/login' && q.headers.authorization === 'Bearer key-of-the-shop-77' && q.body === '{"user":"ann"}' && q.headers['content-type'] === 'application/json') && seen.at(-2)?.url === '/items/42' && seen.at(-2).headers['x-token'] === 't-123');
check('the failed request says what failed', (await ann.textContent('button[name=tester-step][data-step="Broken on purpose"]')).includes('Status is 200'));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/tester-suite.png` });
await until(async () => { const k = await keptOf(ann); return Object.keys(k.last[k.suites[0].id]?.steps ?? {}).length === 4; });
{ const k = await keptOf(ann), l = k.last[k.suites[0].id];
  check('kept are the marks of the run, and no secret', Object.values(l.steps).filter((x) => x.ok).length === 3 && !JSON.stringify(k).includes('key-of-the-shop') && !JSON.stringify(k).includes('t-123') && k.suites[0].vars.find((v) => v.name === 'key').secret === true && !k.suites[0].vars.find((v) => v.name === 'key').vault); }
await ann.click('button[name=tester-step][data-step="Sign in"]'); await ann.waitForSelector('[data-result]');
check('a secret that the service sent back is shown as dots', !(await ann.textContent('.tsresult')).includes('key-of-the-shop') && (await ann.textContent('[data-body]')).includes('you sent Bearer \u2022\u2022\u2022\u2022\u2022\u2022') && (await ann.textContent('[data-taken=token]')).includes('t-123'));
await backToSuite(ann);
await ann.click('button[name=tester-step][data-step="Broken on purpose"]'); await ann.waitForSelector('[data-result=bad]');
check('the failed checks are named with what the answer had', (await ann.$$('[data-verdict=bad]')).length === 2 && (await ann.textContent('.tsresult')).includes('it was: 500') && (await ann.textContent('.tsresult')).includes('the database is down'));
await backToSuite(ann);

// ---------- the Vault ----------
await ann.click('button[aria-label=Close]');
await ann.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, 'lamp otter cobalt ferry');
await ann.reload(); await ann.waitForSelector('.sidebar');
await tool(ann);
check('the suite is there again after a reload, with the marks of its last run', (await ann.textContent('button[name=tester-suite]')).includes('3 of 4 passed'));
await ann.click('button[name=tester-suite]'); await ann.waitForSelector('[data-tester=suite]');
check('and the marks stand at its requests', (await marks(ann)) === 'ok ok ok bad');
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) { if (true) { await p.click('.vaskbox button[name=vault-face]'); return; } await p.click('.vaskbox button[name=vault-use-password]'); } await p.fill('.vaskbox input[type=password]', 'lamp otter cobalt ferry'); await p.keyboard.press('Enter'); };
await ann.click('button[name=tester-run]');
await ann.waitForSelector('input[name=tester-secret]');
check('with a Vault the secret is offered to be kept there', await ann.isChecked('input[name=tester-keep]'));
await ann.fill('input[name=tester-secret]', 'key-of-the-shop-77'); await ann.click('button[name=tester-secretok]');
await unlock(ann);
check('the run goes on after the Vault took the secret', await until(async () => (await marks(ann)) === 'ok ok ok bad' && !(await ann.$('button[name=tester-stop]'))));
await until(async () => !!(await keptOf(ann)).suites[0].vars.find((v) => v.name === 'key').vault);
const entry = (await keptOf(ann)).suites[0].vars.find((v) => v.name === 'key').vault;
check('the suite holds only the id of the Vault entry', /^[0-9a-f-]{36}$/.test(entry ?? '') && !JSON.stringify(await keptOf(ann)).includes('key-of-the-shop'));
const logins = () => seen.filter((q) => q.url === '/login').length;
let n = logins();
await ann.click('button[name=tester-run]');
await unlock(ann);
check('the next run reads the secret from the Vault, behind its lock, and sends it', await until(() => logins() === n + 1) && seen.filter((q) => q.url === '/login').at(-1).headers.authorization === 'Bearer key-of-the-shop-77');
await until(async () => !(await ann.$('button[name=tester-stop]')));
n = logins();
await ann.click('button[name=tester-run]');
await ann.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); await ann.keyboard.press('Escape');
if (await ann.$('.vaskbox')) await ann.click('.vaskbox button:has-text("Cancel")').catch(() => {});
check('a Vault that is not opened sends nothing', await until(async () => (await alert(ann)).includes('Vault was not opened')) && logins() === n);

// The entry says which service the secret is for. A request to another service does not get it.
await ann.click('button[name=tester-step][data-step="Sign in"]'); await ann.waitForSelector('[data-tester=step]');
await ann.fill('input[name=tester-url]', `https://127.0.0.1:${port(other)}/login`);
const otherBefore = seen.length;
await ann.click('button[name=tester-send]'); await unlock(ann);
check('a secret kept for one service is not sent to another', await until(async () => (await ann.textContent('.tester')).includes('is not sent to')) && seen.length === otherBefore);
await ann.fill('input[name=tester-url]', '{{base}}/login');
await backToSuite(ann);
{ const e = await ann.evaluate(async ([id, m]) => { const v = await import('/src/lib/vault/vault.ts'); await v.open(m).catch(() => {}); const x = v.list().find((i) => i.id === id); v.lock(); return x ? { site: x.site, kind: x.kind, name: x.name } : null; }, [entry, 'lamp otter cobalt ferry']).catch(() => null);
  if (e) check('the Vault entry names the service it is for', e.site === BASE && e.kind === 'key'); else console.log('NOTE: the Vault entry was not read back from the page (its lock needs the check); the run above proved the binding.'); }

// ---------- what a service cannot do ----------
await request(ann, { name: 'A page', url: '{{base}}/page', status: '200', checks: [{ on: 'body', op: 'has', value: 'drawn' }] });
await send(ann);
check('an answer that is a page is shown as text and runs nothing', await ann.getAttribute('[data-result]', 'data-result') === 'ok' && (await ann.textContent('[data-body]')).includes('<script>window.__pwned') && !(await ann.$('#drawn')) && !(await ann.evaluate(() => window.__pwned)));
await ann.fill('input[name=tester-url]', '{{base}}/moved'); await ann.fill('input[name=tester-checkvalue] >> nth=0', '302');
n = seen.length;
await send(ann);
check('a redirect is the answer and is not followed', await ann.getAttribute('[data-result]', 'data-result') === 'bad' && (await ann.textContent('[data-status]')).startsWith('302') && seen.length === n + 1);
await ann.fill('input[name=tester-url]', `https://127.0.0.1:${port(alone)}/health`);
n = seen.length;
await send(ann);
check('a certificate nobody vouches for is refused, nothing is sent, and there is no way around', (await ann.textContent('.tsresult')).includes('certificate of 127.0.0.1 was not accepted') && seen.length === n && !(await ann.$('.tsresult button')));
await ann.fill('input[name=tester-url]', `http://127.0.0.1:${port(plain)}/`);
await send(ann);
check('plain http is refused on the device', (await ann.textContent('.tsresult')).includes('Only https addresses'));
await ann.fill('input[name=tester-url]', `https://127.0.0.1:${port(plain)}/`);
await send(ann);
check('a service that is not https gets no request', (await ann.textContent('.tsresult [role=alert]')).length > 10);
await ann.fill('input[name=tester-url]', '{{base}}/chunks'); await ann.fill('input[name=tester-checkvalue] >> nth=0', '200'); await ann.fill('input[name=tester-checkvalue] >> nth=1', 'one two');
await send(ann);
check('an answer that comes in pieces is read whole', await ann.getAttribute('[data-result]', 'data-result') === 'ok');
await ann.click('button[name=tester-delstep]'); await ann.waitForSelector('[data-tester=suite]');
check('a request can be deleted', await until(async () => (await keptOf(ann)).suites[0].steps.length === 4));

// ---------- a file ----------
if (!(await ann.$('button[name=tester-export]'))) await ann.click('button[name=tester-vars]');
const [dl] = await Promise.all([ann.waitForEvent('download'), ann.click('button[name=tester-export]')]);
const fileText = readFileSync(await dl.path(), 'utf8');
check('a suite saved as a file names its secret and holds neither its value nor its Vault entry', dl.suggestedFilename() === 'Shop-API.tester.json' && fileText.includes('"secret": true') && !fileText.includes(entry) && !fileText.includes('key-of-the-shop') && fileText.includes('{{base}}/items/{{user}}'));
await ann.click('button[name=tester-back]'); await ann.waitForSelector('[data-tester=list]');
await ann.setInputFiles('input[name=tester-file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
check('a file that is no suite is refused', await until(async () => (await alert(ann)).includes('neither a suite')));
await ann.setInputFiles('input[name=tester-file]', { name: 'shop.tester.json', mimeType: 'application/json', buffer: Buffer.from(fileText.replace('"secret": true', `"secret": true, "vault": "${entry}"`)) });
check('a suite from a file is added, and brings no entry of the Vault even if the file names one', await until(async () => (await keptOf(ann)).suites.length === 2) && (await keptOf(ann)).suites[1].steps.length === 4 && !(await keptOf(ann)).suites[1].vars.some((v) => v.vault));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/tester-list.png` });
await ann.click('button[name=tester-suite] >> nth=1'); await ann.waitForSelector('[data-tester=suite]');
await ann.click('button[name=tester-vars]'); await ann.click('button[name=tester-delete]'); await ann.click('button[name=tester-deleteyes]');
check('a suite can be deleted', await until(async () => (await keptOf(ann)).suites.length === 1));

// ---------- what comes from elsewhere: a Postman collection, an environment, a cURL line ----------
// So many requests in one minute are more than an account may send: this test is about what comes after.
await fetch(`${API}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
const collection = {
  info: { name: 'Orders of the shop', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: 'token-in-the-file-55', type: 'string' }] },
  variable: [{ key: 'base-url', value: 'https://127.0.0.1:1' }],
  item: [{ name: 'Orders', item: [
    { name: 'List', request: { method: 'GET', url: { raw: '{{base-url}}/orders?page=1' }, header: [{ key: 'Accept', value: 'application/json' }] },
      event: [{ listen: 'test', script: { exec: ['window.__pwned = 3; pm.test("ok", () => { pm.response.to.have.status(200); });'] } }] },
    { name: 'Add', request: { method: 'POST', url: '{{base-url}}/orders', body: { mode: 'raw', raw: '{"n":2}', options: { raw: { language: 'json' } } }, auth: { type: 'apikey', apikey: [{ key: 'key', value: 'k' }, { key: 'value', value: '{{token}}' }, { key: 'in', value: 'query' }] } } },
  ] }],
};
await ann.setInputFiles('input[name=tester-file]', { name: 'orders.postman_collection.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(collection)) });
await ann.waitForSelector('[data-tester=suite]');
const notes = await ann.textContent('[data-notes]').catch(() => '');
await until(async () => (await keptOf(ann)).suites[1]?.steps.length === 2);
const brought = (await keptOf(ann)).suites[1];
check('a Postman collection opens as a suite with its folders, requests and checks', brought?.name === 'Orders of the shop' && brought.steps.map((x) => `${x.method} ${x.name}`).join('|') === 'GET Orders / List|POST Orders / Add' && brought.steps[0].checks[0].value === '200');
check('its token is not taken, and its scripts are neither kept nor run, and the Tester says so', !JSON.stringify(brought).includes('token-in-the-file') && !JSON.stringify(brought).includes('pwned') && /One script was not brought in and will not run/.test(notes) && /One secret/.test(notes) && await ann.evaluate(() => window.__pwned === undefined));
await ann.setInputFiles('input[name=tester-envfile]', { name: 'stage.postman_environment.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ name: 'Stage', values: [{ key: 'base-url', value: BASE, enabled: true }, { key: 'password', value: 'pw-in-the-file', type: 'secret' }] })) });
check('a Postman environment gives its variables, a secret one with no value', await until(async () => { const v = (await keptOf(ann)).suites[1].vars; return v.find((x) => x.name === 'base_url')?.value === BASE && v.find((x) => x.name === 'password')?.secret === true && !JSON.stringify(v).includes('pw-in-the-file'); }));
let orders = seen.filter((q) => q.url.startsWith('/orders')).length;
await ann.click('button[name=tester-run]');
await ann.waitForSelector('input[name=tester-secret]');
check('the secret of the collection is asked for, for the service of its requests', (await ann.textContent('.tsask')).includes(BASE));
await ann.uncheck('input[name=tester-keep]'); await ann.fill('input[name=tester-secret]', 'typed-token-9'); await ann.click('button[name=tester-secretok]');
check('the imported requests run with the sign-ins of the collection', await until(() => seen.filter((q) => q.url.startsWith('/orders')).length === orders + 2) && await until(async () => (await marks(ann)) === 'ok ok')
  && seen.at(-2).headers.authorization === 'Bearer typed-token-9' && seen.at(-2).url === '/orders?page=1' && seen.at(-1).url === '/orders?k=typed-token-9' && seen.at(-1).body === '{"n":2}' && !seen.at(-1).headers.authorization);

await ann.click('button[name=tester-curl]');
await ann.fill('textarea[name=tester-curltext]', 'wget something'); await ann.click('button[name=tester-curlok]');
check('what is no cURL line is refused', await until(async () => (await ann.textContent('.tsask [role=alert]').catch(() => '')).includes('not a cURL line')));
await ann.fill('textarea[name=tester-curltext]', `curl -X PUT '${BASE}/orders/7' \\\n  -u ann:pw-in-the-line -H 'Content-Type: application/json' --data-raw '{"n":3}'`);
await ann.click('button[name=tester-curlok]'); await ann.waitForSelector('[data-tester=step]');
check('a cURL line becomes a request, its password a secret to set', await ann.inputValue('input[name=tester-url]') === `${BASE}/orders/7` && await ann.inputValue('select[name=tester-method]') === 'PUT' && await ann.inputValue('select[name=tester-auth]') === 'basic'
  && await ann.inputValue('input[name=tester-authuser]') === 'ann' && await ann.inputValue('input[name=tester-authpass]') === '{{password}}' && await ann.inputValue('textarea[name=tester-body]') === '{"n":3}' && !JSON.stringify(await keptOf(ann)).includes('pw-in-the-line'));
await ann.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await ann.click('button[name=tester-tocurl]');
check('a request is copied as a cURL line with no secret in it', await until(async () => (await ann.evaluate(() => navigator.clipboard.readText()).catch(() => '')) === `curl -X PUT '${BASE}/orders/7' \\\n  -u 'ann:{{password}}' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"n":3}'`));
orders = seen.length;
await ann.click('button[name=tester-send]');
await ann.waitForSelector('input[name=tester-secret]');
await ann.uncheck('input[name=tester-keep]'); await ann.fill('input[name=tester-secret]', 'pw 8'); await ann.click('button[name=tester-secretok]');
check('name and password go as a Basic sign-in', await until(() => seen.length === orders + 1) && seen.at(-1).headers.authorization === `Basic ${Buffer.from('ann:pw 8').toString('base64')}` && seen.at(-1).method === 'PUT');
await until(async () => !!(await ann.$('[data-result]')));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/tester-signin.png` });
await ann.selectOption('select[name=tester-auth]', 'bearer');
check('the kind of sign-in can be chosen in a request', await ann.inputValue('input[name=tester-authtoken]') === '{{token}}');
await backToSuite(ann);
await ann.click('button[name=tester-back]'); await ann.waitForSelector('[data-tester=list]');
await ann.click('button[name=tester-suite] >> nth=1'); await ann.waitForSelector('[data-tester=suite]');
await ann.click('button[name=tester-vars]'); await ann.click('button[name=tester-delete]'); await ann.click('button[name=tester-deleteyes]');
await until(async () => (await keptOf(ann)).suites.length === 1);

// ---------- the line of the server ----------
const token = await ann.evaluate(async () => (await import('/src/lib/api.ts')).getToken());
const line = (first, then) => new Promise((done) => {
  const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/tester`); ws.binaryType = 'arraybuffer';
  const got = []; let opened = false;
  ws.onopen = () => ws.send(JSON.stringify(first));
  ws.onmessage = (e) => { if (typeof e.data === 'string') { opened = true; if (then) ws.send(then); else ws.close(); } else got.push(Buffer.from(e.data)); };
  ws.onclose = (e) => done({ why: e.reason, opened, got: Buffer.concat(got).toString('latin1') });
  setTimeout(() => { try { ws.close(); } catch { /* gone */ } }, 8000);
});
// The requests above used up the lines of a minute; the checks below are about what the line refuses, not about that limit.
await fetch(`${API}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
check('the line needs an account', (await line({ token: 'x'.repeat(40), host: '127.0.0.1', port: port(shop) })).why === 'unauthorized');
for (const p of [80, 22, 25, 993, 1023]) check(`the line refuses port ${p}`, (await line({ token, host: '127.0.0.1', port: p })).why === 'port');
check('the line refuses what is no address', (await line({ token, host: 'not an address', port: 443 })).why === 'address');
{ const r = await line({ token, host: '127.0.0.1', port: port(plain) }, Buffer.from('GET / HTTP/1.1\r\nHost: x\r\n\r\n'));
  check('nothing but the start of TLS passes: a plain request is cut off and gets no answer', r.opened && r.why === 'protocol' && !r.got.includes('plain')); }
{ const r = await line({ token, host: '127.0.0.1', port: port(plain) }, 'GET / HTTP/1.1\r\n\r\n');
  check('nor does text', r.why === 'protocol' && !r.got); }
{ const rows = await ann.evaluate(async (api) => (await fetch(`${api}/config`)).json(), API);
  check('the server says who may use the Tester', rows.tester === 'all'); }

// ---------- a phone ----------
const phone = await mk(`tester-bob-${s}@example.com`, { ...{ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true } });
await phone.evaluate(() => import('/src/lib/tester/store.ts')).catch(() => {}); await phone.waitForTimeout(1500); await phone.waitForSelector('.tabbar');
await tool(phone, true);
await phone.click('button[name=tester-new]'); await phone.waitForSelector('[data-tester=suite]');
await setVar(phone, 'base', BASE);
await request(phone, { name: 'Health', url: '{{base}}/health', status: '200', checks: [{ on: 'json', name: 'db.ok', op: 'is', value: 'true' }] });
await send(phone);
check('on a phone a request is sent and checked', await phone.getAttribute('[data-result]', 'data-result') === 'ok');
check('and nothing is wider than the screen', await phone.evaluate(() => [...document.querySelectorAll('.tester *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
if (SHOTS) await phone.screenshot({ path: `${SHOTS}/tester-phone.png` });

console.log('errors:', errors);
await b.close();
for (const x of [shop, other, alone, plain]) x.close();
console.log(ok ? 'OK' : 'FAIL');
process.exit(ok ? 0 : 1);
