// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { connect } from 'node:net';
import { describe, expect, it } from 'vitest';
import { hex, md5 } from '../src/lib/db/md5';
import { columns, pageSql, relations } from '../src/lib/db/catalog';
import { columnSql, formFault, formOf, joinType, literal, splitType } from '../src/lib/db/column';
import { atomic, dirty, drafted, noDraft, put, saveDraft, typedValue, wholeCell, type Draft } from '../src/lib/db/edit';
import { DbError, PgError, Session, cancelRequest, ident, md5Answer, scram, type Pipe } from '../src/lib/db/wire';

const enc = new TextEncoder();

describe('signing in to a database', () => {
  it('md5, by the examples of RFC 1321', () => {
    expect(hex(md5(enc.encode('')))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(hex(md5(enc.encode('abc')))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(hex(md5(enc.encode('12345678901234567890123456789012345678901234567890123456789012345678901234567890')))).toBe('57edf4a22be3c955ac49da2e2107b67a');
    expect(hex(md5(enc.encode('a'.repeat(56))))).toBe('3b0c8ac703f828b04c6c197006d17218');
  });
  it('the old md5 answer of PostgreSQL', () => {
    // md5(md5('secret' + 'ann') + salt), as PostgreSQL's own client computes it.
    const inner = hex(md5(enc.encode('secretann')));
    expect(md5Answer('ann', 'secret', new Uint8Array([1, 2, 3, 4]))).toBe(`md5${hex(md5(new Uint8Array([...enc.encode(inner), 1, 2, 3, 4])))}`);
  });
  it('SCRAM-SHA-256, by the example of RFC 7677', async () => {
    const s = scram('pencil', 'rOprNGfwEbeRWgbNEkqO', 'user');
    expect(s.first).toBe('n,,n=user,r=rOprNGfwEbeRWgbNEkqO');
    const a = await s.answer('r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096');
    expect(a.final).toBe('c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,p=dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=');
    expect(a.server).toBe('6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=');
  });
  it('SCRAM: a server that does not take up the nonce, or names no salt, gets nothing more', async () => {
    await expect(scram('x', 'abc').answer('r=zzz,s=AAAA,i=4096')).rejects.toBeInstanceOf(DbError);
    await expect(scram('x', 'abc').answer('r=abc,s=AAAA,i=4096')).rejects.toBeInstanceOf(DbError);
    await expect(scram('x', 'abc').answer('r=abcdef,i=4096')).rejects.toBeInstanceOf(DbError);
    await expect(scram('x', 'abc').answer('r=abcdef,s=AAAA,i=0')).rejects.toBeInstanceOf(DbError);
  });
  it('names inside statements', () => {
    expect(ident('a"b')).toBe('"a""b"');
    expect(cancelRequest({ pid: 1, key: 2 })).toEqual(new Uint8Array([0, 0, 0, 16, 4, 210, 22, 46, 0, 0, 0, 1, 0, 0, 0, 2]));
  });
});

// ---------- a played database: what the sign-in does when the other end is not honest ----------
const int32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n); return b; };
const cat = (...p: Uint8Array[]) => { const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { out.set(x, at); at += x.length; } return out; };
const m = (type: string, ...body: Uint8Array[]) => { const b = cat(...body); return cat(enc.encode(type), int32(b.length + 4), b); };
/** A pipe whose far end answers each thing written with the next of `answers`. */
function played(answers: Uint8Array[], tls = true): Pipe & { sent: Uint8Array[] } {
  const queue: Uint8Array[] = []; let wake: (() => void) | null = null, closed = false, i = 0;
  const p = {
    tls, sent: [] as Uint8Array[],
    write(b: Uint8Array) { p.sent.push(b); if (i < answers.length) { queue.push(answers[i++]); wake?.(); } },
    async read() { while (!queue.length) { if (closed) return null; await new Promise<void>((ok) => { wake = ok; }); } return queue.shift()!; },
    close() { closed = true; wake?.(); },
  };
  return p;
}
const who = (password: string | null = 'pw', plain = true) => ({ user: 'ann', database: 'shop', password: async () => password, plain: async () => plain });
const OK = m('R', int32(0)), READY = m('Z', enc.encode('I'));

