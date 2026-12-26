// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// `capetown send` while CapeTown is open in another terminal: only one process may use the account, so the open one
// does it. They talk over a socket in the account's own folder, which no other user of the computer can enter.
import { chmodSync, rmSync } from 'node:fs';
import { createConnection, createServer, type Server } from 'node:net';
import { join } from 'node:path';

export interface Answer { ok: boolean; out?: string; error?: string; code?: number }
const MAX = 160 * 1024 * 1024; // a file of 100 MB as text
const place = (dir: string) => join(dir, 'socket');

export function listen(dir: string, run: (job: unknown) => Promise<string>, codeOf: (e: unknown) => number): Server {
  const path = place(dir);
  rmSync(path, { force: true }); // left by a crash: whoever gets here holds the store's lock
  const server = createServer((s) => {
    const parts: Buffer[] = []; let n = 0, begun = false;
    s.on('error', () => {});
    s.on('data', (b: Buffer) => {
      n += b.length;
      if (n > MAX) return s.destroy();
      parts.push(b);
      if (begun || b[b.length - 1] !== 10) return;
      begun = true;
      const reply = (a: Answer) => s.end(`${JSON.stringify(a)}\n`);
      Promise.resolve().then(() => run(JSON.parse(Buffer.concat(parts).toString('utf8')))).then((out) => reply({ ok: true, out }), (e) => reply({ ok: false, error: e?.message ?? String(e), code: codeOf(e) }));
    });
  });
  server.on('error', (e) => console.warn('socket', e));
  server.listen(path, () => { try { chmodSync(path, 0o600); } catch { /* the folder is closed anyway */ } });
  server.unref();
  return server;
}

/** Null when no CapeTown is open. */
export function hand(dir: string, job: unknown): Promise<Answer | null> {
  return new Promise((done) => {
    const s = createConnection(place(dir)), parts: Buffer[] = [];
    let there = false;
    s.on('connect', () => { there = true; s.write(`${JSON.stringify(job)}\n`); });
    s.on('data', (b: Buffer) => parts.push(b));
    s.on('error', () => done(there ? { ok: false, error: 'The open CapeTown closed. It is not certain that this was done.', code: 1 } : null));
    s.on('close', () => { try { done(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { done(there ? { ok: false, error: 'The open CapeTown closed. It is not certain that this was done.', code: 1 } : null); } });
  });
}
