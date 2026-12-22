// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Command for the server host. It talks to the database directly; there is no API for any of this.
 *
 *   node dist/official-cli.js create   make the official account (once) and print a one-time sign-in code
 *   node dist/official-cli.js code     print a new one-time code (lost device). Using it removes the account's
 *                                      passkeys and signs out its sessions.
 *   node dist/official-cli.js status   show the account's id, identity key and whether it has a passkey
 */
import { migrate, pool } from './db.js';
import { ensureOfficial, issueServiceCode, OFFICIAL_USERNAME } from './official.js';

const cmd = process.argv[2];
const say = (s = '') => process.stdout.write(s + '\n');
try {
  await migrate();
  if (cmd === 'create' || cmd === 'code') {
    if (cmd === 'code' && !(await pool.query('SELECT 1 FROM users WHERE official')).rowCount) throw new Error('there is no official account yet; run "create"');
    const o = await ensureOfficial();
    if (cmd === 'create' && !o.created) throw new Error('the official account already exists; use "code" for a new sign-in code');
    const code = await issueServiceCode(o.userId);
    say(o.created ? `Created the official account @${OFFICIAL_USERNAME}.` : `New sign-in code for @${OFFICIAL_USERNAME}.`);
    say(`Account id: ${o.userId}`);
    say();
    say(`One-time code (valid 15 minutes, works once):`);
    say(`  ${code}`);
    say();
    say('Open the site with #service at the end of the address, enter the code, then add a passkey.');
    if (o.conflicts.length) say(`\nWarning: ordinary accounts hold reserved usernames: ${o.conflicts.map((c) => '@' + c).join(', ')}`);
  } else if (cmd === 'status') {
    const { rows } = await pool.query(
      `SELECT u.id, u.username, encode(u.identity_key, 'base64') AS key, u.identity_epoch,
              (SELECT count(*)::int FROM passkeys p WHERE p.user_id=u.id) AS passkeys,
              (SELECT count(*)::int FROM devices d WHERE d.user_id=u.id AND d.cert IS NOT NULL AND d.revoked_at IS NULL) AS devices
         FROM users u WHERE u.official`);
    if (!rows[0]) say('No official account.');
    else {
      say(`Account id:    ${rows[0].id}`);
      say(`Username:      @${rows[0].username}`);
      say(`Identity key:  ${rows[0].key ?? '(not set up yet)'}`);
      say(`Passkeys: ${rows[0].passkeys}, approved devices: ${rows[0].devices}`);
      say('The app shows the official mark only when its build pins this id and this identity key.');
    }
  } else {
    say('usage: official-cli create | code | status');
    process.exitCode = 2;
  }
} catch (e: any) {
  process.stderr.write(`Error: ${e?.message ?? e}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