describe('a database that is not honest', () => {
  it('"welcome" in the middle of SCRAM, with no proof: the connection ends', async () => {
    const p = played([m('R', int32(10), enc.encode('SCRAM-SHA-256\0\0')), cat(OK, READY)]);
    await expect(new Session(p).start(who())).rejects.toThrow(/not right|without showing/);
  });
  it('SCRAM with a wrong last signature: the connection ends', async () => {
    let nonce = '', n = 0;
    const sent: Uint8Array[] = [];
    // The answers depend on the nonce, so they are made as the client speaks.
    const s = new Session({ tls: true, write(b) { sent.push(b); n++; const t = new TextDecoder().decode(b);
      if (n === 1) feed(m('R', int32(10), enc.encode('SCRAM-SHA-256\0\0')));
      else if (n === 2) { nonce = /r=([A-Za-z0-9+/=]+)/.exec(t)![1]; feed(m('R', int32(11), enc.encode(`r=${nonce}srv,s=AAAAAAAA,i=4096`))); }
      else if (n === 3) feed(cat(m('R', int32(12), enc.encode('v=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=')), OK, READY));
    }, read, close() { done = true; wake?.(); } });
    await expect(s.start(who())).rejects.toThrow(/could not show/);
    expect(s.ended).toBe(true);
  });
  it('a password in the clear with no TLS: asked first, and not sent on a no', async () => {
    const p = played([m('R', int32(3))], false);
    await expect(new Session(p).start(who('pw', false))).rejects.toThrow(/not sent/);
    expect(p.sent.some((b) => new TextDecoder().decode(b).includes('pw\0'))).toBe(false);
    const q = played([m('R', int32(3)), cat(OK, READY)], false), s = new Session(q);
    await s.start(who('pw', true));
    expect(s.how).toBe('password');
  });
  it('Kerberos and the like: refused in words', async () => {
    await expect(new Session(played([m('R', int32(7))])).start(who())).rejects.toThrow(/does not work here/);
  });
  it('a refused password is told apart', async () => {
    const p = played([m('R', int32(5), new Uint8Array(4)), m('E', enc.encode('SFATAL\0C28P01\0Mpassword authentication failed for user "ann"\0\0'))]);
    await expect(new Session(p).start(who())).rejects.toMatchObject({ kind: 'password' });
  });
});
const waiting: Uint8Array[] = []; let wake: (() => void) | null = null, done = false;
const feed = (b: Uint8Array) => { waiting.push(b); wake?.(); };
const read = async (): Promise<Uint8Array | null> => { while (!waiting.length) { if (done) return null; await new Promise<void>((ok) => { wake = ok; }); } return waiting.shift()!; };

// ---------- a real database, where the tests have one (DATABASE_URL) ----------
const url = process.env.DATABASE_URL && URL.canParse(process.env.DATABASE_URL) ? new URL(process.env.DATABASE_URL) : null;
/** A plain connection: only for this test, on the machine itself. The app never has one. */
function tcp(host: string, port: number): Promise<Pipe> {
  return new Promise((ok, no) => {
    const queue: (Uint8Array | null)[] = []; let w: (() => void) | null = null;
    const s = connect({ host, port });
    s.on('data', (b) => { queue.push(new Uint8Array(b)); w?.(); });
    s.on('close', () => { queue.push(null); w?.(); });
    s.on('error', no);
    s.on('connect', () => ok({ tls: true, write: (b) => { s.write(b); }, async read() { while (!queue.length) await new Promise<void>((r) => { w = r; }); return queue.shift()!; }, close: () => s.destroy() }));
  });
}
const live = async (password?: string): Promise<Session> => {
  const s = new Session(await tcp(url!.hostname, Number(url!.port || 5432)));
  await s.start({ user: decodeURIComponent(url!.username), database: url!.pathname.slice(1), password: async () => password ?? decodeURIComponent(url!.password), plain: async () => false });
  return s;
};

