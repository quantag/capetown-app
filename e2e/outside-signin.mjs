// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Signing in with Microsoft and with ORCID. This test plays both services itself (authorize, token, keys) on port
// 9557, so the whole exchange with the server and the app is the real one. A new id makes an account with no
// email, the same id opens it again, an id is added to an existing account in Settings, and a result is good only
// once, only for the browser that started, and only when the service's signature, issuer, audience and our nonce fit.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash, createSign, generateKeyPairSync, randomBytes } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const URL_ = 'http://localhost:5173', API = 'http://localhost:8080', BASE = 'http://localhost:9557';
const APP = {
  orcid: { client: process.env.ORCID_CLIENT_ID ?? 'APP-E2ETESTCLIENT000', secret: process.env.ORCID_CLIENT_SECRET ?? 'e2e-orcid-secret', scope: 'openid' },
  microsoft: { client: process.env.MICROSOFT_CLIENT_ID ?? '00000000-0000-4000-8000-00000000e2e0', secret: process.env.MICROSOFT_CLIENT_SECRET ?? 'e2e-microsoft-secret', scope: 'openid profile' },
};
const PERSONAL = '9188040d-6c67-4c5b-b112-36a304b66dad', COMPANY = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const oid = (n) => `00000000-0000-4000-8000-${String(s).slice(-8)}000${n}`;
const errors = [];
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const s = Date.now();
// iDs of this run: sixteen digits in four groups.
const iD = (n) => `0000-${String(s).slice(-8, -4)}-${String(s).slice(-4)}-000${n}`;

// ---- orcid.org, played here ----
const good = generateKeyPairSync('rsa', { modulusLength: 2048 }), other = generateKeyPairSync('rsa', { modulusLength: 2048 });
// A name of its own for this run's key: the server keeps a service's keys for a while, also over a second try.
const KID = `k${Date.now()}`;
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
/** Who "signs in at ORCID" next, and what goes wrong on purpose. */
let next = { sub: iD(1), name: 'Sofia Garcia' };
const codes = new Map();
const seen = { authorize: [], secretInBrowser: false, tokenCalls: 0 };
const w0 = {};
const orcid = createServer((req, res) => {
  const u = new URL(req.url, BASE);
  const ms = u.pathname.startsWith('/ms/'), kind = ms ? 'microsoft' : 'orcid', app = APP[kind];
  const path = ms ? u.pathname.slice(3) : u.pathname;
  if (path === '/oauth/jwks' || path === '/common/discovery/v2.0/keys') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ keys: [{ ...good.publicKey.export({ format: 'jwk' }), kid: KID, use: 'sig', alg: 'RS256', ...(ms ? { issuer: w0.keyIssuer ?? `${BASE}/ms/{tenantid}/v2.0` } : {}) }] })); }
  if (path === '/oauth/authorize' || path === '/common/oauth2/v2.0/authorize') {
    const q = Object.fromEntries(u.searchParams);
    seen.authorize.push({ kind, ...q });
    if (req.url.includes(app.secret)) seen.secretInBrowser = true;
    const back = new URL(q.redirect_uri);
    back.searchParams.set('state', q.state);
    if (q.client_id !== app.client || q.response_type !== 'code' || q.scope !== app.scope || next.deny) back.searchParams.set('error', 'access_denied');
    else { const code = randomBytes(8).toString('hex'); codes.set(code, { kind, nonce: q.nonce, redirect: q.redirect_uri, who: next }); back.searchParams.set('code', code); }
    res.statusCode = 302; res.setHeader('location', back.toString()); return res.end();
  }
  if ((path === '/oauth/token' || path === '/common/oauth2/v2.0/token') && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      seen.tokenCalls++;
      const f = Object.fromEntries(new URLSearchParams(body));
      const c = codes.get(f.code); codes.delete(f.code);
      if (!c || c.kind !== kind || f.client_id !== app.client || f.client_secret !== app.secret || f.grant_type !== 'authorization_code' || f.redirect_uri !== c.redirect) { res.statusCode = 400; return res.end('{"error":"invalid_grant"}'); }
      const w = c.who, now = Math.floor(Date.now() / 1000);
      const head = b64({ alg: w.alg ?? 'RS256', kid: KID, typ: 'JWT' });
      const who = ms
        ? { iss: w.iss ?? `${BASE}/ms/${w.tid}/v2.0`, sub: 'pairwise-' + w.oid, tid: w.tid, oid: w.oid, ...(w.user ? { preferred_username: w.user } : {}) }
        : { iss: w.iss ?? BASE, sub: w.sub };
      const claims = b64({ ...who, ...(w.azp ? { azp: w.azp } : {}), aud: w.aud ?? app.client, exp: now + (w.expired ? -3600 : 600), iat: now, nonce: w.nonce ?? c.nonce, ...(w.name ? { name: w.name } : {}), ...(w.given ? { given_name: w.given, family_name: w.family } : {}) });
      const sig = w.alg === 'none' ? '' : createSign('RSA-SHA256').update(`${head}.${claims}`).sign(w.badKey ? other.privateKey : good.privateKey).toString('base64url');
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ access_token: 'unused', token_type: 'bearer', id_token: `${head}.${claims}.${sig}` }));
    });
    return;
  }
  res.statusCode = 404; res.end();
});
await new Promise((r) => orcid.listen(9557, r));

