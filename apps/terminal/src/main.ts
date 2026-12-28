// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// `capetown`: the messenger in a terminal, and commands for scripts. See README.md.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { DEFAULT_SERVER, install, setServer, SYSTEM, VERSION } from './env';
import { hand } from './remote';
import { dataDir, NeedsPassphrase, Store, StoreBusy, useStore } from './store';
import type { Job } from './jobs';
import { clean } from './text';

const HELP = `GateCape for the terminal ${VERSION}

  capetown                          open the messenger (the first time: link this computer)
  capetown --line [chat]            the same as plain lines, with no full screen; /help there lists its commands
  capetown link [--name "My server"] [--server https://api.example.com]
                                    link this computer to your account with a QR code
  capetown send <chat> <text>       send a message
  capetown send <chat> -            send what comes in through a pipe
  capetown send <chat> --file <path> [text]
                                    send a file, "-" is the pipe (--as gives it a name)
  capetown read <chat> [-n 20]      print the latest messages; nothing is marked as read
  capetown chats                    list the chats with their ids
  capetown status                   the account and the number of unread messages
  capetown passphrase               lock the chats on this computer with a passphrase, or unlock them
  capetown logout                   sign out and delete everything from this computer
  capetown forget <name>            after a @username or a title came to mean another chat: take the new one

<chat> is @username, the title of a group, "saved" for Saved Messages, or an id from "capetown chats".
--json with chats, read and status prints JSON.

Exit codes: 0 done, 1 failed, 2 wrong use, 3 not linked, 75 no connection (try again later).
CAPETOWN_DIR                chats and keys are kept here (default: ~/.local/share/capetown)
CAPETOWN_PASSPHRASE_FILE    a file with the passphrase, for scripts
CAPETOWN_NO_UPDATE_CHECK=1  do not look for a newer version once a day

https://gatecape.com/terminal/`;

class Usage extends Error {}

/** Asks on the terminal. `hidden`: what is typed is not shown. */
function ask(q: string, hidden = false): Promise<string> {
  if (!process.stdin.isTTY) return Promise.reject(new Error('This needs a terminal.'));
  return new Promise((done, fail) => {
    process.stderr.write(q);
    let t = '';
    const inp = process.stdin;
    inp.setRawMode(true); inp.resume(); inp.setEncoding('utf8');
    const end = () => { inp.off('data', on); inp.setRawMode(false); inp.pause(); (inp as any)._readableState.decoder = null; (inp as any)._readableState.encoding = null; process.stderr.write('\n'); };
    const on = (s: string) => {
      for (const c of s) {
        if (c === '\r' || c === '\n') { end(); return done(t); }
        if (c === '\x03' || c === '\x04') { end(); return fail(new Error('Cancelled.')); }
        if (c === '\x7f' || c === '\b') { if (t) { t = [...t].slice(0, -1).join(''); if (!hidden) process.stderr.write('\b \b'); } continue; }
        if (c < ' ') continue;
        t += c;
        if (!hidden) process.stderr.write(c);
      }
    };
    inp.on('data', on);
  });
}

const pipe = (): Buffer => {
  if (process.stdin.isTTY) throw new Usage('There is nothing in the pipe.');
  return readFileSync(0);
};

/** The store, with the passphrase when it has one. Waits a little for another command that is just running. */
async function openStore(wait: number): Promise<Store> {
  let pass: string | undefined;
  for (const until = Date.now() + wait; ;) {
    try { return Store.open(dataDir(), pass); }
    catch (e) {
      if (e instanceof NeedsPassphrase) {
        const f = process.env.CAPETOWN_PASSPHRASE_FILE;
        pass = f ? readFileSync(f, 'utf8').replace(/\r?\n$/, '') : await ask('Passphrase: ', true);
        continue;
      }
      if (!(e instanceof StoreBusy) || Date.now() > until) throw e;
      await new Promise((r) => setTimeout(r, 100 + Math.random() * 100));
    }
  }
}