describe.skipIf(!url)('against a real PostgreSQL', () => {
  it('signs in, and a wrong password is refused', async () => {
    const s = await live();
    expect(s.params.server_version).toBeTruthy();
    expect(['SCRAM-SHA-256', 'md5', 'no password asked']).toContain(s.how);
    s.close();
    if (s.how !== 'no password asked') await expect(live('surely not this one')).rejects.toMatchObject({ kind: 'password' });
  });
  it('several statements, NULL, long cells, caps, errors with a position', async () => {
    const s = await live();
    const a = await s.run(`SELECT 1 AS one, NULL AS nothing, 'žluťoučký' AS word; SELECT generate_series(1, 50) AS n; SELECT repeat('x', 5000) AS long`, { rows: 20, cell: 100, bytes: 1e9 });
    expect(a.error).toBeUndefined();
    expect(a.results.map((r) => r.tag)).toEqual(['SELECT 1', 'SELECT 50', 'SELECT 1']);
    expect(a.results[0].rows).toEqual([['1', null, 'žluťoučký']]);
    expect(a.results[0].columns.map((c) => c.name)).toEqual(['one', 'nothing', 'word']);
    expect(a.results[1].rows.length).toBe(20); expect(a.results[1].dropped).toBe(30);
    expect(a.results[2].rows[0][0]!.length).toBe(100); expect(a.results[2].cut).toBe(1);
    const bad = await s.run('SELECT 1; SELEC 2');
    expect(bad.error).toBeInstanceOf(PgError); expect(bad.error!.code).toBe('42601'); expect(bad.error!.position).toBe(11);
    // What was done before the error is still told.
    const half = await s.run('SELECT 1; SELECT 1/0; SELECT 3');
    expect(half.results.map((r) => r.tag)).toEqual(['SELECT 1']); expect(half.error!.code).toBe('22012');
    // The session goes on after an error.
    expect((await s.run('SELECT 2')).results[0].rows).toEqual([['2']]);
    s.close();
  });
  it('values apart from the statement cannot become part of it', async () => {
    const s = await live();
    const evil = `'; DROP TABLE users; --`;
    const r = await s.rows('SELECT $1::text AS v, $2::text IS NULL AS n', [evil, null]);
    expect(r.rows).toEqual([[evil, 't']]);
    await expect(s.rows('SELECT * FROM surely_no_such_table_here')).rejects.toBeInstanceOf(PgError);
    expect((await s.rows('SELECT 3')).rows).toEqual([['3']]);
    s.close();
  });
  it('a transaction is seen, COPY from the device is refused, and a statement can be stopped', async () => {
    const s = await live();
    expect((await s.run('BEGIN')).state).toBe('T');
    expect((await s.run('SELEC')).state).toBe('E');
    expect((await s.run('ROLLBACK')).state).toBe('I');
    await s.run('CREATE TEMP TABLE t_copy (a int)');
    const c = await s.run('COPY t_copy FROM STDIN');
    expect(c.error?.message).toMatch(/COPY/);
    expect((await s.ask('COPY t_copy FROM STDIN')).error?.message).toMatch(/COPY/);
    expect((await s.rows('SELECT 4')).rows).toEqual([['4']]);
    expect((await s.run('COPY (SELECT generate_series(1, 5)) TO STDOUT')).results[0].dropped).toBe(5);
    const slow = s.run('SELECT pg_sleep(30)');
    await new Promise((r) => setTimeout(r, 300));
    const k = await tcp(url!.hostname, Number(url!.port || 5432));
    k.write(cancelRequest(s.backend!)); setTimeout(() => k.close(), 200);
    expect((await slow).error?.code).toBe('57014');
    s.close();
  });
  it('an answer over the cap asks for the stop once and keeps nothing more', async () => {
    const s = await live();
    let stops = 0;
    const a = await s.run(`SELECT repeat('y', 1000) FROM generate_series(1, 400)`, { rows: 1000, cell: 2000, bytes: 100_000 }, () => { stops++; });
    expect(stops).toBe(1); expect(a.over).toBe(true);
    expect(a.results[0].rows.length).toBeLessThan(120); expect(a.results[0].rows.length + a.results[0].dropped).toBe(400);
    s.close();
  });
});

