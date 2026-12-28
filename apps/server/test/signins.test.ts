// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Ways to sign in, without a browser: accounts from before the list are carried over once and stay as they were,
// a way finds its account or makes a new one, the official account stays out of reach, a suspension kept under
// the old hash still applies. migrate(true): a start skips schema.sql when it was applied already; these checks are
// about what it does when it is applied. Run by e2e/sign-ins.mjs (needs the test database).
import { migrate, pool } from '../src/db.js';
import { ensureOfficial, OFFICIAL_SUB } from '../src/official.js';
import { signInBy } from '../src/signins.js';

let failed = false;
const check = (what: string, ok: boolean) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const tag = `si${Date.now()}`;
const one = async (sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows[0];
const ways = async (userId: string) => (await pool.query(`SELECT kind, subject, email FROM sign_ins WHERE user_id=$1 ORDER BY added_at, subject`, [userId])).rows;
const old = async (sub: string, email: string) => (await one(`INSERT INTO users (google_sub, email, name) VALUES ($1,$2,'Old Name') RETURNING id`, [sub, email])).id as string;

await migrate(true);

// ---- accounts from before the list ----
const g = await old(`${tag}-1001`, `${tag}-g@invalid`), d = await old(`dev:${tag}-d@invalid`, `${tag}-d@invalid`);
await migrate(true);
let w = await ways(g);
check('an account made with Google gets that one way', w.length === 1 && w[0].kind === 'google' && w[0].subject === `${tag}-1001` && w[0].email === `${tag}-g@invalid`);
w = await ways(d);
check('an account of the development login gets its way without the prefix', w.length === 1 && w[0].kind === 'dev' && w[0].subject === `${tag}-d@invalid`);
await migrate(true);
check('a second start adds nothing', (await ways(g)).length === 1 && (await ways(d)).length === 1);
check('signing in afterwards opens the same account', (await signInBy('google', `${tag}-1001`, { email: `${tag}-g@invalid`, name: 'Old Name', picture: '' })) === g);

// A way the owner removed is not brought back by the next start.
await pool.query(`INSERT INTO sign_ins (kind, subject, user_id, email) VALUES ('google', $1, $2, 'second@invalid')`, [`${tag}-1002`, g]);
await pool.query(`DELETE FROM sign_ins WHERE kind='google' AND subject=$1`, [`${tag}-1001`]);
await pool.query(`UPDATE users SET google_sub=$2 WHERE id=$1`, [g, `${tag}-1002`]);
await migrate(true);
w = await ways(g);
check('a removed way stays removed after a restart', w.length === 1 && w[0].subject === `${tag}-1002`);

// ---- an account made by an earlier version of the server while this one was switched back ----
const late = await old(`${tag}-2001`, `${tag}-late@invalid`);
check('it is found by its sign-in before any restart', (await signInBy('google', `${tag}-2001`, { email: `${tag}-late@invalid`, name: 'Late', picture: '' })) === late && (await ways(late)).length === 1);

// ---- a way finds its account or makes one ----
const p1 = { email: `${tag}-a@invalid`, name: 'Ann', picture: 'https://example.invalid/a.png' };
const a = await signInBy('google', `${tag}-3001`, p1);
const row = await one('SELECT google_sub, email, name, picture FROM users WHERE id=$1', [a]);
check('an unknown way makes a new account', row.google_sub === `${tag}-3001` && row.email === p1.email && row.name === 'Ann' && (await ways(a)).length === 1);
check('the same way opens it again', (await signInBy('google', `${tag}-3001`, { ...p1, name: 'Ann B' })) === a && (await one('SELECT name FROM users WHERE id=$1', [a])).name === 'Ann B');
check('the same email by another way is another account', (await signInBy('google', `${tag}-3002`, p1)) !== a);
check('the same id of another kind is another account', (await signInBy('dev', `${tag}-3001`, p1)) !== a);

// A way added later opens the account and leaves the profile alone.
await pool.query(`INSERT INTO sign_ins (kind, subject, user_id, email) VALUES ('google', $1, $2, '')`, [`${tag}-3003`, a]);
const viaSecond = await signInBy('google', `${tag}-3003`, { email: `${tag}-other@invalid`, name: 'Somebody Else', picture: '' });
const after = await one('SELECT email, name FROM users WHERE id=$1', [a]);
check('a second way opens the same account', viaSecond === a);
check('and changes nothing in the profile', after.email === p1.email && after.name === 'Ann B');
check('its own email is kept with the way', (await ways(a)).some((x) => x.subject === `${tag}-3003` && x.email === `${tag}-other@invalid`));

// Many requests at once for one new way: one account.
const many = await Promise.allSettled(Array.from({ length: 8 }, () => signInBy('google', `${tag}-4001`, { email: `${tag}-m@invalid`, name: 'Many', picture: '' })));
const ids = new Set(many.flatMap((m) => (m.status === 'fulfilled' ? [m.value] : [])));
check('eight sign-ins at once make one account', ids.size === 1 && (await one('SELECT count(*)::int AS n FROM users WHERE email=$1', [`${tag}-m@invalid`])).n === 1 && many.every((m) => m.status === 'fulfilled'));

// ---- the official account ----
await ensureOfficial();
const refused = async (f: () => Promise<unknown>) => f().then(() => false, () => true);
check('no way lands on the official account', await refused(() => signInBy('google', OFFICIAL_SUB, { email: 'x@invalid', name: 'x', picture: '' })));
check('and the official account has no way in the list', (await one(`SELECT count(*)::int AS n FROM sign_ins s JOIN users u ON u.id=s.user_id WHERE u.official`)).n === 0);

// ---- a suspension kept from before the list, under the hash of the Google id ----
await pool.query(`INSERT INTO suspended_signins (sub_hash, until, reason) VALUES (sha256(convert_to('capetown-suspended:' || $1::text, 'UTF8')), now() + interval '2 days', 'spam')`, [`${tag}-5001`]);
const back = await signInBy('google', `${tag}-5001`, { email: `${tag}-s@invalid`, name: 'S', picture: '' });
check('a suspended sign-in that comes back is still suspended', (await one('SELECT suspended_until > now() AS s, suspended_reason AS r FROM users WHERE id=$1', [back])).s === true);
await pool.query(`INSERT INTO suspended_signins (sub_hash, until, reason) VALUES (sha256(convert_to('capetown-suspended:' || $1::text, 'UTF8')), now() + interval '2 days', 'spam')`, [`dev:${tag}-5002@invalid`]);
const back2 = await signInBy('dev', `${tag}-5002@invalid`, { email: `${tag}-5002@invalid`, name: 'S', picture: '' });
check('the same for the development login', (await one('SELECT suspended_until > now() AS s FROM users WHERE id=$1', [back2])).s === true);

await pool.query(`DELETE FROM suspended_signins WHERE sub_hash IN (sha256(convert_to('capetown-suspended:' || $1::text, 'UTF8')), sha256(convert_to('capetown-suspended:' || $2::text, 'UTF8')))`, [`${tag}-5001`, `dev:${tag}-5002@invalid`]);
await pool.query(`DELETE FROM users WHERE email LIKE $1`, [`${tag}-%`]);
await pool.end();
process.exit(failed ? 1 : 0);
