// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate, pool } from './db.js';
import { sendDueWakeups } from './push.js';
import { tidyReports } from './mod.js';
import { startHub } from './hub.js';
import { readMeta, removeAttachment } from './api.js';
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

// Last line of defence: an error that nothing caught is logged and the server keeps serving everyone else.
// Every such line is a bug to fix (search the log for ALERT); it must never be a way to switch the service off.
let app: Awaited<ReturnType<typeof buildApp>> | null = null;
const lastResort = (kind: string) => (e: unknown) => {
  const err = e as { name?: string; code?: string; stack?: string } | null;
  const line = { kind, err: String(err?.code ?? err?.name ?? 'error'), at: String(err?.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim()).join(' | ') };
  if (app) app.log.error(line, 'ALERT uncaught error; the server keeps running');
  else { console.error(JSON.stringify({ level: 50, msg: 'uncaught error during start-up', ...line })); process.exit(1); }
};
process.on('unhandledRejection', lastResort('unhandledRejection'));
process.on('uncaughtException', lastResort('uncaughtException'));

await migrate();
await startHub();
app = await buildApp();
await app.listen({ port: config.port, host: config.host });

// Reminders of scheduled calls: wake the devices that asked for this moment.
setInterval(() => { sendDueWakeups().catch(() => {}); }, 20_000);
setInterval(() => { tidyReports().catch(() => {}); }, 3_600_000).unref();

// Housekeeping: undelivered ciphertext and expired sessions are dropped after 30 days.
setInterval(() => {
  pool.query(`DELETE FROM inbox WHERE created_at < now() - interval '30 days'`).catch(() => {});
  pool.query(`DELETE FROM conversation_commits WHERE created_at < now() - interval '30 days'`).catch(() => {});
  pool.query(`DELETE FROM sessions WHERE expires_at < now()`).catch(() => {});
  readdir(config.attachmentsDir)
    .then((files) => Promise.all(files.map(async (f) => {
      const p = join(config.attachmentsDir, f);
      const st = await stat(p).catch(() => null);
      if (!st) return;
      // Files kept for Saved Messages stay until their owner deletes them or the account.
      if ((await readMeta(f.endsWith('.meta') ? f.slice(0, -5) : f))?.keep) return;
      if (Date.now() - st.mtimeMs > 30 * 24 * 3600 * 1000) return unlink(p).catch(() => {});
      // Blobs with a ttl (stories) go as soon as it has passed.
      if (f.endsWith('.meta')) {
        const id = f.slice(0, -5);
        const meta = await readMeta(id);
        if (meta?.exp && meta.exp < Date.now()) await removeAttachment(id);
      }
    })))
    .catch(() => {});
}, 60 * 60 * 1000).unref();
