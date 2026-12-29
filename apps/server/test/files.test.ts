// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Uploaded files with their rows in the database and their bytes in stores: upload, limits, files from before the
// table, deleting, the clean-up, and copying from another store. Run by e2e/files.mjs (needs the test database).
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, rename, stat, utimes, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

const dir = mkdtempSync(join(tmpdir(), 'ct-files-'));
process.env.ATTACHMENTS_DIR = dir;
process.env.FILE_STORE = 'here';
// One of several servers; which the others are is set further down.
process.env.NODE_URL = 'http://127.0.0.1:1';
const { default: Fastify } = await import('fastify');
const { migrate, pool } = await import('../src/db.js');
const files = await import('../src/files.js');
const { tablePut, tableDrop } = await import('../src/shared.js');

setInterval(() => {}, 1000);
let failed = false;
const check = (what: string, ok: boolean) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const exists = async (p: string) => !!(await stat(join(dir, p)).catch(() => null));
const row = async (id: string) => (await pool.query('SELECT * FROM attachments WHERE id=$1', [id])).rows[0];
const body = (n: number) => Readable.from([Buffer.alloc(n, 7)]);
await migrate();
const person = async (n: string) => (await pool.query(`INSERT INTO users (google_sub, email, name) VALUES ($1,$2,'F') RETURNING id`, [`files-${n}-${Date.now()}${Math.random()}`, `files-${n}-${Date.now()}@invalid`])).rows[0].id as string;
const owner = await person('a'), other = await person('b');

// ---- upload ----
const a = randomUUID();
await files.writeMeta(a, { owner, keep: true, size: 100 });
check('a new file is known at once, with nothing uploaded yet', (await files.readMeta(a))?.owner === owner && (await row(a)).stores.length === 0 && (await exists(`${a}.meta`)));
check('nothing to download before the upload', (await files.openBlob(a)) === null);
check('an upload of another size than the link said is refused', (await files.takeUpload(a, body(99), 100)) === 'failed' && !(await exists(a)) && !(await exists(`${a}.part`)));
check('the upload is taken', (await files.takeUpload(a, body(100), 100)) === 'ok' && (await row(a)).stores.join() === 'here');
check('a second upload for the same file is refused', (await files.takeUpload(a, body(100), 100)) === 'exists');
const got = await files.openBlob(a);
got?.stream.destroy();
check('and can be downloaded', got?.size === 100);

// ---- kept bytes ----
const b = randomUUID();
await files.writeMeta(b, { owner: other, keep: true, size: 40 });
const c = randomUUID();
await files.writeMeta(c, { owner, exp: Date.now() + 60_000 });
const kept = await files.keptBytes(owner), before = kept.all;
check('kept bytes: mine and everyone\'s, without files that are not kept', kept.mine === 100 && kept.all >= 140);

// ---- a file from before the table ----
const old = randomUUID();
await writeFile(join(dir, `${old}.meta`), JSON.stringify({ owner, keep: true, size: 5 }));
await writeFile(join(dir, old), 'hello');
const then = new Date(Date.now() - 3 * 86_400_000);
await utimes(join(dir, `${old}.meta`), then, then);
check('a file with no row is found by its small file', (await files.readMeta(old))?.keep === true);
const o = await row(old);
check('with its age and its store', Math.abs(o.created_at.getTime() - then.getTime()) < 2000 && o.stores.join() === 'here' && Number(o.size) === 5);
const old2 = randomUUID();
await writeFile(join(dir, `${old2}.meta`), JSON.stringify({ owner: other }));
check('all such files are taken in at a start', (await files.adoptAll()) === 1 && !!(await row(old2)) && (await files.adoptAll()) === 0);
await writeFile(join(dir, `${randomUUID()}.meta`), '{"owner":"../../etc"}');
check('a small file that names no account is left alone', (await files.adoptAll()) === 0);
const lost = randomUUID();
await writeFile(join(dir, `${lost}.meta`), JSON.stringify({ owner: randomUUID() }));
await writeFile(join(dir, lost), 'x');
check('the file of an account that is gone enters as deleted', (await files.adoptAll()) === 0 && (await files.readMeta(lost)) === null && !!(await row(lost)).deleted_at);
check('and the sweep removes it', (await files.sweep()) === 0 && !(await exists(lost)) && !(await exists(`${lost}.meta`)));