async function main(): Promise<number> {
  process.umask(0o077);
  let a;
  try {
    a = parseArgs({
      allowPositionals: true,
      options: { help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' }, json: { type: 'boolean' }, file: { type: 'string', multiple: true, short: 'f' }, as: { type: 'string' }, line: { type: 'boolean' }, n: { type: 'string', short: 'n' }, name: { type: 'string' }, server: { type: 'string' } },
    });
  } catch (e) { throw new Usage((e as Error).message); }
  const v = a.values, [cmd = '', ...rest] = v.line ? ['', ...a.positionals] : a.positionals;
  if (v.version || cmd === 'version') { console.log(`capetown ${VERSION}`); return 0; }
  if (v.help || cmd === 'help') { console.log(HELP); return 0; }
  const need = (n: number, max = n) => { if (rest.length < n || rest.length > max) throw new Usage(`Wrong use of "capetown ${cmd}".`); };

  let job: Job | undefined;
  let mode: 'tui' | 'link' | 'logout' | 'job' = 'job';
  switch (cmd) {
    case '': if (v.line) need(0, 1); mode = 'tui'; break;
    case 'link': need(0); mode = 'link'; break;
    case 'logout': need(0); mode = 'logout'; break;
    case 'passphrase': need(0); break;
    case 'send': {
      need(1, 1000);
      const [to, ...words] = rest, paths = v.file ?? [];
      if (paths.filter((p) => p === '-').length + (words.length === 1 && words[0] === '-' ? 1 : 0) > 1) throw new Usage('The pipe can be used once.');
      // Read here: the paths and the pipe are this process's, also when an open GateCape does the sending.
      const { readForSending } = await import('./files');
      const files = paths.map((p) => { const f = p === '-' ? { name: v.as || 'file.txt', data: pipe() } : readForSending(p); return { name: paths.length === 1 && v.as ? v.as : f.name, data: f.data.toString('base64') }; });
      const text = words.length === 1 && words[0] === '-' ? pipe().toString('utf8') : words.join(' ');
      if (!text.trim() && !files.length) throw new Usage('What should be sent? capetown send <chat> <text>, or "-" for the pipe.');
      job = { cmd, to, text, files };
      break;
    }
    case 'chats': need(0); job = { cmd, json: v.json }; break;
    case 'read': need(1); job = { cmd, chat: rest[0], n: Number(v.n ?? 20), json: v.json }; break;
    case 'forget': need(1); job = { cmd, name: rest[0] }; break;
    case 'status': need(0); job = { cmd, json: v.json }; break;
    default: throw new Usage(`"${clean(cmd)}" is not a command.`);
  }

  if (job) {
    // While waiting for another command to finish, a GateCape may be opened: both ways are tried in turn.
    if (!Store.exists()) { process.stderr.write('This computer is not linked to an account. Run: capetown link\n'); return 3; }
    const r = await hand(dataDir(), job);
    if (r) {
      if (r.ok) { if (r.out) process.stdout.write(`${v.json ? r.out : clean(r.out, true)}\n`); return 0; }
      process.stderr.write(`${clean(r.error, true)}\n`);
      return r.code ?? 1;
    }
  }
  const s = await openStore(job ? 120_000 : 3000);
  if (cmd === 'passphrase') {
    const p = await ask('New passphrase (empty: none): ', true);
    if (p !== (p ? await ask('Once more: ', true) : '')) throw new Error('The two are not the same. Nothing was changed.');
    if (p && p.length < 8) throw new Error('Use at least 8 characters. Nothing was changed.');
    s.setPassphrase(p);
    process.stderr.write(p ? 'From now on GateCape asks for this passphrase when it starts. If you forget it, the chats on this computer are lost.\n' : 'The chats on this computer have no passphrase now.\n');
    s.close();
    return 0;
  }
  useStore(s);
  const linkedTo = s.get<unknown>('kv', 'session') ? s.get<string>('local', 'terminal.server') : undefined;
  if (v.server && linkedTo && v.server.replace(/\/+$/, '') !== linkedTo) throw new Error(`This computer is linked at ${linkedTo}. "capetown logout" ends that.`);
  setServer(linkedTo ?? v.server ?? DEFAULT_SERVER);
  const name = [...clean(v.name ?? `Terminal on ${SYSTEM}`)].slice(0, 40).join('');
  install(name);
  const { app } = await import('./app');
  const { server } = await import('./env');
  s.set('local', 'terminal.server', server());
  try { return await app({ mode, job, line: v.line ? rest[0] ?? '' : undefined, name, version: VERSION, ask }); } finally { try { s.close(); } catch { /* closed */ } }
}

main().then((code) => process.exit(code), (e) => {
  const usage = e instanceof Usage;
  process.stderr.write(`${clean(e?.message ?? String(e), true)}\n${usage ? 'See: capetown help\n' : ''}`);
  process.exit(usage ? 2 : e?.exit ?? 1); // app.ts sets `exit`
});