describe('changes that wait for Save', () => {
  it('a cell that gets its old value back is not a change', () => {
    let d = put(noDraft(), 3, 1, 'a', 'b');
    expect(dirty(d)).toBe(true); expect(d.cells[3][1]).toEqual({ old: 'a', v: 'b' });
    d = put(d, 3, 1, 'ignored', 'c'); expect(d.cells[3][1]).toEqual({ old: 'a', v: 'c' });
    expect(dirty(put(d, 3, 1, 'a', 'a'))).toBe(false);
    expect(dirty(put(noDraft(), 0, 0, null, ''))).toBe(true);
    expect(drafted({ cells: { 1: {}, 2: {} }, gone: [2], added: [{}, {}] })).toBe('1 row changed, 2 rows added, 1 row deleted');
  });
  it('an emptied number is NULL, an emptied text is an empty text', () => {
    expect(typedValue('', 'integer')).toBe(null); expect(typedValue('', 'character varying(20)')).toBe(''); expect(typedValue('', 'text[]')).toBe(null); expect(typedValue('7', 'integer')).toBe('7');
  });
});

describe('the statements of a column', () => {
  const had = { name: 'price', type: 'numeric(10,2)', notNull: false, fallback: '0', key: false, comment: null };
  it('types with a length', () => {
    for (const t of ['numeric(10,2)', 'character varying(255)', 'timestamp(3) with time zone', 'text', 'integer[]', 'character varying(20)[]']) { const { type, size } = splitType(t); expect(joinType(type, size)).toBe(t); }
  });
  it('a new one, in one statement and its comment', () => {
    expect(columnSql('s', 'a "b"', { ...formOf(), name: 'x"y', type: 'numeric', size: '10, 2', notNull: true, fallback: '0', comment: `it's \\ here` })).toEqual([
      `ALTER TABLE "s"."a ""b""" ADD COLUMN "x""y" numeric(10,2) DEFAULT 0 NOT NULL`, `COMMENT ON COLUMN "s"."a ""b"""."x""y" IS E'it''s \\\\ here'`]);
  });
  it('only what was changed', () => {
    expect(columnSql('s', 't', formOf(had), had)).toEqual([]);
    expect(columnSql('s', 't', { ...formOf(had), name: 'cost', size: '12,2', notNull: true, fallback: '' }, had)).toEqual([
      'ALTER TABLE "s"."t" RENAME COLUMN "price" TO "cost"', 'ALTER TABLE "s"."t" ALTER COLUMN "cost" TYPE numeric(12,2)', 'ALTER TABLE "s"."t" ALTER COLUMN "cost" DROP DEFAULT', 'ALTER TABLE "s"."t" ALTER COLUMN "cost" SET NOT NULL']);
    expect(columnSql('s', 't', { ...formOf(had), type: 'integer', size: '', force: true }, had)).toEqual(['ALTER TABLE "s"."t" ALTER COLUMN "price" TYPE integer USING "price"::integer']);
  });
  it('a form that cannot be right', () => { expect(formFault(formOf())).toMatch(/name/); expect(formFault({ ...formOf(had), size: '5)' })).toMatch(/length/); expect(formFault({ ...formOf(), name: 'é'.repeat(32) })).toMatch(/63/); expect(literal("a'b")).toBe("'a''b'"); });
});

