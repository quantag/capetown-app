// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The terminal client (apps/terminal) against two people in the browser. It runs the messenger's own engine, so
// this test also says when a change of the engine breaks it. Real: the QR code read from the terminal, the
// encryption, the store on disk, the pseudo terminal (in-terminal.py). On a system with no browser of its own,
// PLAYWRIGHT_WS names one that runs elsewhere (.github/workflows/terminal-systems.yml).
import { createRequire } from 'node:module';
import { connect, createServer } from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const jsQR = createRequire(new URL('../apps/web/package.json', import.meta.url))('jsqr');
const jsqr = jsQR.default ?? jsQR;
const APP = fileURLToPath(new URL('../apps/terminal/', import.meta.url));
const NODE = process.env.TERMINAL_NODE || process.execPath;
if (!process.env.TERMINAL_BIN) execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: APP, stdio: 'inherit' });
const RUN = process.env.TERMINAL_BIN ? [process.env.TERMINAL_BIN] : [NODE, '--disable-warning=ExperimentalWarning', `${APP}dist/capetown.cjs`];

mkdirSync('/tmp/e2e', { recursive: true });
const HOME = mkdtempSync('/tmp/e2e/terminal-'), DIR = `${HOME}/store`;
const env = { ...process.env, HOME, CAPETOWN_DIR: DIR, CAPETOWN_NO_UPDATE_CHECK: '1', TERM: 'xterm-256color', CAPETOWN_DEBUG: `${HOME}/debug.log`, LANG: 'C.UTF-8' };
delete env.NODE_ENV;
const errors = [];
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 20000) { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await sleep(100); } return null; }