// ---- the same exchange without a browser ----
const post = async (path, body, headers = {}) => {
  const res = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: URL_, ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const hop = async (url) => { const r = await fetch(url, { redirect: 'manual' }); return { status: r.status, to: r.headers.get('location') ?? '' }; };
/** Start, "ORCID", callback. Gives what the app would find in its address, and its secret. */
async function flow(kind, who) {
  // Sign-in routes take 60 requests a minute from one address; this test alone would use them up.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  next = who;
  const verifier = randomBytes(32).toString('base64url');
  const start = await post(`/auth/${kind}/start`, { challenge: createHash('sha256').update(verifier).digest('base64url'), path: '/' });
  const atOrcid = await hop(start.body.url);
  const cb = await hop(atOrcid.to);
  const m = /#signin(-error)?=[a-z]+\.(.+)$/.exec(cb.to);
  return { kind, verifier, start, callbackUrl: atOrcid.to, back: cb.to, ticket: m && !m[1] ? m[2] : null, error: m && m[1] ? m[2] : null };
}
const finish = (f, verifier = f.verifier, kind = f.kind) => post(`/auth/${kind}/finish`, { ticket: f.ticket, verifier });
const one = async (q, a = []) => (await db.query(q, a)).rows[0];

const b = await chromium.launch();
const tokens = new Map();
async function page() {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  p.on('request', (q) => { const a = q.headers().authorization; if (a?.startsWith('Bearer ')) tokens.set(p, a.slice(7)); });
  await p.goto(URL_);
  return p;
}
const inApp = async (p) => { await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const ways = (p) => p.$$eval('.signins .passkey', (els) => els.map((e) => e.textContent));

try {
  const cfg = await (await fetch(`${API}/config`)).json();
  check('the server says which services are set up, and gives no secret', cfg.orcid === true && cfg.microsoft === true && cfg.microsoftClientId === APP.microsoft.client && !JSON.stringify(cfg).includes('secret'));

  // ---- a new person signs in with ORCID in the browser ----
  const N = await page();
  next = { sub: iD(1), name: 'Sofia Garcia' };
  await N.waitForSelector('button[name=orcid]');
  check('the services are offered in the agreed order: Microsoft, then ORCID', (await N.$$eval('.outsidebtn', (els) => els.map((e) => e.getAttribute('name')))).join() === 'microsoft,orcid');
  if (process.env.SHOTS) await N.screenshot({ path: `${process.env.SHOTS}/outside-login.png` });
  await N.click('button[name=orcid]');
  await inApp(N);
  const acct = await one(`SELECT u.id, u.email, u.name, u.google_sub FROM users u JOIN sign_ins w ON w.user_id=u.id WHERE w.kind='orcid' AND w.subject=$1`, [iD(1)]);
  check('a new iD makes an account, with the name ORCID gave and no email', !!acct && acct.email === '' && acct.name === 'Sofia Garcia' && acct.google_sub === `orcid:${iD(1)}`);
  check('the address keeps nothing of the sign-in', !N.url().includes('signin'));
  const q0 = seen.authorize[0];
  check('ORCID was asked for the iD only, with a state and a nonce', q0.kind === 'orcid' && q0.scope === 'openid' && q0.response_type === 'code' && q0.state.length >= 40 && q0.nonce.length >= 16 && q0.redirect_uri === `${API}/auth/orcid/callback`);
  check('the secret never passes through the browser', !seen.secretInBrowser && seen.tokenCalls === 1);
  await N.click('button[title="Menu"]'); await N.click('.menu button:has-text("Settings")');
  await N.click('.settings >> text=Privacy and Security'); await N.click('.settings >> text=Sign-in Methods');
  await N.waitForSelector('.signins .passkey');
  let list = await ways(N);
  check('the list of ways shows ORCID with the iD', list.length === 1 && list[0].includes('ORCID') && list[0].includes(iD(1)));

  // ---- the same exchange step by step ----
  let f = await flow('orcid', { sub: iD(1), name: 'Sofia G.' });
  let r = await finish(f);
  check('the same iD opens the same account', r.status === 200 && r.body.user?.id === acct.id && r.body.user.email === '');
  check('a result is good once', (await finish(f)).status === 401);
  check('a callback cannot be played twice', (await hop(f.callbackUrl)).status === 400);
  f = await flow('orcid', { sub: iD(2), name: 'Two' });
  check('without the secret of the browser that started, the result is worth nothing', (await finish(f, randomBytes(32).toString('base64url'))).status === 401);
  check('and it is gone after that try', (await finish(f)).status === 401);
  check('nothing was made for it', !(await one(`SELECT 1 AS x FROM sign_ins WHERE kind='orcid' AND subject=$1`, [iD(2)])));

  for (const [what, who] of [
    ['a token signed with another key', { sub: iD(3), badKey: true }],
    ['a token for another client', { sub: iD(3), aud: 'APP-SOMEBODYELSE0000' }],
    ['a token of another issuer', { sub: iD(3), iss: 'https://example.invalid' }],
    ['a token with another nonce', { sub: iD(3), nonce: 'not-ours' }],
    ['a token that has run out', { sub: iD(3), expired: true }],
    ['a token without a signature', { sub: iD(3), alg: 'none' }],
    ['something that is not an ORCID iD', { sub: 'admin' }],
  ]) {
    f = await flow('orcid', who);
    check(`${what} is refused`, f.error === 'failed' && !f.ticket);
  }
  f = await flow('orcid', { sub: iD(3), deny: true });
  check('a person who says no at ORCID comes back with that, and nothing else', f.error === 'denied' && f.back.startsWith(`${URL_}/#`));
  check('no account came of any of it', !(await one(`SELECT 1 AS x FROM sign_ins WHERE kind='orcid' AND subject=$1`, [iD(3)])));
  f = await flow('orcid', { sub: iD(4), given: 'Ada', family: 'Lovelace' });
  r = await finish(f);
  check('given and family name make the name when there is no other', r.status === 200 && r.body.user.name === 'Ada Lovelace');
  f = await flow('orcid', { sub: iD(5), name: `spam-${s}@example.invalid \u202e` });
  r = await finish(f);
  check('a name that looks like an address is not taken', r.status === 200 && r.body.user.name === 'GateCape user');

  check('a start from a foreign page is refused', (await post('/auth/orcid/start', { challenge: 'A'.repeat(43), path: '/' }, { origin: 'https://example.invalid' })).status === 403);
  check('the way back cannot name another site', [400, 422].includes((await post('/auth/orcid/start', { challenge: 'A'.repeat(43), path: '//example.invalid/' })).status));
  check('a made-up state gets no further', (await hop(`${API}/auth/orcid/callback?code=x&state=${'B'.repeat(43)}`)).status === 400);

  // ---- Microsoft: personal and company accounts ----
  const M = await page();
  next = { tid: PERSONAL, oid: oid(1), name: 'Mia Personal', user: `mia-${s}@outlook.invalid` };
  await M.click('button[name=microsoft]');
  await inApp(M);
  const sub1 = `${PERSONAL}.${oid(1)}`;
  const m1 = await one(`SELECT u.id, u.email, u.name, w.email AS label FROM users u JOIN sign_ins w ON w.user_id=u.id WHERE w.kind='microsoft' AND w.subject=$1`, [sub1]);
  check('a personal Microsoft account makes an account: name taken, no email, the user name only as the owner\'s label', !!m1 && m1.email === '' && m1.name === 'Mia Personal' && m1.label === `mia-${s}@outlook.invalid`);
  const qm = seen.authorize.find((q) => q.kind === 'microsoft');
  check('Microsoft was asked for sign-in only, nothing of a mailbox', qm.scope === 'openid profile' && qm.redirect_uri === `${API}/auth/microsoft/callback` && qm.prompt === 'select_account');
  f = await flow('microsoft', { tid: PERSONAL, oid: oid(1), name: 'Mia Renamed', user: `changed-${s}@outlook.invalid` });
  r = await finish(f);
  check('the same account opens it again, whatever its user name says now', r.status === 200 && r.body.user.id === m1.id);
  f = await flow('microsoft', { tid: COMPANY, oid: oid(1), name: 'Mia At Work', user: `mia-${s}@outlook.invalid` });
  r = await finish(f);
  check('the same person id in a company directory is another account, also with the same user name', r.status === 200 && r.body.user.id !== m1.id);
  f = await flow('microsoft', { tid: COMPANY, oid: oid(2), name: 'x', iss: `${BASE}/ms/${PERSONAL}/v2.0` });
  check('a token whose issuer is not its own directory is refused', f.error === 'failed');
  f = await flow('microsoft', { tid: COMPANY, oid: oid(2), name: 'x', iss: 'https://login.example.invalid/' + COMPANY + '/v2.0' });
  check('a token of a foreign issuer is refused', f.error === 'failed');
  f = await flow('microsoft', { tid: COMPANY, oid: 'not-an-id', name: 'x' });
  check('a token without a proper person id is refused', f.error === 'failed');
  f = await flow('microsoft', { tid: COMPANY, oid: oid(2), name: 'x', badKey: true });
  check('a Microsoft token signed with another key is refused', f.error === 'failed');
  f = await flow('microsoft', { tid: COMPANY, oid: oid(2), name: 'x', aud: APP.orcid.client });
  check('a Microsoft token for another client is refused', f.error === 'failed');
  f = await flow('microsoft', { tid: COMPANY, oid: oid(2), name: 'x', aud: [APP.microsoft.client, 'another-app'], azp: 'another-app' });
  check('a token made out to several apps and asked for by another one is refused', f.error === 'failed');
  f = await flow('microsoft', { tid: COMPANY, oid: oid(5), name: 'x', aud: [APP.microsoft.client, 'another-app'], azp: APP.microsoft.client });
  check('one that this app asked for is taken', !!f.ticket);
  f = await flow('microsoft', { tid: COMPANY, oid: oid(3), name: 'x' });
  check('a result of one service is not taken as the other\'s', (await finish(f, f.verifier, 'orcid')).status === 401 && !(await one(`SELECT 1 AS x FROM sign_ins WHERE subject=$1`, [`${COMPANY}.${oid(3)}`])));
  const st = await post('/auth/microsoft/start', { challenge: 'A'.repeat(43), path: '/' });
  const stateM = new URL(st.body.url).searchParams.get('state');
  check('a state of one service does not pass at the other\'s callback', (await hop(`${API}/auth/orcid/callback?code=x&state=${stateM}`)).status === 400);

  // ---- an existing account adds an iD in Settings ----
  const A = await page();
  await A.fill('input[type=email]', `orcid-a-${s}@x.com`); await A.click('.devlogin button:has-text("Sign in")');
  await inApp(A);
  const tA = tokens.get(A);
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("Settings")');
  await A.click('.settings >> text=Privacy and Security'); await A.click('.settings >> text=Sign-in Methods');
  await A.waitForSelector('.signins button[name=orcid]');
  next = { sub: iD(6), name: 'Another Name' };
  await A.click('.signins button[name=orcid]');
  await A.waitForFunction(() => document.querySelectorAll('.signins .passkey').length === 2, null, { timeout: 30000 });
  list = await ways(A);
  check('back from ORCID the list has the iD as a second way', list[1].includes('ORCID') && list[1].includes(iD(6)) && !A.url().includes('signin'));
  const meA = await one(`SELECT u.id, u.email, u.name FROM users u WHERE u.email=$1`, [`orcid-a-${s}@x.com`]);
  check('the account keeps its own email and name', meA.email === `orcid-a-${s}@x.com` && meA.name !== 'Another Name');
  f = await flow('orcid', { sub: iD(6), name: 'Another Name' });
  r = await finish(f);
  const loose = r.body.token;
  check('the added iD opens that account', r.status === 200 && r.body.user.id === meA.id && (await one('SELECT name FROM users WHERE id=$1', [meA.id])).name === meA.name);

  next = { tid: COMPANY, oid: oid(4), name: 'Work Me', user: `work-${s}@company.invalid` };
  await A.click('.signins button[name=microsoft]');
  await A.waitForFunction(() => document.querySelectorAll('.signins .passkey').length === 3, null, { timeout: 30000 });
  list = await ways(A);
  check('a Microsoft account is added the same way and shows its user name', list[2].includes('Microsoft') && list[2].includes(`work-${s}@company.invalid`));
  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/outside-added.png` });

  // An iD that opens another account cannot be added.
  next = { sub: iD(1), name: 'Sofia Garcia' };
  await A.click('.signins button[name=orcid]');
  await A.waitForSelector('.signins .error', { timeout: 30000 });
  check('an iD that opens another account is refused, in words', /already opens another GateCape account/.test(await A.textContent('.signins .error')) && (await ways(A)).length === 3);

  // Somebody else's finished sign-in, sent as a link: nothing happens in a signed-in app or on the sign-in screen.
  f = await flow('orcid', { sub: iD(7), name: 'Stranger' });
  await A.goto(`${URL_}/#signin=orcid.${f.ticket}`); await A.reload();
  await A.waitForSelector('.sidebar');
  await A.waitForTimeout(1500);
  check('a link with a stranger\'s result adds nothing to my account', (await (await fetch(`${API}/me/sign-ins`, { headers: { authorization: `Bearer ${tA}` } })).json()).signIns.length === 3);
  const V = await page();
  await V.goto(`${URL_}/#signin=orcid.${f.ticket}`); await V.reload();
  await V.waitForSelector('button[name=orcid]');
  await V.waitForTimeout(1500);
  check('and the address is cleaned of it', !A.url().includes('signin') && !V.url().includes('signin'));
  check('nor does it sign anybody in', !(await V.$('.sidebar')) && !(await V.$('.welcome')) && !(await one(`SELECT 1 AS x FROM sign_ins WHERE kind='orcid' AND subject=$1`, [iD(7)])));
  check('a sign-in with no approved device cannot add an iD', (await post('/me/sign-ins/orcid', { ticket: f.ticket, verifier: f.verifier }, { authorization: `Bearer ${loose}` })).status === 403);
} catch (e) {
  console.log('FAIL', e.stack ?? e);
  failed = true;
}
console.log('errors', errors);
await b.close();
await db.end();
orcid.close();
process.exit(failed ? 1 : 0);
