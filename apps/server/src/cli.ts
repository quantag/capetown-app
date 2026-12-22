// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Commands for the person who runs the server (deploy/server-setup.sh calls these inside the API container):
 *   node dist/cli.js admin grant <@username>     make this account an admin
 *   node dist/cli.js admin revoke <@username>    back to an ordinary user
 *   node dist/cli.js admin list                  who is staff
 *   node dist/cli.js modlog                      check that the staff log is complete and unaltered
 * Admin can be given only here: the API has no route for it.
 */
import { pool, tx } from './db.js';
import { logAction, verifyLog } from './mod.js';

const [cmd, sub, arg] = process.argv.slice(2);
const out = (s: string) => process.stdout.write(s + '\n');

async function main(): Promise<number> {
  if (cmd === 'admin' && (sub === 'grant' || sub === 'revoke') && arg) {
    const name = arg.replace(/^@/, '');
    const u = (await pool.query('SELECT id, role FROM users WHERE lower(username)=lower($1)', [name])).rows[0];
    if (!u) { out(`No account with the username @${name}.`); return 1; }
    const role = sub === 'grant' ? 'admin' : 'user';
    await tx(async (c) => {
      await c.query('UPDATE users SET role=$2 WHERE id=$1', [u.id, role]);
      await logAction(c, null, sub === 'grant' ? 'admin-granted' : 'role-removed', u.id);
    });
    const pk = (await pool.query('SELECT 1 FROM passkeys WHERE user_id=$1 LIMIT 1', [u.id])).rowCount! > 0;
    out(sub === 'grant' ? `@${name} is now an admin.${pk ? '' : ' The role starts to count once the account has a passkey (Settings, Passkeys).'}` : `@${name} is an ordinary user again.`);
    return 0;
  }
  if (cmd === 'admin' && sub === 'list') {
    const { rows } = await pool.query(`SELECT username, role, EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id=users.id) AS pk FROM users WHERE role <> 'user' ORDER BY role, lower(username)`);
    if (!rows.length) out('No staff yet.');
    for (const r of rows) out(`${r.role.padEnd(10)} @${r.username}${r.pk ? '' : '   (no passkey yet: role not active)'}`);
    return 0;
  }
  if (cmd === 'modlog') {
    const r = await verifyLog();
    if (r.badAt === null) {
      out(`OK    staff log: ${r.rows} entries, chain complete`);
      // The chain cannot show that the newest entries were cut off: note these two and compare next time.
      if (r.last) out(`      last entry: number ${r.last.id}, hash ${r.last.hash}`);
      return 0;
    }
    out(`FAIL  staff log: entry ${r.badAt} does not fit the chain (a row was changed or removed)`);
    return 2;
  }
  out('usage: cli admin grant|revoke <@username> | admin list | modlog');
  return 1;
}

main().then((code) => pool.end().then(() => process.exit(code)), (e) => { console.error(String(e?.message ?? e)); process.exit(1); });