// ---- deleting ----
await files.removeAttachment(a);
const gone = await row(a);
check('a deleted file is gone here at once and marked for the other stores', (await files.readMeta(a)) === null && !(await exists(a)) && !(await exists(`${a}.meta`)) && gone.deleted_at && gone.stores.length === 0);
check('and frees its kept bytes', (await files.keptBytes(owner)).mine === 5 && (await files.keptBytes(owner)).all === before - 100 + 5);
await writeFile(join(dir, `${a}.meta`), JSON.stringify({ owner, keep: true, size: 100 }));
check('its small file coming back (from a copy of the folder) does not bring it back', (await files.adoptAll()) === 0 && (await files.readMeta(a)) === null);
check('and the sweep takes that small file away', (await files.sweep()) === 0 && !(await exists(`${a}.meta`)));
check('nobody can upload under its id again', (await files.takeUpload(a, body(100), 100)) === 'failed' && !(await exists(a)));
await files.removeFilesOf(owner);
check('an account\'s files go with it, other people\'s stay', (await files.readMeta(old)) === null && (await files.readMeta(c)) === null && (await files.readMeta(b))?.owner === other);

// ---- a file of a chat on somebody's Disk ----
const chatFile = randomUUID(), onDisk = randomUUID();
await files.writeMeta(chatFile, { owner: other }); await files.takeUpload(chatFile, body(50), 50);
check('a second name for the bytes of a file', (await files.claimDisk(b, [{ id: chatFile, size: 50 }])) === false && (await files.claimDisk(other, [{ id: onDisk, size: 50 }])) && (await files.sameBytes(chatFile, onDisk, 50)) && (await stat(join(dir, onDisk))).ino === (await stat(join(dir, chatFile))).ino && (await row(onDisk)).stores.join() === 'here');
await files.removeAttachment(chatFile);
const stays = await files.openBlob(onDisk); stays?.stream.destroy();
check('it stays when the first one is deleted', stays?.size === 50 && !(await exists(chatFile)));
const none = randomUUID(); await files.claimDisk(other, [{ id: none, size: 50 }]);
check('there is none for a file that is gone, or of another size', !(await files.sameBytes(chatFile, none, 50)) && !(await files.sameBytes(onDisk, none, 49)) && !(await exists(none)) && (await row(none)).stores.length === 0);
await files.removeAttachment(onDisk); await files.removeAttachment(none);

// ---- marks of files deleted from chats ----
const { fewerMarks } = await import('../src/disk.js');
const mark = (n: number, item: string | null, who = other) => pool.query(`INSERT INTO disk_tags (user_id, tag, item, at) VALUES ($1,$2,$3, now() - $4 * interval '1 minute')`, [who, `m${n}`, item, n]);
for (const n of [1, 2, 3, 4]) await mark(n, null);
await mark(9, randomUUID()); await mark(5, null, owner);
await fewerMarks(pool, other, 2);
const left = async (who: string) => (await pool.query('SELECT tag FROM disk_tags WHERE user_id=$1 ORDER BY tag', [who])).rows.map((r) => r.tag).join();
check('of marks without a row only the newest stay; those with a row and other accounts\' are left alone', (await left(other)) === 'm1,m2,m9' && (await left(owner)) === 'm5');