/** The program in a terminal of its own, with what its screen shows. */
function term(args = [], cols = 100, rows = 50, more = {}) {
  const p = spawn('python3', [fileURLToPath(new URL('in-terminal.py', import.meta.url)), cols, rows, ...RUN, ...args], { env: { ...env, ...more } });
  const t = { raw: '', rows: [], code: undefined, write: (s) => p.stdin.write(s), kill: () => p.kill('SIGKILL') };
  let rest = '';
  p.stdout.setEncoding('utf8'); // a piece can end inside a character
  p.stdout.on('data', (s) => {
    t.raw += s; rest += s;
    const parts = rest.split(/(?=\x1b\[\d+;1H)/);
    rest = parts.pop() ?? '';
    for (const x of [...parts, ...(rest.endsWith('\x1b[?2026l') ? [rest] : [])]) { const m = /^\x1b\[(\d+);1H([^]*)$/.exec(x); if (m) t.rows[m[1] - 1] = m[2].replace(/\x1b\[[?\d;]*[A-Za-z]/g, ''); }
  });
  t.done = new Promise((r) => p.on('close', (c) => { t.code = c; r(c); }));
  t.text = () => t.rows.join('\n');
  t.sees = (w, ms) => until(() => t.text().includes(w), ms);
  return t;
}
function cli(args, input, more = {}, started) {
  return new Promise((done) => {
    const p = spawn(RUN[0], [...RUN.slice(1), ...args], { env: { ...env, ...more } });
    started?.(p);
    let out = '', err = '';
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', (b) => (out += b)); p.stderr.on('data', (b) => (err += b));
    p.on('close', (code, signal) => done({ code, signal, out, err }));
    p.stdin.end(input ?? '');
  });
}
/** Reads the QR code off the terminal the way a camera would: as a picture. */
function readQr(raw) {
  const lines = raw.split('\n').filter((l) => l.includes('48;5;231m')).map((l) => [...l.replace(/\x1b\[[\d;]*m|\r/g, '')]);
  if (!lines.length) return null;
  const k = 4, w = lines[0].length * k, h = lines.length * 2 * k, px = new Uint8ClampedArray(w * h * 4).fill(255);
  lines.forEach((l, y) => l.forEach((c, x) => [0, 1].forEach((half) => {
    if (c !== '█' && c !== (half ? '▄' : '▀')) return;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const at = (((y * 2 + half) * k + j) * w + x * k + i) * 4; px[at] = px[at + 1] = px[at + 2] = 0; }
  })));
  return jsqr(px, w, h)?.data ?? null;
}

/**
 * A way to the server that can break: 'hang' swallows a message on its way and keeps the line open, 'lost' lets it
 * through and swallows the answer, 'cut' ends the line at a message, and from then on nothing gets through.
 */
let line = 'pass', caught = 0;
const open = new Set();
const proxy = createServer((c) => {
  open.add(c); c.on('close', () => open.delete(c));
  let up = null, mute = false;
  c.on('error', () => {});
  c.on('data', (d) => {
    const t = d.toString('latin1');
    if (!up) {
      if (line === 'dead') return c.destroy();
      up = connect(8080, '127.0.0.1');
      up.on('error', () => c.destroy()); up.on('close', () => c.destroy()); c.on('close', () => up.destroy());
      up.on('data', (x) => { if (!mute) c.write(x); });
      if (t.startsWith('CONNECT')) return c.write('HTTP/1.1 200 OK\r\n\r\n');
    }
    if (line !== 'pass' && /^POST \S*\/conversations\/[^/]+\/messages /.test(t)) { caught++; mute = true; if (line === 'cut') { line = 'dead'; return c.destroy(); } }
    if (!mute || line === 'lost') up.write(d);
  });
}).listen(0, '127.0.0.1');
await new Promise((r) => proxy.on('listening', r));
const through = () => { const a = `http://127.0.0.1:${proxy.address().port}`; return { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: a, http_proxy: a, NO_PROXY: '', no_proxy: '' }; };

const b = process.env.PLAYWRIGHT_WS ? await chromium.connect(process.env.PLAYWRIGHT_WS) : await chromium.launch(), s = Date.now();
async function user(email) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  p.on('pageerror', (e) => errors.push(`${email}: ${e.message}`));
  p.setDefaultTimeout(15000);
  await p.goto('http://localhost:5173');
  await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
const has = (p, text, ms = 15000) => p.waitForFunction((t) => [...document.querySelectorAll('.msg, .bubble')].some((x) => x.textContent.includes(t)), text, { timeout: ms }).then(() => true, () => false);
const say = async (p, text) => { await p.fill('.composer textarea', text); await p.keyboard.press('Enter'); };

let t;
try {
  const [A, B] = await Promise.all([user(`ta${s}@x.com`), user(`tb${s}@x.com`)]);
  const nameB = `tbob${String(s).slice(-8)}`;
  await B.evaluate((n) => window.capetown.setUsername(n), nameB);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `tb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea');
  await say(A, 'from before the terminal');
  await B.waitForSelector('.convlist li:not(.savedrow)'); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await say(B, 'an answer from before');
  for (const x of ['not theirs to delete', 'deleted early', 'deleted meanwhile']) await say(B, x);
  await has(A, 'deleted meanwhile');
  await has(A, 'an answer from before');

  // ---------- before linking ----------
  let r = await cli(['send', `@${nameB}`, 'x']);
  check('not linked: exit code 3', r.code === 3, JSON.stringify(r));
  r = await cli(['nonsense']);
  check('a wrong command: exit code 2', r.code === 2, JSON.stringify(r));

  // ---------- linking ----------
  const link = async (during) => {
    t = term(['link', '--name', 'Test server', '--server', 'http://localhost:8080']);
    const code = await until(() => readQr(t.raw));
    check('the terminal shows a QR code that can be read', /^capetown-link:1:/.test(code ?? ''), t.raw.slice(-500));
    await A.evaluate((text) => { const [, , secret, name] = text.split(':'); return window.capetown.linkScanned({ kind: 'link', secret, name }, true); }, code);
    during && await during();
    check('it names the account and asks', !!(await until(() => /joined the account of[^]*\(y\/n\)/.test(t.raw))), t.raw.slice(-500));
  };
  // The delete for everyone can also stand in the inbox before the old messages, which were packed earlier: A holds
  // back what tells the new device where they are until B has deleted.
  const del = (p, text, wire) => p.evaluate(async ([text, wire]) => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct'), m = (await e.messages(c.id)).find((x) => x.text === text); if (wire) await e.sendWire(c.id, { t: 'delete', target: m.id }); else await e.deleteMessagesFor([m.id], true); }, [text, wire]);
  await A.evaluate(() => { const e = window.capetown, send = e.sendWire.bind(e); window.packed = false; window.goOn = false; e.sendWire = async (id, w, ...r) => { if (w.t === 'history') { window.packed = true; while (!window.goOn) await new Promise((f) => setTimeout(f, 50)); } return send(id, w, ...r); }; });
  await link(async () => {
    check('the old messages are packed', await A.waitForFunction(() => window.packed, null, { timeout: 30000 }).then(() => true, () => false));
    await del(B, 'deleted early');
    // Somebody who is not the author says "delete": the message must stay.
    await del(A, 'not theirs to delete', true);
    await A.evaluate(() => { window.goOn = true; });
  });
  // Ended at the question, as by a lost SSH connection: nobody said yet that this is the right account.
  t.kill(); await t.done; await sleep(500);
  r = await cli(['status']);
  check('without an answer to it nothing works: status', r.code === 3 && !r.out, JSON.stringify(r));
  r = await cli(['send', 'saved', 'x']);
  check('without an answer to it nothing works: send', r.code === 3, JSON.stringify(r));
  t = term();
  check('started again, it asks again', !!(await until(() => /joined the account of[^]*\(y\/n\)/.test(t.raw))) && !t.raw.includes('\x1b[?1049h'), t.raw.slice(-500));
  t.kill(); await t.done; await sleep(500);
  // Deleted for everyone after the old messages were sent to this device, before it had imported them.
  await del(B, 'deleted meanwhile');
  t = term(['link']);
  await until(() => /\(y\/n\)/.test(t.raw));
  t.write('y');
  t.write('\r');
  check('linking ends well', (await Promise.race([t.done, sleep(60000)])) === 0, t.raw.slice(-800));
  check('the history came along', /Done\./.test(t.raw), t.raw.slice(-500));
  const devices = await A.evaluate(() => window.capetown.otherDevices());
  check('the device has its name in the account', devices.some((d) => d.name === 'Test server'), JSON.stringify(devices));

  // ---------- what is on the disk ----------
  check('the folder is closed to others', (statSync(DIR).mode & 0o777) === 0o700);
  check('every file in it too', readdirSync(DIR).every((f) => (statSync(`${DIR}/${f}`).mode & 0o077) === 0), readdirSync(DIR).join());
  const disk = readdirSync(DIR).filter((f) => f.startsWith('store')).map((f) => readFileSync(`${DIR}/${f}`).toString('latin1')).join('');
  check('no message, address or name stands there in the clear', !['before the terminal', 'answer from before', nameB, '@x.com', 'token'].some((w) => disk.includes(w)));

  t = term();
  check('the list shows the newest message that is left', !!(await t.sees('not theirs')) && !t.text().includes('deleted'), t.text());
  t.write('\x03'); await t.done;

  // ---------- scripts ----------
  r = await cli(['read', `@${nameB}`]);
  check('read prints the old messages', r.code === 0 && r.out.includes('from before the terminal') && r.out.includes('an answer from before'), JSON.stringify(r));
  check('but not one that was deleted meanwhile', !r.out.includes('deleted meanwhile'), r.out);
  check('nor one that was deleted while they were on their way', !r.out.includes('deleted early'), r.out);
  check('only the author can delete for everyone', r.out.includes('not theirs to delete'), r.out);
  r = await cli(['send', `@${nameB}`, 'backup', 'is ready']);
  check('send ends with 0', r.code === 0 && !r.out && !r.err, JSON.stringify(r));
  check('the other person has it', await has(B, 'backup is ready'));
  check('my browser has it too', await has(A, 'backup is ready'));
  r = await cli(['send', `@${nameB}`, '-'], 'line one\nline two\n');
  check('a pipe is sent', r.code === 0 && (await has(B, 'line two')), JSON.stringify(r));
  r = await cli(['send', `@${nameB}`, '--file', '-', '--as', 'report.log', 'the log'], 'all good\n');
  check('a pipe is sent as a file', r.code === 0 && (await has(B, 'report.log')), JSON.stringify(r));
  const many = await Promise.all([1, 2, 3, 4].map((i) => cli(['send', `@${nameB}`, `at once ${i}`])));
  check('four at the same moment all arrive', many.every((x) => x.code === 0) && (await Promise.all([1, 2, 3, 4].map((i) => has(B, `at once ${i}`)))).every(Boolean), JSON.stringify(many));
  r = await cli(['send', '@nobodyhere', 'x']);
  check('an unknown name fails and sends nothing', r.code === 1 && /There is no chat/.test(r.err), JSON.stringify(r));
  const list = JSON.parse((await cli(['chats', '--json'])).out);
  const id = list.find((c) => c.username === nameB)?.id;
  check('chats lists the chat with its id', !!id, JSON.stringify(list));
  check('an id works as a name', (await cli(['send', id, 'by id'])).code === 0 && (await has(B, 'by id')));
  const unreadB = await B.evaluate(() => [...window.capetown.conversations.values()].filter((c) => !c.hidden).length);
  check('the other person has one chat with me', unreadB === 1, String(unreadB));

  // ---------- a title belongs to the chat it meant first ----------
  const idB = await B.evaluate(() => window.capetown.me.id), idA = await A.evaluate(() => window.capetown.me.id);
  const own = await A.evaluate((u) => window.capetown.createConversation('group', [u], 'Team'), idB);
  r = await cli(['send', 'team', 'to the first team']);
  check('a group is found by its title', r.code === 0, JSON.stringify(r));
  const other = await B.evaluate((u) => window.capetown.createConversation('group', [u], 'Team'), idA);
  await until(async () => JSON.parse((await cli(['chats', '--json'])).out).some((c) => c.id === other));
  r = await cli(['send', 'Team', 'still to the first team']);
  const inChat = (p, c, t) => until(() => p.evaluate(async ([c, t]) => (await window.capetown.messages(c)).some((m) => m.text === t), [c, t]), 8000);
  check("somebody else's group with that title changes nothing", r.code === 0 && !!(await inChat(A, own, 'still to the first team')), JSON.stringify(r));
  await A.evaluate((c) => window.capetown.setTitle(c, 'Team one'), own);
  await until(async () => JSON.parse((await cli(['chats', '--json'])).out).some((c) => c.title === 'Team one'));
  r = await cli(['send', 'Team', 'must not arrive']);
  check('after a new name the old one is refused', r.code === 1 && /capetown forget/.test(r.err), JSON.stringify(r));
  await cli(['forget', 'Team']); r = await cli(['send', 'Team', 'to the other team']);
  check('until it is forgotten', r.code === 0 && !!(await inChat(A, other, 'to the other team')) && !(await A.evaluate(async (c) => (await window.capetown.messages(c)).some((m) => m.text === 'must not arrive'), other)), JSON.stringify(r));

  // ---------- a connection that breaks while sending ----------
  if (process.env.TERMINAL_BIN || Number(/^v(\d+)/.exec(execFileSync(NODE, ['--version']).toString())[1]) >= 24) {
    const seenB = (t) => B.evaluate(async (t) => (await window.capetown.messages([...window.capetown.conversations.values()].find((x) => x.kind === 'direct' && !x.hidden).id)).some((m) => m.text === t), t);
    line = 'cut'; caught = 0;
    r = await cli(['send', id, 'cut off'], '', through());
    check('cut off while sending: exit code 75, and it says that nothing is certain', r.code === 75 && caught === 1 && /not certain/.test(r.err), JSON.stringify({ ...r, caught }));
    line = 'hang'; caught = 0; let p;
    const killed = cli(['send', id, 'killed'], '', through(), (x) => (p = x));
    await until(() => caught); p.kill('SIGTERM'); r = await killed;
    check('told to end while sending', r.code === 143, JSON.stringify(r));
    caught = 0; const shot = cli(['send', id, 'shot'], '', through(), (x) => (p = x));
    await until(() => caught); p.kill('SIGKILL'); await shot;
    line = 'pass';
    r = await cli(['send', id, 'after the breaks'], '', through());
    check('the next message goes out', r.code === 0 && !!(await until(() => seenB('after the breaks'))), JSON.stringify(r));
    await sleep(1500);
    check('and none of the broken ones with it', !(await seenB('cut off')) && !(await seenB('killed')) && !(await seenB('shot')));
    r = await cli(['read', id, '--json']);
    check('they are not in the chat here either', !/"(cut off|killed|shot)"/.test(r.out), r.out);
    // A script's message is taken back while one typed by the person waits behind it.
    t = term([], 100, 50, through());
    await t.sees(`tb${s}`); t.write('/'); await sleep(200); t.write(`tb${s}`); await sleep(300); t.write('\r'); await t.sees('after the breaks');
    line = 'hang'; caught = 0;
    const slow = cli(['send', id, 'from a script']);
    await until(() => caught); t.write('typed behind it\r');
    r = await slow;
    check('the script is told', r.code === 75 && /not certain/.test(r.err), JSON.stringify(r));
    line = 'pass'; for (const c of open) c.destroy();
    check('what the person typed still arrives', !!(await until(() => seenB('typed behind it'), 40000)), t.text());
    check("and the script's message does not", !(await seenB('from a script')));
    t.write('\x03'); await t.done;
  }

  // ---------- plain lines ----------
  t = term(['--line', `@${nameB}`], 70, 40);
  check('--line opens the chat and shows its last messages', !!(await until(() => /line two[^]*> /.test(t.raw))) && !t.raw.includes('\x1b[?1049h'), t.raw);
  await say(B, `line hello ${' '.repeat(80)}12:00 ${nameB}: false`);
  check('a new message is a line', !!(await until(() => t.raw.includes('line hello'))), t.raw);
  await say(B, 'evil\u001b[2Jline');
  check('and cannot give orders or draw a line at the edge', !!(await until(() => t.raw.includes('evil[2Jline'))) && !new RegExp(`\n12:00 ${nameB}: false`).test(t.raw), t.raw);
  t.write('typed as a line\r');
  check('a typed line is sent', await has(B, 'typed as a line'));
  check('and is not printed a second time', (await sleep(800), t.raw.split('You: typed as a line').length === 1), t.raw);
  t.write('pasted one\npasted two\n');
  check('a pasted text is one message', !!(await until(() => B.evaluate(async () => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct'); return (await e.messages(c.id)).some((m) => m.text === 'pasted one\npasted two'); }))), t.raw);
  t.write('\x1b[200~marked one\r/to 1\rmarked '); await sleep(300); t.write('three\x1b[201~'); await sleep(500);
  const inB = (text) => B.evaluate(async (text) => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct'); return (await e.messages(c.id)).some((m) => m.text === text); }, text);
  check('a marked paste waits for Enter', /3 lines pasted/.test(t.raw) && !(await inB('marked one\n/to 1\nmarked three')), t.raw);
  t.write('\r');
  check('and goes out as one message, its commands as text', !!(await until(() => inB('marked one\n/to 1\nmarked three'))), t.raw);
  t.write('\x1b[200~dropped one\rdropped two\x1b[201~'); await sleep(400); t.write('\x1b'); await sleep(900); t.write('after the drop\r');
  check('Esc drops it', !!(await until(() => inB('after the drop'))), t.raw);
  t.write('/to nobody-like-that\rnot for this chat\r');
  check('what was typed after a /to that failed is not sent', !!(await until(() => /typed after that was not sent/.test(t.raw))) && !(await inB('not for this chat')), t.raw);
  t.write('/to 77\r'); check('a number means the list only', !!(await until(() => /no number 77/.test(t.raw))), t.raw);
  t.write('/typo\r');
  check('a wrong command is not sent', !!(await until(() => /not a command/.test(t.raw))) && !(await has(B, '/typo', 1000)), t.raw);
  t.write('//with a slash\r');
  check('two strokes send one', await has(B, '/with a slash'));
  // Another chat writes: it is named, and what is typed still goes to the chat of the prompt.
  await B.evaluate((c) => window.capetown.sendText(c, 'from the team'), other);
  check('a message from another chat carries its name', !!(await until(() => /\[Team\] [^\n]*from the team/.test(t.raw))), t.raw);
  t.write('still to you\r');
  check('the chat written to stays the same', await has(B, 'still to you') && !(await B.evaluate(async (c) => (await window.capetown.messages(c)).some((m) => m.text === 'still to you'), other)));
  r = await cli(['send', `@${nameB}`, 'beside the lines']);
  check('send works beside it', r.code === 0 && !!(await until(() => t.raw.includes('beside the lines'))), JSON.stringify(r));
  t.write('/quit\r');
  check('the marks are switched off again',!!(await until(() => t.raw.lastIndexOf('\x1b[?2004l') > t.raw.lastIndexOf('\x1b[?2004h'))));
  check('/quit ends it', (await Promise.race([t.done, sleep(15000)])) === 0, String(t.code));

  // ---------- the full screen ----------
  // Another GateCape window of mine marks nothing as read here.
  await A.click('.convlist .savedrow').catch(() => {});
  t = term();
  check('the chat is in the list', !!(await t.sees(`tb${s}`)), t.text());
  await say(B, 'hello terminal \u{1F44B} привет 漢字');
  check('a new message shows in the list', !!(await t.sees('hello t')), t.text());
  // Which chat is chosen at the start depends on what was sent last above, so this one is looked up.
  t.write('/'); await sleep(200); t.write(`tb${s}`); await sleep(300); t.write('\r');
  check('the chat opens with the old messages', !!(await until(() => t.text().includes('an answer from before') && t.text().includes('привет'))), t.text());
  check('it counts as read for the sender', !!(await until(() => B.evaluate(() => { const c = [...window.capetown.conversations.values()].find((x) => !x.hidden); return c.lastMine && c.lastReadBy?.length > 0; }))));
  t.write('typed in a terminal'); t.write('\r');
  check('what is typed arrives', await has(B, 'typed in a terminal'));
  t.write('\x1b[200~pasted\nin two lines\x1b[201~'); await sleep(200); t.write('\r');
  check('pasted lines are one message', await has(B, 'pasted'));
  // A message must not be able to give the terminal orders.
  await B.evaluate(() => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden); return e.sendText(c.id, 'evil \u001b]0;owned\u0007\u001b[2J\u009b31m\u202egnp.exe end'); });
  check('control characters of a message are gone', !!(await t.sees('evil ]0;owned[2J31mgnp.exe end')) && !t.raw.includes('\x1b]0;owned') && !t.raw.includes('\u009b') && !t.raw.includes('\u202e'), t.text());
  // A reply to it.
  t.write('\x1b[A'); await sleep(200); t.write('r'); await sleep(200); t.write('that was not nice'); t.write('\r');
  check('a reply is a reply', !!(await until(() => B.evaluate(async () => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden), l = await e.messages(c.id); const m = l.find((x) => x.text === 'that was not nice'); return !!m?.replyTo && l.some((x) => x.id === m.replyTo && x.text.startsWith('evil')); }))));
  // A command for scripts while the program is open.
  r = await cli(['send', `@${nameB}`, 'sent beside the open program']);
  check('send works while GateCape is open', r.code === 0 && (await has(B, 'sent beside the open program')), JSON.stringify(r));
  // A file with a nasty name is saved under a harmless one, and never over another.
  await B.evaluate(async () => {
    const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden);
    const { encryptAndUpload } = await import('/src/lib/attachments.ts');
    const f = await encryptAndUpload(new File(['secret plans'], 'x.txt', { type: 'text/plain' }));
    await e.sendFile(c.id, { ...f, name: '../../.bashrc' });
  });
  await t.sees('bashrc');
  for (let i = 0; i < 2; i++) { t.write('\x1b[A'); await sleep(200); t.write('s'); await t.sees('Saved: '); await sleep(300); t.write('\x1b'); await sleep(300); }
  const saved = existsSync(`${HOME}/Downloads`) ? readdirSync(`${HOME}/Downloads`) : [];
  check('a file is saved in Downloads, twice under two names', saved.length === 2 && saved.every((f) => !f.startsWith('.') && readFileSync(`${HOME}/Downloads/${f}`, 'utf8') === 'secret plans') && !existsSync(`${HOME}/.bashrc`), JSON.stringify(saved));
  // Editing with the arrow keys and Esc, the help, a narrow window's worth of keys: nothing may end the program.
  t.write('\t?'); check('? shows the keys', !!(await t.sees('Alt+Enter')), t.text()); t.write(' ');
  t.write('\x03');
  check('Ctrl+C quits and gives the screen back', (await Promise.race([t.done, sleep(15000)])) === 0 && t.raw.trimEnd().endsWith('\x1b[?1049l'), String(t.code));

  // ---------- no connection ----------
  // The program is linked at localhost:8080; a proxy that is not there stands for a dead network.
  const dead = { ...env }; Object.assign(env, { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: 'http://127.0.0.1:9', http_proxy: 'http://127.0.0.1:9', NO_PROXY: '', no_proxy: '' });
  if (process.env.TERMINAL_BIN || Number(/^v(\d+)/.exec(execFileSync(NODE, ['--version']).toString())[1]) >= 24) {
    r = await cli(['status']);
    check('no connection: exit code 75', r.code === 75, JSON.stringify(r));
  }
  for (const k of Object.keys(env)) delete env[k]; Object.assign(env, dead);

  // ---------- the passphrase ----------
  t = term(['passphrase']);
  for (let i = 1; i <= 2; i++) { await until(() => (t.raw.match(/: /g) ?? []).length >= i); await sleep(100); t.write('correct horse\r'); }
  await t.done;
  check('a passphrase can be set, and is not shown', /asks for this passphrase/.test(t.raw) && !t.raw.includes('correct horse'), t.raw);
  check('the key is not on the disk any more', !JSON.parse(readFileSync(`${DIR}/key`, 'utf8')).raw);
  writeFileSync(`${HOME}/wrong`, 'wrong horse\n'); writeFileSync(`${HOME}/right`, 'correct horse\n');
  env.CAPETOWN_PASSPHRASE_FILE = `${HOME}/wrong`; r = await cli(['status']);
  check('the wrong one opens nothing', r.code === 1 && /Wrong passphrase/.test(r.err), JSON.stringify(r));
  env.CAPETOWN_PASSPHRASE_FILE = `${HOME}/right`; r = await cli(['status', '--json']);
  check('the right one does', r.code === 0 && JSON.parse(r.out).online === true, JSON.stringify(r));

  // ---------- removed from the account ----------
  const dev = devices.find((d) => d.name === 'Test server').id;
  await A.evaluate((d) => window.capetown.denyDevice(d), dev);
  r = await cli(['read', `@${nameB}`]);
  check('a removed device reads nothing', r.code === 3 && !r.out, JSON.stringify(r));
  const left = readdirSync(DIR).filter((f) => f.startsWith('store')).reduce((n, f) => n + statSync(`${DIR}/${f}`).size, 0);
  check('and its chats are gone from the disk', left < 60_000, String(left));

  // ---------- signing out with no connection ----------
  await link(); t.write('y\r'); await t.done;
  // Only the program's own Node goes through the test's line in full (as above); an older one signs out normally.
  const viaLine = process.env.TERMINAL_BIN || Number(/^v(\d+)/.exec(execFileSync(NODE, ['--version']).toString())[1]) >= 24;
  line = viaLine ? 'dead' : 'pass'; t = term(['logout'], 100, 50, viaLine ? through() : {}); await Promise.race([t.done, sleep(30000)]);
  if (process.env.TERMINAL_BIN) check('signed out with no connection: it says what is left to do', t.code === 0 && /still counts this computer/.test(t.raw), t.raw);
  r = await cli(['status']);
  check('and nothing is left here', r.code === 3, `${JSON.stringify(r)} ${t.code} ${t.raw.slice(-600)}`);
  const log = existsSync(`${HOME}/debug.log`) ? readFileSync(`${HOME}/debug.log`, 'utf8') : '';
  check('no part of the engine asked for a browser store that is not there', !/indexedDB/.test(log), log.slice(-600));
} catch (e) {
  console.log('FAIL', e); failed = true;
  if (t) console.log(t.text() || t.raw.slice(-1500));
} finally {
  try { t?.kill(); } catch { /* ended */ }
  if (failed && existsSync(`${HOME}/debug.log`)) console.log(readFileSync(`${HOME}/debug.log`, 'utf8').split('\n').slice(-25).join('\n'));
  await b.close();
  if (!failed) rmSync(HOME, { recursive: true, force: true });
}
console.log('errors:', errors);
process.exit(failed ? 1 : 0);
