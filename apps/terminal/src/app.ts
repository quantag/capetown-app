// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// What needs the engine. Loaded by main.ts after the store is open and the browser's place is taken (env.ts).
import QRCode from 'qrcode';
import { linkText } from '../../web/src/lib/qrLink';
import { chats, engine, idle, linked, sleep, start, takeBackAll, Unreachable } from './client';
import { DEFAULT_SERVER, hooks, server } from './env';
import { codeOf, run, type Job } from './jobs';
import { listen } from './remote';
import { store } from './store';
import { clean } from './text';
import { runLines } from './line';
import { runTui } from './tui';

const out = (t: string) => process.stdout.write(`${t}\n`);

/** A QR code from half blocks, black on white whatever the colours of the terminal are. */
export function qr(text: string): string {
  const { modules: m } = QRCode.create(text, { errorCorrectionLevel: 'L' }), Q = 3, rows: string[] = [];
  const dark = (x: number, y: number) => x >= 0 && y >= 0 && x < m.size && y < m.size && !!m.data[y * m.size + x];
  for (let y = -Q; y < m.size + Q; y += 2) {
    let r = '';
    for (let x = -Q; x < m.size + Q; x++) r += dark(x, y) ? (dark(x, y + 1) ? '█' : '▀') : dark(x, y + 1) ? '▄' : ' ';
    rows.push(`\x1b[38;5;16;48;5;231m${r}\x1b[0m`);
  }
  return rows.join('\n');
}

/** The old chats have come along. Remembered, because it can happen while the question of link() waits, or before that. */
const historyIsHere = () => !!store().get('local', 'terminal.history');
const watchHistory = () => engine.subscribe(() => { if (/^Chat history imported/.test(engine.syncNote ?? '')) store().set('local', 'terminal.history', true); });

/** Signs out here, and says so when the server did not hear of it (the engine then keeps a note for a browser). */
async function signOut(done: string) {
  await engine.logout();
  out(done);
  if (localStorage.getItem('capetown.signout')) out('The server could not be reached, so it still counts this computer as yours. Remove it on another device: Settings, Devices.');
}

/** Puts this terminal into an account: shows a QR code, waits for a device of the account to scan and approve it. */
async function link(name: string, ask: (q: string) => Promise<string>): Promise<boolean> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Linking needs a terminal: run "capetown link" there.');
  if (!engine.config.qrLink) throw new Error('This server cannot link a device with a QR code yet.');
  if (engine.session && !engine.session.approved) await engine.logout(); // left from a link that was not finished
  for (let round = 0; !engine.session; round++) {
    if (round === 5) throw new Error('Nobody scanned the code. Run "capetown link" again when you are ready.');
    const r = await engine.loginQr((secret) => {
      out(`\n${qr(linkText(secret, name))}\n`);
      out(round ? 'The code before has run out. This is a new one.' : 'On a phone or computer where you use GateCape already:\nSettings, Devices, Scan QR code. Then point the camera at this code.\n\nIf the code does not fit or looks torn, make the window larger or the letters smaller.');
    }, new AbortController().signal);
    if (r === 'expired') continue;
  }
  out('\nScanned. Waiting for the other device…');
  const until = Date.now() + 3 * 60_000;
  while (engine.session && !engine.session.approved) {
    if (Date.now() > until) throw new Error('The other device did not finish. Run "capetown link" again.');
    await sleep(1000);
    await engine.refreshMe().catch(() => {});
  }
  if (!engine.session) throw new Error('This device was refused.');
  return confirm(ask);
}

/**
 * Somebody else could have scanned the code first, so the person is asked whose account this is. Until then nothing
 * can be done with it, also when the program is ended at the question and started again (linked() in client.ts).
 */
