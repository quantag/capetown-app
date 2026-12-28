// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// `capetown --line`: the messenger as plain lines, with no full screen. New messages are printed, and what is typed
// goes to the chat that the prompt names. That chat changes only when the person says so, never by itself.
import { randomUUID } from 'node:crypto';
import { clearScreenDown, createInterface, cursorTo, moveCursor } from 'node:readline';
import { chats, closedBecause, engine, expand, idle, readForSending, saveFile, sendFile, sleep, TEXT_MAX, titleOf, usernameOf, type Conversation, type Message } from './client';
import { describe, clock, shortTime } from './describe';
import { hooks, setVisible } from './env';
import { getMessage } from './replace/storage';
import { store } from './store';
import { clean, cut, wrap } from './text';
import { unreadOf } from '../../web/src/lib/engine';

const HELP = `What you type is sent to the chat named before the ">". Several pasted lines are one message; Enter sends it.
  /chats            your chats, with numbers (/chats all: also the archived ones)
  /to <number|name> write to this chat, and show its last messages
  /read [number]    the last messages of this chat (20)
  /file <path>      send a file
  /save             save the newest file of this chat
  /quit             end (also Ctrl+C or Ctrl+D)
A line that begins with // is sent with one /. New chats, replies and the rest: capetown, without --line.
What is printed stays in the terminal's history, also messages that are deleted or disappear later.`;

/**
 * Most terminals mark a pasted text when they are asked to (MARKS_ON), so it is known where it ends. For one that
 * does not, lines that come this close together are taken for pasted ones.
 */
const MARKS_ON = '\x1b[?2004h', MARKS_OFF = '\x1b[?2004l', PASTE_MS = 40;
const COMMAND = /^\/(chats|to|read|file|save|help|quit|exit)(\s|$)/;

