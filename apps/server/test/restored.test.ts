// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A server whose database was brought back from a copy (RESTORED_AT), without a browser: a session it does not know
// is told to wait for 30 days, a device it knows as removed is told "no" as always, and nothing of it holds without
// the mark or after the 30 days. Run by e2e/restored.mjs (needs the test database).
import { randomBytes, randomUUID } from 'node:crypto';
import { migrate, pool } from '../src/db.js';
import { config } from '../src/config.js';
import { createSession, sessionFromToken } from '../src/auth.js';

let failed = false;
const check = (what: string, ok: boolean) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const tag = `rs${Date.now()}`;
await migrate(true);
const user = (await pool.query(`INSERT INTO users (google_sub, email, name) VALUES ($1,$2,'Restored') RETURNING id`, [`dev:${tag}@invalid`, `${tag}@invalid`])).rows[0].id as string;
const cols = (await pool.query(`SELECT column_name, is_nullable, column_default, data_type FROM information_schema.columns WHERE table_name='devices'`)).rows;
// A device row with whatever the table asks for: only its id and revoked_at matter here.
const device = async (revoked: boolean) => {
  const id = randomUUID();
  const need = cols.filter((c) => c.is_nullable === 'NO' && c.column_default === null && !['id', 'user_id'].includes(c.column_name));
  const value = (c: { data_type: string }) => (c.data_type === 'bytea' ? Buffer.from('x') : c.data_type.startsWith('timestamp') ? new Date() : c.data_type === 'boolean' ? false : /int|numeric/.test(c.data_type) ? 0 : 'x');
  await pool.query(`INSERT INTO devices (id, user_id${need.map((c) => `, ${c.column_name}`).join('')}) VALUES ($1,$2${need.map((_, i) => `, $${i + 3}`).join('')})`, [id, user, ...need.map(value)]);
  if (revoked) await pool.query('UPDATE devices SET revoked_at=now() WHERE id=$1', [id]);
  return id;
};
const live = await device(false), removed = await device(true);
const known = await createSession(user);
const stranger = () => randomBytes(32).toString('base64url');
const said = async (token: string | undefined, dev?: string) => { try { return (await sessionFromToken(token, dev)) ? 'in' : 'no'; } catch (e: any) { return `${e.statusCode} ${e.code}`; } };

config.restoredAt = 0;
check('without the mark an unknown session is told no', (await said(stranger(), live)) === 'no');

config.restoredAt = Math.floor(Date.now() / 1000) - 3600;
check('restored: a session the database knows goes on', (await said(known)) === 'in');
check('restored: an unknown session that names no device waits', (await said(stranger())) === '503 RESTORED');
check('restored: an unknown session of a device the database knows waits', (await said(stranger(), live)) === '503 RESTORED');
check('restored: an unknown session of a device the database never saw waits', (await said(stranger(), randomUUID())) === '503 RESTORED');
check('restored: a device the database knows as removed is told no, and so erases itself', (await said(stranger(), removed)) === 'no');
check('restored: something that is no id waits, and reaches no query', (await said(stranger(), `${removed}' OR '1'='1`)) === '503 RESTORED');
check('restored: nobody without a token is told to wait', (await said(undefined, live)) === 'no');

config.restoredAt = Math.floor(Date.now() / 1000) - 31 * 86400;
check('after 30 days an unknown session is told no again', (await said(stranger(), live)) === 'no');

config.restoredAt = 0;
await pool.query('DELETE FROM users WHERE id=$1', [user]);
await pool.end();
process.exit(failed ? 1 : 0);