// ---- the clean-up ----
const e1 = randomUUID(), e2 = randomUUID(), e3 = randomUUID();
for (const id of [e1, e2, e3]) { await files.writeMeta(id, { owner: other, ...(id === e3 ? { keep: true, size: 3 } : {}) }); await files.takeUpload(id, body(3), 3); }
await pool.query(`UPDATE attachments SET created_at = now() - interval '31 days' WHERE id = ANY($1::uuid[])`, [[e1, e3]]);
await pool.query(`UPDATE attachments SET exp = now() - interval '1 minute' WHERE id=$1`, [e2]);
await files.expire();
check('after 30 days, or at its own time, a file is marked; a kept one stays', !!(await row(e1)).deleted_at && !!(await row(e2)).deleted_at && !(await row(e3)).deleted_at);
check('its bytes are still there until this store sweeps', await exists(e1));
check('the sweep removes them', (await files.sweep()) === 0 && !(await exists(e1)) && !(await exists(e2)) && (await exists(e3)) && (await row(e1)).stores.length === 0);
await pool.query(`UPDATE attachments SET deleted_at = now() - interval '2 days' WHERE id=$1`, [e1]);
await pool.query(`UPDATE attachments SET deleted_at = now() - interval '36 days', stores = '{elsewhere}' WHERE id=$1`, [e2]);
let overdue = await files.expire();
check('the row of a deleted file stays for 35 days, and longer while a store has its bytes', !!(await row(e1)) && !!(await row(e2)) && overdue >= 1);
await pool.query(`UPDATE attachments SET deleted_at = now() - interval '36 days' WHERE id=$1`, [e1]);
overdue = await files.expire();
check('then it goes', !(await row(e1)) && !!(await row(e2)));
await pool.query('DELETE FROM attachments WHERE id=$1', [e2]);

// ---- another store ----
const app = Fastify();
files.fileRoutes(app);
await app.listen({ port: 0, host: '127.0.0.1' });
const mine = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
const f = randomUUID();
await files.writeMeta(f, { owner: other });
await files.takeUpload(f, body(2000), 2000);
const key = (await pool.query(`SELECT value FROM node_secrets WHERE name='node-link'`)).rows[0]?.value as Buffer | undefined;
const link = (id: string, exp: number, k: Buffer) => `${mine}/node/blob/${id}?exp=${exp}&sig=${createHmac('sha256', k).update(`node blob:${id}:${exp}`).digest('base64url')}`;
const soon = Math.floor(Date.now() / 1000) + 30;
check('the address between stores gives nothing without a signature', (await fetch(`${mine}/node/blob/${f}`)).status === 404 && (await fetch(`${mine}/node/blob/${f}?exp=${soon}&sig=${'A'.repeat(43)}`)).status === 404);
const k2 = key ?? (await (async () => { await fetch(`${mine}/node/blob/${f}?exp=${soon}&sig=x`); return (await pool.query(`SELECT value FROM node_secrets WHERE name='node-link'`)).rows[0].value as Buffer; })());
const good = await fetch(link(f, soon, k2));
check('with the nodes\' key it gives the bytes', good.status === 200 && (await good.arrayBuffer()).byteLength === 2000);
check('not with a link that has run out, one that runs too long, or for another file',
  (await fetch(link(f, Math.floor(Date.now() / 1000) - 5, k2))).status === 404 && (await fetch(link(f, soon + 3600, k2))).status === 404
  && (await fetch(link(f, soon, k2).replace(f, b))).status === 404);

