// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: DB, the client for PostgreSQL databases, against the real PostgreSQL of the tests (DATABASE_URL).
// GateCape's line passes only encrypted connections, so this test puts fronts before the database that do what
// PostgreSQL does when ssl is on: answer the request for encryption with 'S' and speak TLS, with a certificate of the
// test. Covered: a pasted address (its password is not taken), the certificate nobody vouches for (asked once, kept,
// and a changed one stops), a wrong password, the tables, rows that try to run a script, sorting, a condition, pages,
// changing a cell and deleting a row, statements with several results, an error with its place, Stop, a transaction,
// kept statements, a CSV file, the password in the Vault and where it may go, fronts that are no database or offer
// no encryption or speak too early, an SSH tunnel (played with the package ssh2) with and without TLS inside, the
// password in the clear inside a tunnel, and a phone. The protocol itself: apps/web/test/db.test.ts.
import { createRequire } from 'node:module';
import { generateKeyPairSync, X509Certificate } from 'node:crypto';
import { connect, createServer } from 'node:net';
import { TLSSocket, createServer as tlsServer } from 'node:tls';
import { columns, editing } from './fixtures/db-edit.mjs';
import { certificates } from './fixtures/mail-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const req = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url));
const { Server, utils } = req('ssh2');
const pgLib = req('pg');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS;
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, v, v ? '' : more ?? ''); if (!v) ok = false; };
const s = Date.now();
const until = async (f, ms = 10_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const reset = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });

// ---------- the database ----------
const real = new globalThis.URL(process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown');
const USER = decodeURIComponent(real.username), PW = decodeURIComponent(real.password), DBNAME = real.pathname.slice(1), PGPORT = Number(real.port || 5432);
const SCHEMA = `dbtest_${s}`;
const pg = new pgLib.Client({ connectionString: real.href });
await pg.connect();
await pg.query(`CREATE SCHEMA ${SCHEMA}`);
await pg.query(`CREATE TABLE ${SCHEMA}.items (id serial PRIMARY KEY, name text NOT NULL, price numeric(10,2), note text)`);
await pg.query(`INSERT INTO ${SCHEMA}.items (name, price, note) SELECT 'Item ' || n, n * 1.5, CASE WHEN n % 7 = 0 THEN NULL ELSE 'note ' || n END FROM generate_series(1, 450) n`);
await pg.query(`UPDATE ${SCHEMA}.items SET name = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>', note = repeat('long ', 200) WHERE id = 3`);
await pg.query(`CREATE TABLE ${SCHEMA}."we""ird; DROP TABLE x" ("a b" int, "c""d" text)`);
await pg.query(`INSERT INTO ${SCHEMA}."we""ird; DROP TABLE x" VALUES (1, 'one')`);
await pg.query(`CREATE TABLE ${SCHEMA}.nokey (v text)`); await pg.query(`INSERT INTO ${SCHEMA}.nokey VALUES ('x')`);
await pg.query(`CREATE VIEW ${SCHEMA}.cheap AS SELECT id, name FROM ${SCHEMA}.items WHERE price < 10`);
await pg.query(`CREATE INDEX items_name ON ${SCHEMA}.items (name)`);

// ---------- fronts ----------
const cert = certificates();
const SSL = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);
const seen = { starts: 0, clear: [], swapped: 0 };
/** What PostgreSQL does with ssl on: 'S' to the request, then TLS; behind it, the real database. `how` changes that. */
function front(c, how = 'tls') {
  const srv = createServer((sock) => {
    sock.on('error', () => {});
    sock.once('data', (first) => {
      if (!first.equals(SSL)) { seen.clear.push(first.toString('latin1')); return sock.destroy(); }
      if (how === 'no') return sock.write('N');
      if (how === 'early') return sock.write(Buffer.concat([Buffer.from('S'), Buffer.from('R\0\0\0\x08\0\0\0\0', 'latin1')]));
      if (how === 'web') return sock.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      sock.write('S');
      const t = new TLSSocket(sock, { isServer: true, key: srv.cert.key, cert: srv.cert.cert });
      t.on('error', () => {});
      const up = connect(PGPORT, '127.0.0.1');
      up.on('error', () => t.destroy());
      t.once('data', (d) => { seen.starts++; up.write(d); t.pipe(up); });
      up.pipe(t);
      t.on('close', () => up.destroy()); up.on('close', () => t.destroy());
    });
  });
  srv.cert = c;
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}
/** A request to stop a statement, which a database takes as the first thing on a connection, encrypted or not. */
const isCancel = (b) => b.length === 16 && b.readUInt32BE(0) === 16 && b.readUInt32BE(4) === 80877102;
/**
 * Somebody in the middle who shows another's certificate without having its key: TLS 1.2, where the certificate
 * travels in the clear, from a server that holds `own`, with the certificate swapped for `shown` on the way. The
 * signature under the key exchange is then by a key that is not the shown certificate's.
 */