describe.skipIf(!url)('saving changes in a real PostgreSQL', () => {
  const S = 'dbedit_test';
  const open = async (s: Session, table: string) => {
    const rel = (await relations(s, S)).find((x) => x.name === table)!, cols = await columns(s, rel.oid);
    const r = (await s.run(pageSql(S, table, { keys: cols.filter((c) => c.key).map((c) => c.name), limit: 50, offset: 0 }))).results[0];
    return { cols, r, save: (d: Partial<Draft>) => saveDraft(s, S, table, cols, r, { ...noDraft(), ...d }) };
  };
  const all = async (s: Session, sql: string) => (await s.rows(sql)).rows;
  it('all or nothing, with the row that stopped it; nobody else\u2019s change is overwritten', async () => {
    const s = await live(), other = await live();
    const made = await s.run(`DROP SCHEMA IF EXISTS ${S} CASCADE; CREATE SCHEMA ${S};
      CREATE TABLE ${S}.t (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, n numeric(10,2), long text, twice numeric GENERATED ALWAYS AS (n * 2) STORED);
      INSERT INTO ${S}.t (name, n, long) VALUES ('a', 1, NULL), ('b', 2, repeat('x', 30000)), ('c', 3, NULL), ('d', 4, NULL);
      CREATE TABLE ${S}.two (a text, "b ""q""" date, v text, PRIMARY KEY (a, "b ""q""")); INSERT INTO ${S}.two VALUES ('x', '2026-01-02', '1'), ('x', '2026-01-03', '2');
      CREATE TABLE ${S}.bare (v text)`);
    expect(made.error).toBeUndefined();
    let t = await open(s, 't');
    expect(t.cols.map((c) => !!c.fixed)).toEqual([true, false, false, false, true]);
    const evil = `'; DROP TABLE ${S}.t; --`;
    await t.save({ cells: { 0: { 1: { old: 'a', v: evil }, 2: { old: '1.00', v: null } } }, gone: [2], added: [{ 1: 'new', 2: '9' }] });
    expect(await all(s, `SELECT id, name, n FROM ${S}.t ORDER BY id`)).toEqual([['1', evil, null], ['2', 'b', '2.00'], ['4', 'd', '4.00'], ['5', 'new', '9.00']]);
    expect(s.state).toBe('I');
    // One wrong value: the row is named, and nothing of the rest is there.
    t = await open(s, 't');
    await expect(t.save({ gone: [0], cells: { 1: { 1: { old: 'b', v: 'B' }, }, 2: { 2: { old: '4.00', v: 'four' } } } })).rejects.toMatchObject({ row: 2, why: { code: '22P02' } });
    await expect(t.save({ gone: [0], added: [{ 2: '1' }] })).rejects.toMatchObject({ row: 4, why: { code: '23502' } });
    expect((await all(s, `SELECT count(*) FROM ${S}.t`))[0][0]).toBe('4'); expect((await all(s, `SELECT name FROM ${S}.t WHERE id = 2`))[0][0]).toBe('b'); expect(s.state).toBe('I');
    // Somebody else was there meanwhile: in the same cell, in a row to be deleted, and with the row itself.
    await other.run(`UPDATE ${S}.t SET n = 5 WHERE id = 4`);
    await expect(t.save({ cells: { 2: { 2: { old: '4.00', v: '6' } } } })).rejects.toThrow(/Somebody else changed "n"/);
    await expect(t.save({ gone: [2] })).rejects.toThrow(/Somebody else changed "n", "twice"/);
    await t.save({ cells: { 2: { 1: { old: 'd', v: 'D' } } } }); // another cell of the row is no conflict
    expect(await all(s, `SELECT name, n FROM ${S}.t WHERE id = 4`)).toEqual([['D', '5.00']]);
    await other.run(`DELETE FROM ${S}.t WHERE id = 5`);
    await expect(t.save({ cells: { 3: { 1: { old: 'new', v: 'x' } } } })).rejects.toThrow(/not in the table any more/);
    // A long cell: shown cut, compared as far as it was shown, read whole before it is changed.
    expect(t.r.rows[1][3]!.length).toBe(20000);
    const whole = await wholeCell(s, S, 't', [{ column: 'id', value: '2' }], 'long'); expect(whole!.length).toBe(30000);
    await t.save({ cells: { 1: { 3: { old: whole, v: whole + 'y' } } } });
    expect((await all(s, `SELECT length(long) FROM ${S}.t WHERE id = 2`))[0][0]).toBe('30001');
    await t.save({ gone: [1] });
    // A key of two columns, one with quotes in its name; the key itself changed.
    const two = await open(s, 'two');
    await two.save({ cells: { 1: { 1: { old: '2026-01-03', v: '2026-02-03' }, 2: { old: '2', v: 'two' } } } });
    expect(await all(s, `SELECT * FROM ${S}.two ORDER BY 2`)).toEqual([['x', '2026-01-02', '1'], ['x', '2026-02-03', 'two']]);
    const bare = await open(s, 'bare'); await expect(saveDraft(s, S, 'bare', bare.cols, { ...bare.r, rows: [['v']] }, { ...noDraft(), gone: [0] })).rejects.toThrow(/no key/);
    s.close(); other.close();
  });
  it('inside a transaction of the person\u2019s it is a part of that one', async () => {
    const s = await live(), t = await open(s, 't');
    await s.run('BEGIN'); await s.run(`INSERT INTO ${S}.t (name) VALUES ('mine')`);
    await expect(t.save({ cells: { 0: { 2: { old: null, v: 'x' } } } })).rejects.toMatchObject({ row: 0 });
    expect(s.state).toBe('T');
    await t.save({ cells: { 0: { 1: { old: t.r.rows[0][1], v: 'kept' } } } }); expect(s.state).toBe('T');
    expect(await all(s, `SELECT name FROM ${S}.t WHERE name IN ('mine', 'kept') ORDER BY 1`)).toEqual([['kept'], ['mine']]);
    await s.run('ROLLBACK'); expect(await all(s, `SELECT name FROM ${S}.t WHERE name IN ('mine', 'kept')`)).toEqual([]);
    await s.run('BEGIN'); await s.run('SELECT 1/0'); await expect(t.save({ gone: [0] })).rejects.toThrow(/ROLLBACK/); await s.run('ROLLBACK');
    s.close();
  });
  it('a statement of the person\u2019s that still runs and opens a transaction: the Save waits, and is a part of it', async () => {
    const s = await live(), other = await live(), t = await open(s, 't');
    const theirs = s.run(`BEGIN; INSERT INTO ${S}.t (name) VALUES ('not yet'); SELECT pg_sleep(0.3)`);
    expect(s.state).toBe('I'); // what is known while it runs
    await t.save({ cells: { 0: { 1: { old: t.r.rows[0][1], v: 'part of it' } } } });
    expect((await theirs).error).toBeUndefined(); expect(s.state).toBe('T');
    expect(await all(other, `SELECT name FROM ${S}.t WHERE name IN ('not yet', 'part of it')`)).toEqual([]);
    await s.run('ROLLBACK'); expect(await all(other, `SELECT name FROM ${S}.t WHERE name IN ('not yet', 'part of it')`)).toEqual([]);
    s.close(); other.close();
  });
  it('columns: the statements run as they are shown, together or not at all, one at a time', async () => {
    const s = await live(), oid = (await relations(s, S)).find((x) => x.name === 't')!.oid;
    const build = (sql: string[]) => atomic(s, async () => { for (const x of sql) { const a = await s.ask(x); if (a.error) throw a.error; } });
    await build(columnSql(S, 't', { ...formOf(), name: 'colour', type: 'character varying', size: '20', notNull: true, fallback: "'red'", comment: "what it's like" }));
    let c = (await columns(s, oid)).find((x) => x.name === 'colour')!;
    expect(c).toMatchObject({ type: 'character varying(20)', notNull: true, fallback: "'red'::character varying", comment: "what it's like" });
    expect(columnSql(S, 't', formOf(c), c)).toEqual([]);
    await build(columnSql(S, 't', { ...formOf(c), name: 'shade', type: 'text', size: '', notNull: false, comment: '' }, c));
    c = (await columns(s, oid)).find((x) => x.name === 'shade')!; expect(c).toMatchObject({ type: 'text', notNull: false, comment: null });
    // The second statement fails: the first is taken back.
    await expect(build(columnSql(S, 't', { ...formOf(c), name: 'other', type: 'integer' }, c))).rejects.toBeInstanceOf(PgError);
    expect((await columns(s, oid)).some((x) => x.name === 'shade')).toBe(true);
    // A second statement hidden in a field does not run.
    await expect(build(columnSql(S, 't', { ...formOf(), name: 'z', type: 'text', fallback: `'x'; DROP TABLE ${S}.two` }))).rejects.toMatchObject({ code: '42601' });
    expect((await all(s, `SELECT count(*) FROM ${S}.two`))[0][0]).toBe('2');
    await s.run(`DROP SCHEMA ${S} CASCADE`); s.close();
  });
});