async function confirm(ask: (q: string) => Promise<string>): Promise<boolean> {
  const u = engine.session!.user;
  out(`\nThis terminal joined the account of ${clean(u.name)}${u.email ? ` (${clean(u.email)})` : ''}.`);
  if (!/^y(es)?$/i.test((await ask('Is this your account? (y/n) ')).trim())) { await signOut('Signed out again.'); return false; }
  await engine.confirmJoined();
  out('Getting your chats. Keep GateCape open on the other device…');
  let shown = '';
  for (const end = Date.now() + 90_000; Date.now() < end && !historyIsHere();) {
    if (engine.syncNote && engine.syncNote !== shown) { shown = engine.syncNote; out(clean(shown)); }
    await sleep(200);
  }
  await idle();
  if (engine.syncNote && engine.syncNote !== shown) out(clean(engine.syncNote));
  out(historyIsHere() ? 'Done.' : `${chats(true).length} chats so far. The rest comes when the other device is open.`);
  return true;
}

/** A newer version of this program, asked once a day from the site it came from. Says nothing about the account. */
async function newer(version: string): Promise<string> {
  if (server() !== DEFAULT_SERVER || process.env.CAPETOWN_NO_UPDATE_CHECK) return '';
  const last = store().get<{ at: number; v: string }>('local', 'terminal.newest');
  let v = last?.v ?? '';
  if (!last || Date.now() - last.at > 86_400_000) {
    const r = await fetch('https://gatecape.com/terminal/version.json', { signal: AbortSignal.timeout(8000) });
    v = String((await r.json()).version ?? '');
    if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v)) v = '';
    store().set('local', 'terminal.newest', { at: Date.now(), v });
  }
  const [a, b] = [v, version].map((x) => x.split('.').map(Number));
  for (let i = 0; i < 3 && v; i++) if (a[i] !== b[i]) return a[i] > b[i] ? v : '';
  return '';
}

export interface Start { mode: 'tui' | 'link' | 'logout' | 'job'; job?: Job; line?: string; name: string; version: string; ask: (q: string) => Promise<string> }

/** Returns the exit code. An error carries its own in `exit`. */
export const app = (s: Start): Promise<number> => work(s).catch((e) => { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { exit: codeOf(e) }); });

async function work(s: Start): Promise<number> {
  const dir = store().dir;
  const seen = watchHistory();
  if (s.mode === 'job') {
    await start(true);
    if (engine.suspended) throw new Error('This account is suspended.');
    if (!linked()) { process.stderr.write('This computer is not linked to an account. Run: capetown link\n'); return 3; }
    // Told to end while a message waits: it is taken back, or the next command would send it.
    for (const [sig, n] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]] as const) process.on(sig, () => void takeBackAll().catch(() => {}).then(() => process.exit(128 + n)));
    const text = await run(s.job!);
    if (text) out('json' in s.job! && s.job.json ? text : clean(text, true));
    await idle();
    return 0;
  }
  await start(false);
  if (s.mode === 'logout') {
    if (!engine.session) { out('This computer is not linked to an account.'); return 0; }
    await signOut('Signed out. The chats and keys on this computer are deleted.');
    return 0;
  }
  if (s.mode === 'link' && linked()) { out(`This computer is linked already, to ${clean(engine.session!.user.name)}. "capetown logout" ends that.`); return 1; }
  if (!linked()) {
    if (engine.suspended) throw new Error('This account is suspended.');
    if (!(engine.session?.approved ? await confirm(s.ask) : await link(s.name, s.ask))) return 1;
    if (s.mode === 'link') return 0;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('GateCape needs a terminal. For scripts see: capetown help');
  seen();
  const socket = listen(dir, async (j) => {
    for (const end = Date.now() + 30_000; engine.status !== 'online' && (j as Job)?.cmd === 'send';) { if (Date.now() > end) throw new Unreachable('Not sent: the server cannot be reached.'); await sleep(100); }
    return run(j as Job);
  }, codeOf);
  const why = await (s.line === undefined ? runTui(() => newer(s.version)) : runLines(s.line, () => newer(s.version)));
  socket.close();
  hooks.restart = () => {};
  if (why === 'signed-out') { out('This computer was removed from your account. The chats and keys on it are deleted.'); return 3; }
  if (why === 'suspended') { out('This account is suspended. GateCape on your phone says why and until when.'); return 1; }
  if (why === 'restart') { out('Your account needs a look in GateCape on another device. Then start this again.'); return 1; }
  return 0;
}