// The other store: a server that hands out one file's bytes, as fileRoutes does there.
await mkdir(join(dir, 'far'), { recursive: true });
await rename(join(dir, f), join(dir, 'far', f));
let asked = 0, answer: 'file' | 'short' | 'none' = 'file';
const far = createServer(async (req, res) => {
  asked++;
  if (answer === 'none' || !/\/node\/blob\/[0-9a-f-]{36}\?exp=\d+&sig=[\w-]{43}$/.test(req.url ?? '')) { res.writeHead(404); return res.end(); }
  const bytes = await readFile(join(dir, 'far', f));
  res.writeHead(200, { 'content-length': bytes.length });
  res.end(answer === 'short' ? bytes.subarray(0, 100) : bytes);
});
await new Promise<void>((r) => far.listen(0, '127.0.0.1', r));
await pool.query(`UPDATE attachments SET stores = '{there}' WHERE id=$1`, [f]);
const farUrl = `http://127.0.0.1:${(far.address() as AddressInfo).port}`;
check('with no other store named in the configuration a file that is elsewhere cannot be given', (await files.openBlob(f)) === null && (await files.sync()) === 0 && asked === 0);
// The shared store names another address for "there": it is not asked, the configuration decides.
let wrongAsked = 0;
const wrong = createServer((_q, res) => { wrongAsked++; res.writeHead(200, { 'content-length': 2000 }); res.end(Buffer.alloc(2000, 1)); });
await new Promise<void>((r) => wrong.listen(0, '127.0.0.1', r));
await tablePut('file-stores', 'far-node', { node: 'far-node', store: 'there', at: Date.now(), url: `http://127.0.0.1:${(wrong.address() as AddressInfo).port}` }, 60_000);
process.env.NODE_PEERS = `there=${farUrl}, here=http://127.0.0.1:9`;
answer = 'short';
check('a copy that arrives cut short is thrown away', (await files.sync()) === 0 && !(await exists(f)));
answer = 'file';
asked = 0;
const fetched = await files.openBlob(f);
fetched?.stream.destroy();
check('a download fetches the file from the store that has it, at the configured address only', fetched?.size === 2000 && asked === 1 && wrongAsked === 0 && (await row(f)).stores.sort().join() === 'here,there' && (await exists(`${f}.meta`)));
const g = randomUUID(), h = randomUUID(), odd = randomUUID();
for (const id of [g, h, odd]) await files.writeMeta(id, { owner: other });
await pool.query(`UPDATE attachments SET stores = '{there}' WHERE id = ANY($1::uuid[])`, [[g, odd]]);
await pool.query(`UPDATE attachments SET stores = '{away}' WHERE id=$1`, [h]);
// The row says another size than the far store sends, or the far store sends more than any upload may be.
await pool.query('UPDATE attachments SET size = 1999 WHERE id=$1', [odd]);
const { config } = await import('../src/config.js');
const max = config.maxAttachmentBytes;
check('the round copies what a store in reach has, and does not wait for a store that is away', (await files.sync()) >= 1 && (await exists(g)) && !(await exists(h)));
check('bytes of another size than the row says are not taken', !(await exists(odd)));
(config as { maxAttachmentBytes: number }).maxAttachmentBytes = 1000;
const big2 = randomUUID();
await files.writeMeta(big2, { owner: other });
await pool.query(`UPDATE attachments SET stores = '{there}' WHERE id=$1`, [big2]);
check('nor more than an upload may be', (await files.openBlob(big2)) === null && !(await exists(big2)));
(config as { maxAttachmentBytes: number }).maxAttachmentBytes = max;
// A server with little free disk keeps no copies and passes the file on instead.
process.env.FILE_FREE_BYTES = String(2 ** 60);
const slim = randomUUID();
await files.writeMeta(slim, { owner: other });
await pool.query(`UPDATE attachments SET stores = '{there}' WHERE id=$1`, [slim]);
const passed = await files.openBlob(slim);
let through = 0;
if (passed) for await (const b of passed.stream) through += (b as Buffer).length;
check('a server short of room passes a file on and keeps no copy', passed?.size === 2000 && through === 2000 && !(await exists(slim)) && (await row(slim)).stores.join() === 'there' && (await files.sync()) === 0);
delete process.env.FILE_FREE_BYTES;
// A node on a server with other work takes no uploads (deploy/nodes.sh sends them to the first server).
const away = randomUUID();
await files.writeMeta(away, { owner: other });
(config as { away: boolean }).away = true;
check('a node elsewhere takes no upload', (await files.takeUpload(away, body(10), 10)) === 'failed' && !(await exists(away)));
(config as { away: boolean }).away = false;
// The far store stops saying that it is up: nothing is asked of it.
await tablePut('file-stores', 'far-node', { node: 'far-node', store: 'there', at: Date.now() - 120_000 }, 60_000);
asked = 0;
check('a store that fell silent is not asked', (await files.openBlob(big2)) === null && asked === 0);
await files.removeAttachment(g);
check('a file deleted here stays marked for the other store to sweep', (await row(g)).stores.join() === 'there' && !(await exists(g)));
wrong.close();

await tableDrop('file-stores', 'far-node');
await pool.query('DELETE FROM attachments WHERE owner = ANY($1::uuid[])', [[owner, other]]);
await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[owner, other]]);
far.close(); await app.close();
process.exit(failed ? 1 : 0);