export async function runLines(first: string, newer: () => Promise<string>): Promise<string> {
  let ended!: (why: string) => void;
  const end = new Promise<string>((r) => (ended = r));
  let to: string | null = null;
  let numbered: string[] = [];
  const mine = new Set<string>(), waiting = new Set<string>(), asked = new Set<string>();
  const known = new Set(store().messageIds());
  let arrived: string[] = [], began = false;

  const tty = process.env.TERM !== 'dumb';
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: tty, historySize: 200 });
  const conv = () => (to ? engine.conversations.get(to) : undefined);
  const prompt = () => { const c = conv(); rl.setPrompt(`${c ? cut(titleOf(c), 24) : ''}> `); };
  let closed = false;

  /**
   * Prints above the line that is being typed. Each entry begins at the edge and goes on `indent` further in, also
   * where the window ends: no message can draw a line that looks like one from somebody else.
   */
  const print = (text: string | string[], indent = 0) => {
    if (closed) return;
    const w = Math.max(20, (process.stdout.columns || 80) - 1);
    const rows = [text].flat().flatMap((x) => wrap(clean(x, true), w - indent).map((r, k) => (k ? ' '.repeat(indent) : '') + r));
    if (tty) { moveCursor(process.stdout, 0, -rl.getCursorPos().rows); cursorTo(process.stdout, 0); clearScreenDown(process.stdout); }
    // Wrapping by the terminal is off meanwhile: it may count the width of an emoji differently.
    process.stdout.write(tty ? `\x1b[?7l${rows.join('\n')}\n\x1b[?7h` : `${rows.join('\n')}\n`);
    prompt(); rl.prompt(true);
  };
  const fail = (e: unknown) => print((e as Error)?.message ?? String(e));
  /** `from`: the chat, when it is not the one being written to. The sender always stands there too: titles are free. */
  const row = (m: Message, from?: Conversation) => {
    const who = m.type === 'system' ? '' : m.mine ? 'You: ' : `${clean(engine.nameOf(m.from))}: `;
    return `${clock(m.at)} ${from ? `[${titleOf(from)}] ` : ''}${who}${m.type === 'system' ? clean(m.text) : describe(m)}`;
  };

  // ---------- what comes in ----------
  // By what is newly stored, not by time: the clocks of two computers differ. Old messages that another device of
  // mine hands over are not news.
  hooks.stored = (id) => {
    if (known.has(id)) return;
    known.add(id);
    if (mine.has(id) || !began || engine['takingHistory']) return;
    arrived.push(id); changed();
  };
  async function news() {
    for (const id of [...waiting]) {
      const m = await getMessage<Message>(id);
      if (m && (m as { pending?: boolean }).pending) continue;
      waiting.delete(id);
      if (m?.failed) print(`Not sent, the server refused it: ${cut(clean(m.text), 60)}`);
    }
    const came = arrived; arrived = [];
    for (const id of came) {
      const m = await getMessage<Message>(id), c = m && engine.conversations.get(engine.homeOf(m.conv));
      if (!m || !c || c.hidden || (m.type === 'system' && c.request)) continue;
      if (c.request) {
        if (!asked.has(c.id)) { asked.add(c.id); print(`${titleOf(c)} wants to write to you. Accept or decline it in "capetown" without --line, or on your phone.`); }
        continue;
      }
      if (!m.mine && m.type !== 'system' && !c.archived) process.stdout.write('\x07');
      print(row(m, c.id === to ? undefined : c), 6);
    }
  }
  let soon: ReturnType<typeof setTimeout> | undefined, busy = false, again = false;
  const changed = () => {
    if (!engine.session) return ended('signed-out');
    if (engine.suspended) return ended('suspended');
    soon ??= setTimeout(async () => {
      soon = undefined;
      if (busy) { again = true; return; }
      busy = true;
      try { do { again = false; await news(); } while (again); } catch (e) { console.error(e); } finally { busy = false; }
    }, 40);
  };

  // ---------- commands ----------
  /** Only a person who has just pressed Enter is surely looking: then, and not before, the chat counts as read. */
  const seen = () => { const c = conv(); if (c && !c.request) engine.markRead(c.id).catch(() => {}); };
  const last = async (n: number) => {
    const c = conv();
    if (!c) return print('Choose a chat first: /chats, then /to 1');
    const list = (await engine.messages(c.id)).slice(-n);
    if (c.id === to) arrived = arrived.filter((id) => !list.some((m) => m.id === id));
    print(list.length ? list.map((m) => `${shortTime(m.at) === clock(m.at) ? '' : `${shortTime(m.at)} `}${row(m)}`) : 'No messages here yet.', 6);
    seen();
  };
  function list(all: boolean) {
    const l = chats(all);
    numbered = l.map((c) => c.id);
    print(l.length ? l.map((c, i) => `${String(i + 1).padStart(3)}  ${titleOf(c)}${usernameOf(c) ? ` (@${clean(usernameOf(c))})` : ''}${c.request ? '  wants to write to you' : unreadOf(c) ? `  ${unreadOf(c)} new` : ''}`) : 'No chats yet.', 5);
  }
  /** False, and the lines typed after it are dropped, when no chat was chosen: they were meant for another one. */
  async function go(what: string): Promise<boolean> {
    if (await choose(what)) return true;
    round++;
    const n = queued; queued = 0;
    if (n) print(`${n === 1 ? 'The line' : `The ${n} lines`} typed after that ${n === 1 ? 'was' : 'were'} not sent.`);
    return false;
  }
  async function choose(what: string): Promise<boolean> {
    const all = chats(true).filter((c) => !c.request), low = what.toLowerCase().replace(/^@/, '');
    const no = (t: string | string[]) => { print(t); return false; };
    if (!what) return no('Which chat? /to 1, or /to and a part of its name');
    const number = /^\d{1,4}$/.test(what), byNumber = number ? numbered[Number(what) - 1] : undefined;
    if (number && !byNumber) return no(`There is no number ${what} in the list. /chats shows it.`);
    const names = (c: Conversation) => [c.id, titleOf(c).toLowerCase(), usernameOf(c)?.toLowerCase() ?? ''];
    let hits = all.filter((c) => c.id === byNumber);
    if (!number && !hits.length) hits = all.filter((c) => names(c).includes(low));
    if (!number && !hits.length) hits = all.filter((c) => names(c).slice(1).some((n) => n.includes(low)));
    if (!hits.length) return no(`There is no chat "${clean(what)}". /chats lists them.`);
    if (hits.length > 1) return no(['Which one?', ...hits.slice(0, 20).map((c) => `  ${titleOf(c)}${usernameOf(c) ? ` (@${clean(usernameOf(c))})` : ''}`), 'Use its number from /chats.']);
    to = hits[0].id;
    engine.reconcile(to).catch((e) => console.warn(e));
    await last(10);
    // People choose their own names: the username says who it really is.
    const c = hits[0], name = usernameOf(c);
    print(`Writing to ${titleOf(c)}${name ? ` (@${clean(name)})` : c.kind === 'group' && !c.saved ? `, ${c.isChannel ? 'a channel' : `a group of ${c.userIds.length}`}` : ''}.`);
    return true;
  }
  async function send(text: string) {
    const c = conv();
    if (!c) return print('Not sent. Choose a chat first: /chats, then /to 1');
    const why = closedBecause(c);
    if (why) return print(`Not sent. ${why}`);
    if (text.length > TEXT_MAX) return print(`Not sent. The text is longer than ${TEXT_MAX} characters; send it as a file.`);
    const id = randomUUID();
    mine.add(id); waiting.add(id);
    if (engine.status !== 'online') print('No connection. The message waits and goes out when it is back.');
    try { await engine['sendStored'](c.id, { t: 'text', id, at: Date.now(), text }); } catch (e) { waiting.delete(id); print(`Not sent. ${(e as Error).message}`); }
  }
  async function command(line: string): Promise<unknown> {
    const [, name, rest] = /^\/(\S*)\s*(.*)$/s.exec(line)!, c = conv();
    switch (name) {
      case 'chats': return list(rest === 'all');
      case 'to': return go(rest.trim());
      case 'read': return last(Math.max(1, Math.min(1000, Number(rest) || 20)));
      case 'help': { const l = HELP.split('\n'); print(l[0]); print(l.slice(1, -2), 20); return print(l.slice(-2)); }
      case 'quit': case 'exit': return ended('');
      case 'file': {
        if (!c) return print('Choose a chat first: /chats, then /to 1');
        const why = closedBecause(c);
        if (why) return print(`Not sent. ${why}`);
        if (!rest) return print('Which file? /file ~/photo.jpg');
        const f = readForSending(expand(rest.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/\\(.)/g, '$1')));
        print(`Sending ${f.name}...`);
        return sendFile(c.id, f.name, f.data).then(() => print(`Sent ${f.name} to ${titleOf(c)}.`));
      }
      case 'save': {
        if (!c) return print('Choose a chat first: /chats, then /to 1');
        const m = (await engine.messages(c.id)).filter((x) => x.file && !x.once).at(-1);
        return m ? print(`Saved: ${await saveFile(m)}`) : print('There is no file in this chat.');
      }
      default: return print(`/${name} is not a command; /help lists them. To send this line, begin it with //.`);
    }
  }

  // One after the other, in the order they were typed.
  let turn: Promise<unknown> = Promise.resolve(), queued = 0, round = 0;
  function enter(text: string, pasted = false) {
    seen();
    text = text.trim();
    if (!text) return;
    const now = round;
    queued++;
    turn = turn.then(() => {
      if (now !== round) return;
      queued--;
      return !pasted && text.startsWith('/') && !text.startsWith('//') ? command(text) : send(pasted ? text : text.replace(/^\/\//, '/'));
    }).catch(fail);
  }
  // Between the marks of a paste nothing is sent or run. It goes out as one message at the next Enter.
  let marks = false, pasting = false, pasted: string[] = [];
  const onKey = (_: unknown, k?: { name?: string }) => {
    if (k?.name === 'paste-start') marks = pasting = true;
    else if (k?.name === 'paste-end') {
      pasting = false;
      if (pasted.length) setImmediate(() => print(`${pasted.length + (rl.line ? 1 : 0)} lines pasted. Enter sends them as one message, Esc drops them.`));
    } else if (k?.name === 'escape' && pasted.length && !pasting) { pasted = []; rl.write(null, { ctrl: true, name: 'e' }); rl.write(null, { ctrl: true, name: 'u' }); setImmediate(() => print('Dropped.')); }
  };
  if (tty) { process.stdin.on('keypress', onKey); process.stdout.write(MARKS_ON); }
  const marksOff = () => { if (tty) process.stdout.write(MARKS_OFF); };
  process.on('exit', marksOff);

  let lines: string[] = [], paste: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    const l = lines; lines = []; paste = undefined;
    if (l.length < 2) return enter(l[0] ?? '');
    if (l.some((x) => COMMAND.test(x.trim()))) return print('Several lines came at once and one of them is a command. Nothing was sent or done.');
    enter(l.join('\n'), true);
  };
  rl.on('line', (l) => {
    if (pasting) pasted.push(l);
    else if (pasted.length) { const all = [...pasted, l].join('\n'); pasted = []; enter(all, true); }
    else if (marks) enter(l);
    else { lines.push(l); clearTimeout(paste); paste = setTimeout(flush, PASTE_MS); }
    prompt(); rl.prompt();
  });
  rl.on('SIGINT', () => ended(''));
  rl.on('close', () => { closed = true; if (paste) { clearTimeout(paste); flush(); } ended(''); });
  hooks.restart = () => ended(engine.session ? 'restart' : 'signed-out');
  for (const s of ['SIGTERM', 'SIGHUP', 'SIGINT'] as const) process.on(s, () => ended(''));
  setVisible(false);

  // ---------- start ----------
  print('Connecting...');
  for (const until = Date.now() + 10_000; engine.session && !engine.suspended && !(engine.status === 'online' && engine['caughtUp']) && Date.now() < until;) await sleep(50);
  began = true;
  const off = engine.subscribe(changed);
  engine.onSchedReminder((r) => print(r.kind === 'now' ? 'A scheduled call starts now. Join it in the app.' : 'A scheduled call starts in 10 minutes.'));
  if (engine.session && !engine.suspended) {
    if (engine.status !== 'online') print('No connection yet. New messages appear when it is back.');
    if (first) await go(first).catch(fail); else { list(false); print('/to 1 opens a chat, /help shows the rest.'); }
    newer().then((v) => { if (v) print(`Version ${v} is out: gatecape.com/terminal`); }, () => {});
  }
  let why = '';
  try {
    if (!engine.session) why = 'signed-out'; else if (engine.suspended) why = 'suspended'; else why = await end;
    // What was typed just before the end still goes out, if the server answers.
    if (!why) await Promise.race([turn, sleep(5000)]);
  } finally { off(); clearTimeout(soon); hooks.restart = hooks.stored = () => {}; closed = true; process.stdin.off('keypress', onKey); rl.close(); process.off('exit', marksOff); marksOff(); process.stdout.write('\n'); }
  if (engine.session) await Promise.race([idle(), sleep(5000)]);
  return why;
}
