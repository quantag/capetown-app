// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Many files to the Disk in one request (POST /disk/pack), asked directly: what is written and what is taken away in
// one step, and everything that must be refused with nothing changed: ids of other people's files, wrong sums, a body
// that is longer or shorter than it says, two devices that replace the same row, a refusal in the middle.
import { createRequire } from 'node:module';
import { request } from 'node:http';
import { randomUUID, randomBytes } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const API = process.env.API_URL ?? 'http://localhost:8080', URL_ = process.env.APP_URL ?? 'http://localhost:5173', s = Date.now();
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };

/** The session of an approved device, taken from the app's own requests. */
const b = await chromium.launch();
const device = async (n) => {
  const p = await (await b.newContext({ serviceWorkers: 'block' })).newPage();
  let token = '';
  p.on('request', (r) => { const a = r.headers().authorization; if (a?.startsWith('Bearer ') && /\/inbox|\/conversations/.test(r.url())) token = a.slice(7); });
  await p.goto(URL_); await p.fill('input[type=email]', `dp${n}${s}\x40x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  for (let i = 0; i < 40 && !token; i++) await p.waitForTimeout(250);
  return token;
};
const [A, B] = await Promise.all([device('a'), device('b')]);
await b.close();

const call = async (token, method, path, body) => { const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };
const raw = async (token, body) => { const r = await fetch(`${API}/disk/pack`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' }, body }); return { status: r.status, json: await r.json().catch(() => null) }; };
const meta = () => randomBytes(96).toString('base64');
const file = (n, id = randomUUID()) => { const bytes = randomBytes(n); return { row: { id: randomUUID(), meta: meta(), file: id, size: n }, bytes }; };
const build = (items, drop = [], more = Buffer.alloc(0)) => { const head = Buffer.from(JSON.stringify({ items: items.map((i) => i.row), drop })), n = Buffer.alloc(4); n.writeUInt32BE(head.length); return Buffer.concat([n, head, ...items.flatMap((i) => (i.bytes ? [i.bytes] : [])), more]); };
const list = async (t) => (await call(t, 'GET', '/disk')).json;
const read = async (t, id) => { const r = await call(t, 'GET', `/attachments/${id}`); if (r.status !== 200) return null; const f = await fetch(r.json.downloadUrl); return f.ok ? Buffer.from(await f.arrayBuffer()) : null; };

// ---------- what works ----------
const one = file(1000), two = file(3), dir = { row: { id: randomUUID(), meta: meta() } };
let r = await raw(A, build([dir, one, two]));
check('a folder and two files are written in one request', r.status === 200 && r.json.rows.length === 3 && r.json.rows.every((x) => x.v === 1), JSON.stringify(r));
let l = await list(A);
check('they stand in the list with their sizes, and count', l.items.length === 3 && l.items.find((i) => i.id === one.row.id).size === 1000 && l.used === 1003, JSON.stringify({ n: l.items.length, used: l.used }));
check('each file has its own bytes', (await read(A, one.row.file))?.equals(one.bytes) && (await read(A, two.row.file))?.equals(two.bytes));
const next = file(500);
r = await raw(A, build([next], [{ id: one.row.id, v: 1 }]));
l = await list(A);
check('a file takes the place of another in one step, and the old bytes go', r.status === 200 && l.items.length === 3 && !l.items.some((i) => i.id === one.row.id) && l.used === 503 && (await read(A, one.row.file)) === null, JSON.stringify(l.used));

// ---------- what is refused, with nothing changed ----------
const same = async (name, token, body, status) => { const was = JSON.stringify(await list(token)), x = await raw(token, body); check(name, x.status === status && JSON.stringify(await list(token)) === was, JSON.stringify(x)); };
const mine = file(200), theirs = file(700);
await raw(B, build([theirs]));
await same('the id of another account’s file is refused', A, build([mine, file(50, theirs.row.file)]), 409);
check('that file is unchanged and still its owner’s, also after the refusal', (await read(B, theirs.row.file))?.equals(theirs.bytes) && (await list(B)).items.length === 1);
check('and nothing of the refused request was kept', (await read(A, mine.row.file)) === null);
await same('another account’s file cannot be named as one that was uploaded', A, build([{ row: { id: randomUUID(), meta: meta(), file: theirs.row.file } }]), 400);
await same('the id of another account’s row is refused', A, build([{ row: { id: theirs.row.id, meta: meta() } }]), 409);
await same('another account’s row cannot be taken away', A, build([], [{ id: theirs.row.id, v: 1 }]), 409);
const again = file(20, one.row.file);
await same('the id of a file that was deleted is not used again', A, build([again]), 409);
await same('a body longer than its list says', A, build([file(10)], [], Buffer.alloc(1)), 400);
const short = file(10); short.row.size = 11;
await same('a body shorter than its list says', A, build([short]), 400);
const twice = randomUUID();
await same('one file id twice', A, build([file(10, twice), file(10, twice)]), 400);
for (const size of [0, -1, 1.5, 2 ** 53]) { const f = file(10); f.row.size = size; await same(`a size of ${size}`, A, build([f]), 400); }
await same('a list that is no JSON', A, Buffer.from([0, 0, 0, 3, 1, 2, 3]), 400);
await same('a list longer than the body', A, Buffer.from([0x7f, 255, 255, 255, 1]), 400);
await same('an empty body', A, Buffer.alloc(0), 400);
// On a line of its own: the server does not read on, so nothing else can be asked on that line.
const big = await new Promise((done) => { const q = request(`${API}/disk/pack`, { method: 'POST', agent: false, headers: { authorization: `Bearer ${A}`, 'content-type': 'application/octet-stream' } }, (x) => { x.resume(); done(x.statusCode); q.destroy(); }); q.on('error', () => done(-1)); q.end(Buffer.alloc(9 * 1024 * 1024)); });
check('more than 8 MB is refused', big === 413, big);
await same('more than fits on the Disk', A, build([file(3_100_000)]), 507);
const half = file(30);
await same('a refusal in the middle leaves none of the files', A, build([half, { row: { id: next.row.id, meta: meta() } }]), 409);
check('their bytes are gone too', (await read(A, half.row.file)) === null && (await list(A)).used === 503);
check('without a session nothing is read', (await fetch(`${API}/disk/pack`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: build([file(10)]) })).status === 401);

// ---------- two devices at once ----------
const x = file(40), y = file(41), both = await Promise.all([raw(A, build([x], [{ id: next.row.id, v: 1 }])), raw(A, build([y], [{ id: next.row.id, v: 1 }]))]);
l = await list(A);
const won = both[0].status === 200 ? x : y, lost = won === x ? y : x;
check('of two devices that replace the same row, one is told no', both.map((z) => z.status).sort().join() === '200,409' && l.items.length === 3 && l.items.some((i) => i.id === won.row.id) && !l.items.some((i) => i.id === lost.row.id) && (await read(A, lost.row.file)) === null, JSON.stringify(both));
const gone = await call(A, 'POST', '/disk/delete', { ids: l.items.map((i) => i.id) });
check('everything can be deleted as before', gone.status === 200 && gone.json.used === 0);
console.log(ok ? 'OK' : 'NOT OK'); process.exit(ok ? 0 : 1);