async function swapFront(own, shown) {
  const inner = tlsServer({ key: own.key, cert: own.cert, maxVersion: 'TLSv1.2' }, (t) => { seen.swapped++; t.on('error', () => {}); });
  inner.on('tlsClientError', () => {});
  await new Promise((r) => inner.listen(0, '127.0.0.1', r));
  const der = new X509Certificate(shown.cert).raw;
  const u24 = (n) => Buffer.from([n >> 16, (n >> 8) & 255, n & 255]);
  const srv = createServer((sock) => {
    sock.on('error', () => {});
    sock.once('data', (first) => {
      if (!first.equals(SSL)) return sock.destroy();
      sock.write('S');
      const up = connect(inner.address().port, '127.0.0.1');
      up.on('error', () => sock.destroy()); sock.pipe(up);
      sock.on('close', () => up.destroy()); up.on('close', () => sock.destroy());
      let got = Buffer.alloc(0), done = false;
      up.on('data', (d) => {
        if (done) return void sock.write(d);
        got = Buffer.concat([got, d]);
        // The records of the first flight, joined; then its messages, until ServerHelloDone (14) is whole.
        let hs = Buffer.alloc(0), at = 0;
        while (at + 5 <= got.length && got[at] === 22 && at + 5 + got.readUInt16BE(at + 3) <= got.length) { hs = Buffer.concat([hs, got.subarray(at + 5, at + 5 + got.readUInt16BE(at + 3))]); at += 5 + got.readUInt16BE(at + 3); }
        const out = []; let m = 0, whole = false;
        while (m + 4 <= hs.length && m + 4 + hs.readUIntBE(m + 1, 3) <= hs.length) {
          const type = hs[m], body = hs.subarray(m + 4, m + 4 + hs.readUIntBE(m + 1, 3));
          const now = type === 11 ? Buffer.concat([u24(der.length + 3), u24(der.length), der]) : body;
          out.push(Buffer.from([type]), u24(now.length), now);
          m += 4 + body.length;
          if (type === 14) { whole = true; break; }
        }
        if (!whole) return;
        done = true;
        const all = Buffer.concat(out), head = Buffer.from([22, got[1], got[2], all.length >> 8, all.length & 255]);
        sock.write(Buffer.concat([head, all, got.subarray(at)]));
      });
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}
/** A database with ssl off: 'N' to the request, then the real database in the clear. Only ever reached inside a tunnel. */
function plainFront(askClear = false) {
  const srv = createServer((sock) => {
    sock.on('error', () => {});
    sock.once('data', (first) => {
      if (isCancel(first)) return connect(PGPORT, '127.0.0.1').on('error', () => {}).end(first, () => sock.destroy());
      if (!first.equals(SSL)) return sock.destroy();
      sock.write('N');
      if (askClear) return sock.once('data', () => { sock.write(Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 3])); sock.on('data', (d) => seen.clear.push(d.toString('latin1'))); });
      const up = connect(PGPORT, '127.0.0.1');
      up.on('error', () => sock.destroy());
      sock.pipe(up); up.pipe(sock);
      sock.on('close', () => up.destroy()); up.on('close', () => sock.destroy());
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}
const port = (x) => x.address().port;
const alone = await front(cert.alone), trusted = await front(cert.good), noTls = await front(cert.alone, 'no'), early = await front(cert.alone, 'early'), web = await front(cert.alone, 'web');
const inside = await plainFront(), clear = await plainFront(true);
const swapped = await swapFront(cert.alone, cert.other); const sameCert = await swapFront(cert.alone, cert.alone);

// ---------- the SSH server, which only forwards ----------
const ssh = { keys: new Set(), forwards: [] };
function sshd() {
  const srv = new Server({ hostKeys: [generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })] }, (c) => {
    c.on('error', () => {});
    c.on('authentication', (x) => {
      if (x.method !== 'publickey') return x.reject(['publickey']);
      const k = [...ssh.keys].map((p) => utils.parseKey(p)).find((p) => p.type === x.key.algo && p.getPublicSSH().equals(x.key.data));
      return k && (!x.signature || k.verify(x.blob, x.signature, x.hashAlgo) === true) ? x.accept() : x.reject(['publickey']);
    });
    c.on('ready', () => {
      c.on('session', (accept) => { const ses = accept(); ses.on('pty', (a) => a?.()); ses.on('shell', (a) => { a().write('Welcome\r\n$ '); }); });
      c.on('tcpip', (accept, reject, info) => {
        ssh.forwards.push(`${info.destIP}:${info.destPort}`);
        if (info.destPort === 1) return reject();
        const ch = accept(), up = connect(info.destPort, '127.0.0.1');
        up.on('error', () => ch.close()); ch.on('error', () => {});
        ch.pipe(up); up.pipe(ch);
        ch.on('close', () => up.destroy()); up.on('close', () => { try { ch.close(); } catch { /* gone */ } });
      });
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

// ---------- the browser ----------
const b = await chromium.launch();
const mk = async (email, opts) => {
  const ctx = await b.newContext({ acceptDownloads: true, locale: 'en-US', ...opts });
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  // The authority of the "trusted" front: only a development build reads it.
  await ctx.addInitScript((root) => localStorage.setItem('mail-test-root', root), cert.root);
  const p = await ctx.newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const tool = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-development]'); await p.click('button[name=tool-db]'); await p.waitForSelector('button[name=db-new]'); };
const book = (p) => p.evaluate(async () => (await import('/src/lib/db/store.ts')).loadBook());
const add = async (p, o) => {
  await p.click('button[name=db-new]');
  await p.fill('input[name=db-host]', o.host ?? '127.0.0.1'); await p.fill('input[name=db-port]', String(o.port)); await p.fill('input[name=db-database]', DBNAME); await p.fill('input[name=db-user]', o.user ?? USER); await p.fill('input[name=db-name]', o.name);
  if (o.ssh) await p.selectOption('select[name=db-ssh]', { label: `SSH tunnel: ${o.ssh}` });
  await p.click('button[name=db-save]'); await p.waitForSelector(`[data-conn="${o.name}"]`);
};
const open = async (p, name) => { await p.click(`[data-conn="${name}"] button[name=db-open]`); await p.waitForSelector('.dbwin'); };
const state = (p, st, ms = 15_000) => p.waitForSelector(`.dbwin[data-state=${st}]`, { timeout: ms });
const failed = async (p) => { await state(p, 'failed'); return p.textContent('[data-failed]'); };
const leave = async (p) => { await p.click('.dbwin button[name=db-back]'); await p.waitForSelector('button[name=db-new]'); };
// The Vault asks for the master password, unless it was opened a moment ago: then it goes on by itself.
const unlock = async (p) => {
  await until(async () => !!(await p.$('.vaskbox input[type=password], .vaskbox button[name=vault-face]')) || !!(await p.$('.dbwin[data-state=open], .dbwin[data-state=failed], input[name=db-password], button[name=db-plainyes]')), 12_000);
  if (await p.$('.vaskbox button[name=vault-face]')) await p.click('.vaskbox button[name=vault-face]'); // since 1.204.0 the device's check alone opens it
  else if (await p.$('.vaskbox input[type=password]')) { await p.fill('.vaskbox input[type=password]', 'lamp otter cobalt ferry'); await p.keyboard.press('Enter'); }
};
const lock = (p) => p.evaluate(async () => { (await import('/src/lib/vault/vault.ts')).lock(); });
const typePw = async (p, pw) => { await p.waitForSelector('input[name=db-password]'); await p.fill('input[name=db-password]', pw); await p.click('button[name=db-ok]'); };
const cells = (p, sel = '.dbwin') => p.$$eval(`${sel} [data-grid] tbody tr`, (rows) => rows.map((r) => [...r.querySelectorAll('td:not(.dbn)')].map((c) => c.textContent)));
const heads = (p, sel = '.dbwin') => p.$$eval(`${sel} [data-grid] thead th:not(.dbn)`, (l) => l.map((x) => x.textContent.trim()));
const rel = async (p, name) => { await p.click(`[data-schema="${SCHEMA}"] button[data-rel="${name.replace(/"/g, '\\"')}"]`); await p.waitForSelector(`[data-table="${name.replace(/"/g, '\\"')}"]`); };
const run = async (p, sql) => { await p.click('button[name=db-query]'); await p.fill('textarea[name=db-sql]', sql); await p.click('button[name=db-run]'); await p.waitForSelector('button[name=db-run]'); await p.waitForSelector('[data-took]'); };
// A device with a fingerprint or face check that gives a key (PRF), for the Vault.
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}); };

try {
  await reset();
  const A = await mk(`db${s}@x.com`, { viewport: { width: 1280, height: 800 } });
  await tool(A);
  check('an empty list says how to begin', /No database yet/.test(await A.textContent('[data-empty]')));

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- a pasted address ----------
  await A.click('button[name=db-new]');
  await A.fill('input[name=db-host]', `postgres://${USER}:hunter2-in-the-address@127.0.0.1:${port(alone)}/${DBNAME}?sslmode=require`);
  check('a pasted address fills the form, and its password is not taken', await A.inputValue('input[name=db-host]') === '127.0.0.1' && await A.inputValue('input[name=db-port]') === String(port(alone)) && await A.inputValue('input[name=db-user]') === USER && await A.inputValue('input[name=db-database]') === DBNAME && /not taken/.test(await A.textContent('[data-dropped]')));
  await A.fill('input[name=db-port]', '443'); await A.click('button[name=db-save]');
  check('a port below 1024 is refused in the form', /from 1024 up/.test(await A.textContent('.sxform [role=alert]')));
  await A.fill('input[name=db-port]', String(port(alone))); await A.fill('input[name=db-name]', 'Shop'); await A.click('button[name=db-save]'); await A.waitForSelector('[data-conn="Shop"]');
  check('the list holds no password', !JSON.stringify(await book(A)).includes('hunter2'));

  // ---------- an SSH server for the tunnels further down: its key must be checked in the SSH client first ----------
  const srv = await sshd(), sshPort = port(srv);
  const made = await A.evaluate(async ([sshPort]) => {
    const c = await import('/src/lib/ssh/client.ts'), st = await import('/src/lib/ssh/store.ts');
    const k = await c.makeKey('test'), key = crypto.randomUUID(), id = crypto.randomUUID();
    await st.change((b) => { b.keys.push({ id: key, name: 'Test key', type: k.type, public: k.public, print: k.print, text: k.private, locked: false }); b.servers.push({ id, name: 'Gate', host: '127.0.0.1', port: sshPort, user: 'key', auth: 'key', keyId: key }); });
    return { public: k.public };
  }, [sshPort]);
  ssh.keys.add(made.public);
  await A.click('button[aria-label=Close]'); await A.click('button[name=tool-db]'); await A.waitForSelector('button[name=db-new]');
  await add(A, { name: 'Tunnel', port: port(inside), ssh: 'Gate' });
  check('the list says which server a database goes through', /through Gate/.test(await A.textContent('[data-conn="Tunnel"]')));
  await open(A, 'Tunnel');
  check('no tunnel through a server whose key was never checked', /check its key there/.test(await failed(A)) && ssh.forwards.length === 0);
  await leave(A); await A.click('button[aria-label=Close]');
  await A.click('button[name=tool-ssh]'); await A.waitForSelector('button[name=ssh-new]');
  await A.click('[data-server="Gate"] button[name=ssh-connect]'); await A.click('button[name=ssh-hostyes]'); await A.waitForSelector('.sxterm:not([hidden])[data-ssh=open]');
  await A.click('.sxwin button[aria-label="Close"]'); await A.click('button[name=ssh-leave]'); await A.waitForSelector('.sxwin', { state: 'detached' });
  await A.click('button[name=tool-db]'); await A.waitForSelector('button[name=db-new]');
  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- the certificate ----------
  await open(A, 'Shop'); await A.waitForSelector('[data-cert]');
  const asked = await A.textContent('.sxask');
  check('a certificate nobody vouches for is shown before anything is sent: name, signer, dates, fingerprint', /Is this your database/.test(asked) && /Signed by/.test(asked) && /Holds/.test(asked) && /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(await A.textContent('[data-print]')) && seen.starts === 0, asked);
  await A.click('button[name=db-certno]');
  check('Cancel there connects to nothing', /Not connected/.test(await failed(A)) && seen.starts === 0 && !Object.keys((await book(A)).certs).length);
  await A.click('button[name=db-again]'); await A.waitForSelector('[data-cert]'); await A.click('button[name=db-certyes]');

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- the password, with no Vault ----------
  await A.waitForSelector('input[name=db-password]');
  check('with no Vault the password is asked and not kept', /not kept/.test(await A.textContent('[data-novault]')) && !(await A.$('input[name=db-keep]')));
  await typePw(A, 'surely-wrong');
  await A.waitForSelector('.sxask [role=alert]');
  check('a wrong password is said, and asked again', /did not accept this password/.test(await A.textContent('.sxask [role=alert]')));
  await typePw(A, PW); await state(A, 'open');
  check('the certificate is kept for this database', Object.values((await book(A)).certs).length === 1 && /^[0-9a-f]{64}$/.test(Object.values((await book(A)).certs)[0]));
  check('the window says how it is protected', /PostgreSQL \d+/.test(await A.textContent('[data-info]')) && /TLS/.test(await A.textContent('[data-info]')) && /signed in with (SCRAM-SHA-256|md5|password)/.test(await A.textContent('[data-info]')), await A.textContent('[data-info]'));

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- tables and rows ----------
  await A.waitForSelector(`[data-schema="${SCHEMA}"]`);
  await A.click(`[data-schema="${SCHEMA}"] button[name=db-schema]`); await A.waitForSelector(`[data-schema="${SCHEMA}"] button[name=db-rel]`);
  const rels = await A.$$eval(`[data-schema="${SCHEMA}"] button[name=db-rel]`, (l) => l.map((x) => x.dataset.rel));
  check('the schema lists its tables and its view', rels.join('|') === 'items|nokey|we"ird; DROP TABLE x|cheap|items_id_seq', rels.join('|'));
  await rel(A, 'items'); await A.waitForSelector('.dbwin [data-grid] tbody tr');
  let rows = await cells(A);
  check('a table shows its first rows, NULL as NULL', (await heads(A)).join() === 'id,name,price,note' && rows.length === 200 && rows[0].join() === '1,Item 1,1.50,note 1' && rows[6][3] === 'NULL' && /Rows 1 to 200/.test(await A.textContent('[data-range]')));
  check('what a cell holds is shown as text and runs nothing', rows[2][1].startsWith('<img src=x onerror=') && await A.evaluate(() => window.__pwned === undefined && !document.querySelector('.dbwin img')));
  await shot(A, 'db-rows');
  await A.click('button[name=db-next]'); await A.waitForFunction(() => /Rows 201 to 400/.test(document.querySelector('[data-range]')?.textContent ?? ''));
  await A.click('button[name=db-next]'); await A.waitForFunction(() => /Rows 401 to 450/.test(document.querySelector('[data-range]')?.textContent ?? ''));
  check('pages: the last one ends the list', (await cells(A)).length === 50 && await A.isDisabled('button[name=db-next]'));
  await A.click('button[name=db-prev]'); await A.click('button[name=db-prev]'); await A.waitForFunction(() => /Rows 1 to 200/.test(document.querySelector('[data-range]')?.textContent ?? ''));
  check('the pager says which page of how many, counted by itself', await until(async () => /of 3/.test(await A.textContent('[data-pager=top] [data-pages]'))) && await A.inputValue('[data-pager=top] input[name=db-page]') === '1' && /^450 in all/.test(await A.textContent('[data-count]')) && await A.isVisible('[data-pager=end]'));
  await A.click('[data-pager=end] button[name=db-last]');
  check('last page, and its rows keep their numbers', await until(async () => /Rows 401 to 450/.test(await A.textContent('[data-range]'))) && await A.textContent('[data-table=items] tbody tr:first-child .dbn') === '401');
  await A.selectOption('[data-pager=top] select[name=db-size]', '50');
  check('50 rows on a page, the same rows in sight', await until(async () => /of 9/.test(await A.textContent('[data-pager=top] [data-pages]'))) && await A.inputValue('[data-pager=top] input[name=db-page]') === '9' && await A.evaluate(() => localStorage.getItem('capetown.db.rows')) === '50');
  await A.fill('[data-pager=top] input[name=db-page]', '3'); await A.press('[data-pager=top] input[name=db-page]', 'Enter');
  check('a page by its number', await until(async () => /Rows 101 to 150/.test(await A.textContent('[data-range]'))));
  await A.fill('[data-pager=top] input[name=db-page]', '99'); await A.press('[data-pager=top] input[name=db-page]', 'Enter');
  check('a number past the end is the last page', await until(async () => /Rows 401 to 450/.test(await A.textContent('[data-range]'))));
  await A.selectOption('[data-pager=top] select[name=db-size]', '200'); await A.click('[data-pager=top] button[name=db-first]'); await until(async () => /Rows 1 to 200/.test(await A.textContent('[data-range]')));
  await A.click('button[name=db-order][data-column=price]'); await A.click('button[name=db-order][data-column=price]');
  check('a press on a column sorts, a second one turns it', await until(async () => (await cells(A))[0]?.[2] === '675.00'));
  await A.fill('input[name=db-where]', `price < 10 AND name LIKE 'Item%'`); await A.click('button[name=db-refresh]');
  check('a condition narrows the rows', await until(async () => (await cells(A)).length === 5), String((await cells(A)).length));
  check('the number in all is that of the condition', await until(async () => /^5 in all/.test(await A.textContent('[data-count]'))));
  await A.fill('input[name=db-where]', 'no_such_column = 1'); await A.click('button[name=db-refresh]'); await A.waitForSelector('[data-fault]');
  check('a wrong condition shows the database\u2019s own words', /no_such_column/.test(await A.textContent('[data-fault]')) && await A.getAttribute('[data-fault]', 'data-fault') === '42703');
  await A.fill('input[name=db-where]', ''); await A.click('button[name=db-refresh]'); await A.click('button[name=db-order][data-column=price]'); await A.click('button[name=db-order][data-column=id]');
  await until(async () => (await cells(A))[0]?.[0] === '1' && (await cells(A)).length === 200);

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- editing in the grid: nothing is sent before Save ----------
  await editing({ A, pg, SCHEMA, check, until, cells, shot });
  // ---------- SQL of one's own in the open table ----------
  const T = '[data-table=items]', tsql = `${T} textarea[name=db-tsql]`;
  await rel(A, 'items'); await A.waitForSelector(`${T} [data-grid] tbody tr`);
  check('the open table has an SQL field with the statement of the rows shown', (await A.inputValue(tsql)) === `SELECT * FROM "${SCHEMA}"."items" ORDER BY "id" LIMIT 200 OFFSET 0`, await A.inputValue(tsql));
  await A.click(`${T} button[name=db-next]`);
  check('it follows the page', await until(async () => /OFFSET 200$/.test(await A.inputValue(tsql))));
  await A.fill(tsql, `SELECT count(*) AS many FROM ${SCHEMA}.items`); await A.click(`${T} button[name=db-trun]`); await A.waitForSelector(`${T} [data-tout] [data-tag]`);
  const many = String((await pg.query(`SELECT count(*)::int AS n FROM ${SCHEMA}.items`)).rows[0].n);
  check('any SQL runs there and shows its result in the same place', (await A.textContent(`${T} [data-tout] [data-grid]`)).includes(many) && !(await A.$(`${T} button[name=db-next]`)));
  await A.fill(tsql, 'SELEC 1'); await A.keyboard.press('Control+Enter');
  check('its faults are shown', await A.waitForSelector(`${T} [data-tout] [data-fault="42601"]`).then(() => true, () => false));
  await A.fill(tsql, `UPDATE ${SCHEMA}.items SET note = 'by hand' WHERE id = 202`);
  await A.waitForTimeout(300); check('nothing runs before Run', (await pg.query(`SELECT note FROM ${SCHEMA}.items WHERE id = 202`)).rows[0].note !== 'by hand');
  await A.click(`${T} button[name=db-trun]`);
  check('a statement that changes a row does so', await until(async () => /UPDATE 1/.test(await A.textContent(`${T} [data-tout] [data-tag]`))) && (await pg.query(`SELECT note FROM ${SCHEMA}.items WHERE id = 202`)).rows[0].note === 'by hand');
  await A.click(`${T} button[name=db-trows]`);
  check('back to the rows, read anew, with their own statement', await until(async () => /by hand/.test(await A.textContent(`${T} [data-grid]`))) && /OFFSET 200$/.test(await A.inputValue(tsql)) && !(await A.$(`${T} [data-tout]`)));
  await A.fill(tsql, 'SELECT pg_sleep(30)'); await A.click(`${T} button[name=db-trun]`); await A.click(`${T} button[name=db-tstop]`);
  check('Stop works there too', await A.waitForSelector(`${T} [data-tout] [data-fault="57014"]`, { timeout: 10_000 }).then(() => true, () => false));
  await A.click(`${T} button[name=db-trows]`); await A.waitForSelector(`${T} [data-range]`); await shot(A, 'db-sql');
  await rel(A, 'nokey'); await A.waitForSelector('[data-table=nokey] [data-grid] tbody tr'); await A.click('[data-table=nokey] [data-grid] tbody td:nth-child(2)'); await A.waitForSelector('textarea[name=db-cell]');
  check('a table with no key can be read, not changed, and says why', !(await A.$('button[name=db-cellsave]')) && !(await A.$('button[name=db-save]')) && /no primary key/.test(await A.textContent('[data-readonly]')));
  await A.click('.sxask button:has-text("Close")');
  await rel(A, 'we"ird; DROP TABLE x'); await A.waitForSelector('.dbwin [data-grid] tbody tr');
  check('a table with quotes and a statement in its name is only a name', (await heads(A)).join('|') === 'a b|c"d' && (await cells(A))[0].join() === '1,one' && (await pg.query(`SELECT count(*)::int AS n FROM ${SCHEMA}.items`)).rows[0].n === 449);
  await rel(A, 'items'); await A.click('button[name=db-tabstructure]'); await until(async () => /items_name/.test(await A.textContent('[data-table=items] .dbout').catch(() => '')));
  const st = await A.textContent('[data-table=items] .dbout');
  check('the structure: columns with types and the key, indexes, rules', /numeric\(10,2\)/.test(st) && /nextval/.test(st) && /items_name/.test(st) && /PRIMARY KEY \(id\)/.test(st), st.slice(0, 300));
  await columns({ A, pg, SCHEMA, check, until, heads, shot });
  await rel(A, 'cheap'); await A.click('button[name=db-tabstructure]'); await A.waitForSelector('[data-view]');
  check('a view shows its definition', /price < 10/.test(await A.textContent('[data-view]')));

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- statements ----------
  await run(A, 'BEGIN'); await rel(A, 'items'); await A.waitForSelector('[data-table=items] [data-grid] tbody tr'); await A.waitForTimeout(500);
  check('inside a transaction of the person\u2019s nothing is counted by itself: a count that fails would end it', !!(await A.$('[data-table=items] button[name=db-count]')) && await A.getAttribute('[data-transaction]', 'data-transaction') === 'T');
  await A.click('button[name=db-query]'); await run(A, 'ROLLBACK');
  await pg.query(`CREATE SEQUENCE ${SCHEMA}.ran`); // how often a statement ran
  await run(A, `SELECT nextval('${SCHEMA}.ran'), n FROM generate_series(1, 1500) AS n`);
  const R = '[data-result="0"]';
  check('the result of one\u2019s own SQL has pages', (await cells(A, R)).length === 200 && /of 8/.test(await A.textContent(`${R} [data-pages]`)) && !(await A.$(`${R} [data-caps]`)));
  await A.click(`${R} button[name=db-last]`); check('its last page', (await cells(A, R)).length === 100 && (await cells(A, R)).at(-1)[1] === '1500' && await A.textContent(`${R} tbody tr:last-child .dbn`) === '1500');
  await A.click(`${R} button[name=db-prev]`); await A.click(`${R} button[name=db-first]`);
  check('turning its pages runs nothing again', (await cells(A, R))[0][1] === '1' && Number((await pg.query(`SELECT last_value FROM ${SCHEMA}.ran`)).rows[0].last_value) === 1500);
  await pg.query(`DROP SEQUENCE ${SCHEMA}.ran`);
  await run(A, `SELECT id, name FROM ${SCHEMA}.items ORDER BY id LIMIT 3;\nUPDATE ${SCHEMA}.items SET note = 'seen' WHERE id = 5;\nSELECT generate_series(1, 50500) AS n;`);
  const tags = await A.$$eval('[data-result] [data-tag]', (l) => l.map((x) => x.textContent));
  check('several statements: every result, with the database\u2019s word', tags.join('|') === 'SELECT 3|UPDATE 1|SELECT 50500', tags.join('|'));
  check('more rows than are shown is said', /500 more rows came/.test(await A.textContent('[data-result="2"] [data-caps]')) && (await cells(A, '[data-result="2"]')).length === 200);
  await shot(A, 'db-statement');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('[data-result="0"] button[name=db-csv]')]);
  const csv = await (async () => { const st2 = await dl.createReadStream(); let t = ''; for await (const c of st2) t += c; return t; })();
  check('a result is saved as a CSV file', dl.suggestedFilename() === 'Shop.csv' && csv.startsWith('id,name\r\n1,Item 1\r\n3,"<img src=x onerror=""window.__pwned=1"">'), csv.slice(0, 120));
  await run(A, `SELECT 1;\nSELECT *\n  FROM ${SCHEMA}.nowhere`);
  check('an error names its place in the statement', /line 3, place 8/.test(await A.textContent('[data-fault]')) && await A.getAttribute('[data-fault]', 'data-fault') === '42P01', await A.textContent('[data-fault]'));
  await run(A, `DO $$ BEGIN RAISE NOTICE 'hello <b>there</b>'; END $$`);
  check('a notice of the database is shown as text', /NOTICE: hello <b>there<\/b>/.test(await A.textContent('[data-notices]')) && !(await A.$('[data-notices] b')));
  await run(A, 'BEGIN');
  check('an open transaction is marked', await A.getAttribute('[data-transaction]', 'data-transaction') === 'T');
  await run(A, 'SELEC'); check('a failed one too', await A.getAttribute('[data-transaction]', 'data-transaction') === 'E');
  await run(A, 'ROLLBACK'); check('and the mark goes with ROLLBACK', !(await A.$('[data-transaction]')));
  await A.fill('textarea[name=db-sql]', 'SELECT pg_sleep(40)'); await A.click('button[name=db-run]'); await A.waitForSelector('button[name=db-stop]');
  await new Promise((r) => setTimeout(r, 500));
  await A.click('button[name=db-stop]'); await A.waitForSelector('[data-fault]', { timeout: 15_000 });
  check('Stop ends a running statement', await A.getAttribute('[data-fault]', 'data-fault') === '57014');
  await run(A, 'SELECT 7 AS after'); check('and the connection goes on', (await cells(A, '[data-result="0"]'))[0].join() === '7');

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- kept statements ----------
  await A.fill('textarea[name=db-sql]', `DELETE FROM ${SCHEMA}.items WHERE id = 9`); await A.click('button[name=db-keepsql]'); await A.fill('input[name=db-keepname]', 'Drop nine'); await A.click('button[name=db-keepok]');
  await A.waitForSelector('select[name=db-kept]');
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  check('after a reload the database is in the list, and nothing connects by itself', !!(await A.$('[data-conn="Shop"]')) && !(await A.$('.dbwin')));
  const startsBefore = seen.starts;
  await open(A, 'Shop'); await typePw(A, PW); await state(A, 'open');
  check('the kept certificate needs no second question', !(await A.$('[data-cert]')) && seen.starts > startsBefore);
  await A.selectOption('select[name=db-kept]', { label: 'Drop nine' });
  await new Promise((r) => setTimeout(r, 600));
  check('a kept statement is put into the field and does not run', (await A.inputValue('textarea[name=db-sql]')).startsWith('DELETE FROM') && (await pg.query(`SELECT count(*)::int AS n FROM ${SCHEMA}.items WHERE id = 9`)).rows[0].n === 1 && !(await A.$('[data-took]')));
  await leave(A);

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- the Vault ----------
  await A.click('button[aria-label=Close]');
  await guard(A);
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, 'lamp otter cobalt ferry');
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  await open(A, 'Shop'); await A.waitForSelector('input[name=db-password]');
  check('with a Vault the password is offered to be kept there', await A.isChecked('input[name=db-keep]'));
  await typePw(A, PW); await unlock(A); await state(A, 'open');
  const kept = await until(async () => !!(await book(A)).conns[0].vault, 4000); if (!kept) console.log('NOTE', await A.textContent('[data-note]').catch(() => 'none'), JSON.stringify((await book(A)).conns[0]));
  const dump = JSON.stringify(await book(A));
  check('the list holds only the id of the Vault entry', kept && /^[0-9a-f-]{36}$/.test((await book(A)).conns[0].vault) && (await book(A)).conns.every((c) => Object.keys(c).every((k) => ['id', 'name', 'host', 'port', 'user', 'database', 'ssh', 'vault', 'v'].includes(k))) && !/secret|password/i.test(dump), dump);
  await leave(A);
  await open(A, 'Shop'); await unlock(A); await state(A, 'open');
  check('the next connection reads the password from the Vault and asks nothing else', !(await A.$('input[name=db-password]')));
  await leave(A);
  await lock(A);
  await open(A, 'Shop'); await A.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); await A.keyboard.press('Escape');
  if (await A.$('.vaskbox')) await A.click('.vaskbox button[aria-label=Close], .vaskbox button:has-text("Cancel")').catch(() => {});
  check('a Vault that is not opened connects to nothing', /Not connected/.test(await failed(A)));
  await leave(A);
  await reset();
  // An entry that was kept for another place is not sent here, whatever the list says.
  const vaultId = (await book(A)).conns[0].vault;
  await add(A, { name: 'Other', port: port(trusted), user: 'somebody_else' });
  await A.evaluate(async (id) => { const st = await import('/src/lib/db/store.ts'); await st.change((b) => { b.conns.find((c) => c.name === 'Other').vault = id; }); }, vaultId);
  await A.click('button[aria-label=Close]'); await A.click('button[name=tool-db]'); await A.waitForSelector('[data-conn="Other"]');
  const before = seen.starts;
  await open(A, 'Other'); await unlock(A); await A.waitForSelector('input[name=db-password]');
  check('a password kept for another database or user is not sent', /kept for another database or user/.test(await A.textContent('.sxask [role=alert]')));
  check('a certificate that the authorities vouch for needs no question', !(await A.$('[data-cert]')) && seen.starts === before + 1 && Object.keys((await book(A)).certs).length === 1);
  await A.click('.sxask button:has-text("Cancel")'); await failed(A); await leave(A);
  // Changing where a connection leads takes the password's entry off it.
  await A.click('[data-conn="Other"] button[name=db-edit]'); await A.fill('input[name=db-user]', USER); await A.click('button[name=db-save]'); await A.waitForSelector('[data-conn="Other"]');
  check('a changed user or address: the entry is no longer named', !(await book(A)).conns.find((c) => c.name === 'Other').vault);

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- a changed certificate ----------
  const alonePort = port(alone);
  alone.cert = cert.good; // the database got a certificate that the authorities vouch for
  await open(A, 'Shop'); await unlock(A); await state(A, 'open', 25_000);
  check('a kept certificate replaced by a vouched one: no question, one line says so, and the new one is kept', /certificate of this database changed and is vouched for by/.test(await A.textContent('[data-note]').catch(() => '')) && !(await A.$('button[name=db-certyes]')), await A.textContent('[data-note]').catch(() => 'no note'));
  await leave(A); await lock(A);
  alone.cert = cert.other; // for another name: nobody vouches for it here
  const b4 = seen.starts;
  await open(A, 'Shop');
  check('another certificate than the kept one stops the connection, and nothing is sent', /another certificate/.test(await failed(A)) && seen.starts === b4 && !(await A.$('button[name=db-certyes]')));
  await leave(A);
  alone.cert = cert.alone;
  await A.click('[data-conn="Shop"] button[name=db-edit]');
  check('the settings show the kept certificate', /SHA-256/.test(await A.textContent('[data-pinned]')));
  await A.click('button[name=db-forgetcert]'); await A.waitForSelector('button[name=db-new]');
  await open(A, 'Shop'); await A.waitForSelector('[data-cert]');
  check('after "Forget the certificate" it is shown again', true);
  await A.click('button[name=db-certno]'); await failed(A); await leave(A);

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- what is no database ----------
  await reset();
  await add(A, { name: 'NoTls', port: port(noTls) }); await open(A, 'NoTls');
  check('a database without encryption is refused, with the way out', /does not offer an encrypted connection/.test(await failed(A)) && /SSH tunnel/.test(await A.textContent('[data-failed]')));
  await leave(A);
  { // the audit's test: a certificate shown by somebody who has not its key
    const starts = seen.starts;
    await add(A, { name: 'Swap', port: port(swapped) }); await open(A, 'Swap');
    const said = await failed(A);
    check('a certificate shown without its key is refused before anybody is asked about it', /encrypted connection to .* failed/.test(said) && !(await A.$('[data-cert]')) && !(await A.$('input[name=db-password]')) && seen.swapped === 0 && seen.starts === starts && !Object.keys((await book(A)).certs ?? {}).some((k) => k.includes(String(port(swapped)))), said);
    await leave(A);
    // The same front putting the server's own certificate back: the handshake holds, so the refusal above is the signature's.
    await add(A, { name: 'Same', port: port(sameCert) }); await open(A, 'Same');
    check('the same handshake with the right certificate gets as far as the question', await A.waitForSelector('[data-cert]', { timeout: 15_000 }).then(() => true, () => false) && seen.swapped === 1, await A.textContent('.dbwin').catch(() => ''));
    await A.click('button[name=db-certno]'); await failed(A); await leave(A);
  }
  await add(A, { name: 'Early', port: port(early) }); await open(A, 'Early');
  check('a far end that says more than its one byte is cut off', /not as a PostgreSQL database does/.test(await failed(A)));
  await leave(A);
  await add(A, { name: 'Web', port: port(web) }); await open(A, 'Web');
  check('a web server at the port is told apart', /not as a PostgreSQL database does/.test(await failed(A)));
  await leave(A);
  // The line itself: only the request for encryption opens it.
  const token = await A.evaluate(async () => (await import('/src/lib/api.ts')).getToken());
  const line = (first) => new Promise((r) => {
    const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/pg`); ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ token, host: '127.0.0.1', port: alonePort }));
    ws.onmessage = (e) => { if (typeof e.data === 'string' && JSON.parse(e.data).t === 'open') ws.send(first); };
    ws.onclose = (e) => r(e.reason);
  });
  const clearBefore = seen.clear.length;
  check('a session started in the clear is not passed on', await line(Buffer.from([0, 0, 0, 8, 0, 3, 0, 0])) === 'protocol' && seen.clear.length === clearBefore);
  check('nor anything else', await line(Buffer.from('GET / HTTP/1.1\r\n\r\n')) === 'protocol' && await line(Buffer.concat([SSL, Buffer.from([0])])) === 'protocol' && seen.clear.length === clearBefore);
  check('nobody without an account', await new Promise((r) => { const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/pg`); ws.onopen = () => ws.send(JSON.stringify({ token: 'x'.repeat(40), host: '127.0.0.1', port: alonePort })); ws.onclose = (e) => r(e.reason === 'unauthorized'); }));
  await reset();

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- through an SSH tunnel ----------
  await open(A, 'Tunnel'); await typePw(A, PW); await unlock(A); await state(A, 'open', 25_000);
  check('through the tunnel: the SSH server connects onwards, and the database answers', ssh.forwards.at(-1) === `127.0.0.1:${port(inside)}` && /SSH tunnel, no TLS inside/.test(await A.textContent('[data-info]')), await A.textContent('[data-info]'));
  await A.click(`[data-schema="${SCHEMA}"] button[name=db-schema]`); await rel(A, 'items'); await A.waitForSelector('.dbwin [data-grid] tbody tr');
  check('rows come through the tunnel', (await cells(A))[0].slice(0, 4).join() === '1,Item 1,1.50,note 1');
  await A.click('button[name=db-query]'); await A.fill('textarea[name=db-sql]', 'SELECT pg_sleep(40)'); await A.click('button[name=db-run]'); await A.waitForSelector('button[name=db-stop]');
  await new Promise((r) => setTimeout(r, 500));
  const fw = ssh.forwards.length;
  await A.click('button[name=db-stop]'); await A.waitForSelector('[data-fault]', { timeout: 15_000 });
  check('Stop works through the tunnel, over a second forward', await A.getAttribute('[data-fault]', 'data-fault') === '57014' && ssh.forwards.length === fw + 1);
  check('the password of a tunnelled database has its own place in the Vault', (await book(A)).conns.find((c) => c.name === 'Tunnel').vault !== vaultId);
  await leave(A);
  // TLS inside the tunnel: the first certificate is kept with no question, the SSH server having been checked.
  await add(A, { name: 'TunnelTls', port: alonePort, ssh: 'Gate' }); await open(A, 'TunnelTls'); await typePw(A, PW); await unlock(A); await state(A, 'open', 25_000);
  check('TLS inside the tunnel when the database offers it', /SSH tunnel, TLS\S* \S+ inside/.test(await A.textContent('[data-info]')) && !(await A.$('[data-cert]')) && Object.keys((await book(A)).certs).some((k) => k.includes('@')), await A.textContent('[data-info]'));
  await leave(A);
  // A database that wants the password as it is, with no TLS: asked first.
  await add(A, { name: 'Clear', port: port(clear), ssh: 'Gate' }); await open(A, 'Clear'); await A.waitForSelector('button[name=db-plainyes]');
  check('a password in the clear inside a tunnel is asked about first', /Send the password without TLS/.test(await A.textContent('.sxask')) && !seen.clear.some((x) => x.includes(PW)));
  await A.click('.sxask button:has-text("Cancel")');
  check('and not sent on Cancel', /password was not sent/.test(await failed(A)) && !seen.clear.some((x) => x.startsWith('p')));
  await leave(A);
  await A.evaluate(async (place) => { const db = await import('/src/lib/db/store.ts'); await db.change((b) => { (b.plain ??= {})[place] = true; }); }, `127.0.0.1:${port(clear)}@${(await book(A)).conns.find((c) => c.name === 'Clear').ssh}`);
  await A.click('button[aria-label=Close]'); await A.click('button[name=tool-db]'); await A.waitForSelector('[data-conn="Clear"]');
  await A.click('[data-conn="Clear"] button[name=db-edit]'); await A.click('button[name=db-forgetplain]'); await A.waitForSelector('button[name=db-new]');
  check('the yes to a password without TLS can be taken back in the settings', !Object.keys((await book(A)).plain ?? {}).length);
  await add(A, { name: 'Nowhere', port: 1, ssh: 'Gate' }); await open(A, 'Nowhere');
  check('a tunnel that leads nowhere says so', /could not connect onwards to 127.0.0.1:1/.test(await failed(A)));
  await leave(A);

  await reset(); // (eight new lines a minute per account: the sections of this test are faster than that)
  // ---------- one question of the Vault for one press ----------
  // The SSH server's key in the Vault too, as most people have it: one press, one question for both secrets.
  const moved = A.evaluate(async () => {
    const ap = await import('/src/lib/vault/apps.ts'), st = await import('/src/lib/ssh/store.ts'), k = (await st.loadBook()).keys[0];
    const [id] = await ap.vaultKeep([{ kind: 'ssh', name: k.name, public: k.public, print: k.print, secret: k.text }], 'To keep the key');
    await st.change((b) => { b.keys[0].vault = id; b.keys[0].text = ''; delete b.keys[0].sealed; }); return !!id;
  });
  await A.waitForSelector('.vaskbox'); await unlock(A); check('(the key of the SSH server went into the Vault)', await moved); await lock(A);
  await A.evaluate(() => { window.__asked = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('.vaskbox') || n.querySelector('.vaskbox'))) window.__asked++; }).observe(document.body, { childList: true, subtree: true }); });
  await open(A, 'Tunnel'); await A.waitForSelector('.vaskbox');
  check('the question names both', /Tunnel and to its SSH server/.test(await A.textContent('.vaskbox')), await A.textContent('.vaskbox'));
  await unlock(A); await state(A, 'open', 25_000);
  check('the SSH key and the password of the database: the Vault is asked once', await A.evaluate(() => window.__asked) === 1, String(await A.evaluate(() => window.__asked)));
  check('and it is shut again', await A.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));
  await A.click('button[name=db-close]'); await A.waitForSelector('.dbwin', { state: 'detached' });
  check('the X closes DB and its connection', !(await A.$('button[name=db-new]')) && await until(async () => (await pg.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND application_name ILIKE '%gatecape%'`)).rows[0].n === 0));
  await A.click('button[name=tool-db]'); await A.waitForSelector('button[name=db-new]');
  await reset();
  // ---------- remove, and a phone ----------
  await A.click('[data-conn="Nowhere"] button[name=db-edit]'); await A.click('button[name=db-remove]'); await A.click('button[name=db-removeyes]'); await A.waitForSelector('button[name=db-new]');
  check('a database is removed from the list', !(await A.$('[data-conn="Nowhere"]')) && !(await book(A)).conns.some((c) => c.name === 'Nowhere'));
  await A.setViewportSize({ width: 390, height: 780 });
  await open(A, 'Tunnel'); await unlock(A); await state(A, 'open', 25_000);
  check('on a phone the tables are behind a button', !(await A.isVisible('.dbside')) && await A.isVisible('button[name=db-tree]'));
  await A.click('button[name=db-tree]'); await A.click(`[data-schema="${SCHEMA}"] button[name=db-schema]`); await rel(A, 'items'); await A.waitForSelector('.dbwin [data-grid] tbody tr');
  check('and a table opens over the whole screen', !(await A.isVisible('.dbside')) && (await cells(A)).length === 200 && await A.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot(A, 'db-phone');
  await leave(A);
} catch (e) { check(`the test ran to its end (${e.message.split("\n")[0]} ${(e.stack.match(/db\.mjs:\d+/g) ?? []).join(" ")})`, false); if (SHOTS) for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/db-failed.png` }).catch(() => {}); }
finally {
  await pg.query(`DROP SCHEMA ${SCHEMA} CASCADE`).catch(() => {}); await pg.end().catch(() => {});
}
check('no errors on the pages', errors.length === 0, errors.join(' | '));
await b.close();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
