// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The full-screen messenger: chats on the left, the open chat on the right, everything with the keyboard.
import { spawn } from 'node:child_process';
import { unreadOf } from '../../web/src/lib/engine';
import { chats, closedBecause, engine, expand, idle, readForSending, saveFile, sendFile, titleOf, usernameOf, type Conversation, type Message } from './client';
import { clock, describe, oneLine, shortTime, TODAY } from './describe';
import { hooks, setVisible, SYSTEM, VERSION } from './env';
import { Input } from './input';
import { Keys, type Key } from './keys';
import { render, Screen, type Bit, type Line } from './screen';
import { clean, cut, fill, width, wrap } from './text';

const HELP: [string, string][] = [
  ['↑ ↓, Enter', 'choose a chat and open it'],
  ['Tab', 'between the chats and the message field'],
  ['/', 'in the list: find a chat'],
  ['Enter', 'send'],
  ['Alt+Enter, Ctrl+J', 'new line'],
  ['PgUp, PgDn', 'scroll the chat'],
  ['↑ in an empty field', 'choose a message, then:'],
  ['   r', 'reply'],
  ['   s', 'save its file'],
  ['   e', 'edit (your own)'],
  ['   d', 'delete'],
  ['   +', 'react'],
  ['   y', 'copy its text'],
  ['Ctrl+O', 'send a file'],
  ['Ctrl+N', 'new chat or group'],
  ['Ctrl+F', 'search this chat'],
  ['Ctrl+G', 'close a notice'],
  ['Esc', 'back'],
  ['Ctrl+C', 'quit'],
];
const EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

interface Row { line: Line; id?: string }
interface Ask { label: string; input: Input; done: (t: string) => void }
interface Choice { label: string; keys: Record<string, () => void> }

export async function runTui(newer: () => Promise<string>): Promise<string> {
  const screen = new Screen();
  let ended!: (why: string) => void;
  const end = new Promise<string>((r) => (ended = r));

  let focus: 'list' | 'chat' | 'pick' = 'list';
  let open: string | null = null;
  let selected: string | null = null;
  let filter: Input | null = null;
  let picked: string | null = null;
  let messages: Message[] = [];
  let loadedFor = '', loadedVersion = -1;
  let up = 0;                 // rows scrolled up from the newest
  let newFrom: string | null = null;
  let replyTo: Message | null = null, editing: Message | null = null;
  let ask: Ask | null = null, choice: Choice | null = null;
  let help = false;
  let said = '', saidTimer: ReturnType<typeof setTimeout> | undefined;
  let update = '';
  const drafts = new Map<string, Input>();
  let field = new Input();
  let lastTyping = 0;

  const say = (t: string, ms = 6000) => { said = clean(t); clearTimeout(saidTimer); saidTimer = setTimeout(() => { said = ''; draw(); }, ms); draw(); };
  const attempt = (p: Promise<unknown>, ok?: string) => { p.then(() => ok && say(ok), (e) => say(e?.message ?? String(e), 12_000)); };

  const listed = (): Conversation[] => {
    const q = filter?.text.trim().toLowerCase();
    if (!q) return chats();
    return chats(true).filter((c) => titleOf(c).toLowerCase().includes(q) || usernameOf(c)?.toLowerCase().includes(q.replace(/^@/, '')));
  };
  const conv = () => (open ? engine.conversations.get(open) : undefined);

  // ---------- opening and reading ----------
  async function load() {
    if (!open || (loadedFor === open && loadedVersion === engine.version)) return;
    const id = open, v = engine.version;
    const list = await engine.messages(id);
    if (id !== open) return;
    const c = conv();
    if (loadedFor !== id) {
      const others = list.filter((m) => !m.mine && m.type !== 'system');
      newFrom = c?.unread ? (others[Math.max(0, others.length - c.unread)]?.id ?? null) : null;
      up = 0;
    }
    messages = list; loadedFor = id; loadedVersion = v;
    if (picked && !messages.some((m) => m.id === picked)) { picked = messages.at(-1)?.id ?? null; if (!picked) focus = 'chat'; }
    if (replyTo && !messages.some((m) => m.id === replyTo!.id)) replyTo = null;
    readNow();
    draw();
  }
  function readNow() {
    const c = conv();
    if (c && !c.request && loadedFor === c.id && up === 0 && document.visibilityState === 'visible') engine.markRead(c.id).catch(() => {});
  }
  function openChat(id: string) {
    if (open !== id) {
      if (open) drafts.set(open, field);
      field = drafts.get(id) ?? new Input();
      replyTo = editing = null; picked = null; messages = [];
      open = selected = id;
      engine.setOpenConversation(id);
      engine.reconcile(id).catch((e) => console.warn(e));
      presence();
    }
    filter = null;
    focus = 'chat';
    void load();
    draw();
  }
  function closeChat() {
    if (open) drafts.set(open, field);
    open = null; loadedFor = ''; focus = 'list';
    engine.setOpenConversation(null);
  }
  const presence = () => {
    const c = conv();
    if (c && c.kind === 'direct' && document.visibilityState === 'visible') engine.refreshPresence(c.userIds.filter((u) => u !== engine.me?.id)).catch(() => {});
  };

  // ---------- doing things ----------
  function send() {
    const c = conv(), text = field.text.trim();
    if (!c || !text) return;
    const why = closedBecause(c);
    if (why) return say(why);
    const was = editing, answer = replyTo?.id;
    const back = field;
    field = new Input(); replyTo = editing = null; up = 0; newFrom = null;
    (was ? engine.editMessage(was.id, text) : engine.sendText(c.id, text, answer)).catch((e) => {
      if (open === c.id && !field.text) field = back; else drafts.set(c.id, back);
      say(e.message, 12_000);
    });
    draw();
  }
  function attach() {
    const c = conv();
    if (!c) return;
    const why = closedBecause(c);
    if (why) return say(why);
    question('File to send (path): ', (path) => {
      let f: ReturnType<typeof readForSending>;
      // Dragging a file into a terminal types its path in quotes or with backslashes.
      try { f = readForSending(expand(path.replace(/^(['"])(.*)\1$/, '$2').replace(/\\(.)/g, '$1'))); } catch (e) { return say((e as Error).message, 12_000); }
      const caption = field.text.trim();
      field = new Input();
      say(`Sending ${f.name}…`, 600_000);
      sendFile(c.id, f.name, f.data, caption, (p) => say(`Sending ${f.name}… ${Math.round(p * 100)}%`, 600_000)).then(() => say(`Sent ${f.name}`), (e) => { if (caption && !field.text) field = new Input(caption); say(e.message, 12_000); });
    });
  }
  function newChat() {
    question('Write to (@username or email; several for a group): ', (t) => {
      const names = t.split(/[\s,;]+/).filter(Boolean);
      if (!names.length) return;
      say('Looking…');
      Promise.all(names.map((n) => engine.lookupUser(n))).then((people) => {
        const ids = [...new Set(people.map((p) => p.id))].filter((id) => id !== engine.me?.id);
        if (!ids.length) return say('That is you.');
        const who = people.map((p) => clean(p.name)).join(', ');
        const go = (title?: string) => engine.createConversation(ids.length > 1 ? 'group' : 'direct', ids, title).then(openChat, (e) => say(e.message, 12_000));
        if (ids.length > 1) return question(`Name of the group with ${who}: `, (title) => void go(title));
        choose(`Write to ${who}? (y/n)`, { y: () => void go(), n: () => {} });
      }, (e) => say(e?.status === 404 ? 'Nobody was found under that name.' : e.message, 12_000));
    });
  }
  function find() {
    question('Search in this chat: ', (q) => {
      const low = q.toLowerCase();
      const hits = messages.filter((m) => !m.once && describe(m).toLowerCase().includes(low));
      if (!hits.length) return say('Nothing found.');
      picked = hits.at(-1)!.id; focus = 'pick';
      say(hits.length === 1 ? '1 message found' : `${hits.length} messages found, this is the newest. ↑ and ↓ go through the chat.`);
    });
  }
  const question = (label: string, done: (t: string) => void) => { ask = { label, input: new Input('', 1000), done }; choice = null; draw(); };
  const choose = (label: string, keys: Record<string, () => void>) => { choice = { label, keys }; ask = null; draw(); };

  // ---------- keys ----------
  function onKey(k: Key) {
    if ('focus' in k) { setVisible(k.focus); if (k.focus) { readNow(); presence(); } return draw(); }
    const name = 'key' in k ? k.key : '';
    if (name === 'ctrl+c') return ended('');
    if (name === 'ctrl+l') { screen.clear(); return draw(); }
    if (help) { help = false; return draw(); }
    if (choice) {
      const pressed = 'text' in k ? k.text.toLowerCase() : '';
      if (choice.keys[pressed]) { const f = choice.keys[pressed]; choice = null; f(); } else if (name === 'esc') choice = null;
      return draw();
    }
    if (ask) {
      if (name === 'esc') ask = null;
      else if (name === 'enter') { const a = ask, t = a.input.text.trim(); ask = null; if (t) a.done(t); }
      else ask.input.take(k, true);
      return draw();
    }
    const c = conv();
    if (name === 'ctrl+g') { const d = engine.addedDevices[0], n = engine.signInNotices[0]; if (d) engine.dismissAdded(d.id).catch(() => {}); else if (n) engine.dismissSignIn(n.id).catch(() => {}); return draw(); }
    if (name === 'ctrl+n') return newChat();
    if (name === 'pageup' || name === 'pagedown') { up = Math.max(0, up + (name === 'pageup' ? 1 : -1) * Math.max(1, screen.rows - 8)); draw(); return readNow(); }
    if (focus === 'list') listKey(k, name);
    else if (focus === 'pick') pickKey(k, name);
    else if (c) chatKey(k, name, c);
    draw();
  }
  function listKey(k: Key, name: string) {
    const all = listed(), i = all.findIndex((c) => c.id === selected);
    const go = (n: number) => { selected = all[Math.max(0, Math.min(all.length - 1, n))]?.id ?? null; };
    if (name === 'down') return go(i + 1);
    if (name === 'up') return go(i - 1);
    if (name === 'home' && !filter) return go(0);
    if (name === 'end' && !filter) return go(all.length - 1);
    if (name === 'enter' || (name === 'right' && !filter)) { const id = i >= 0 ? selected : all[0]?.id; if (id) openChat(id); return; }
    if (filter) {
      if (name === 'esc') filter = null;
      else if (filter.take(k, true)) selected = listed()[0]?.id ?? null;
      return;
    }
    if (name === 'tab' && open) { focus = 'chat'; return; }
    if (name === 'esc' && open) { closeChat(); return; }
    if (!('text' in k)) return;
    if (k.text === '/') filter = new Input('', 100);
    else if (k.text === '?') help = true;
    else if (k.text === 'j') go(i + 1);
    else if (k.text === 'k') go(i - 1);
    else if (k.text === 'n') newChat();
    else if (k.text === 'q') ended('');
  }
  function chatKey(k: Key, name: string, c: Conversation) {
    if (c.request) {
      const t = 'text' in k ? k.text.toLowerCase() : '';
      if (t === 'a') attempt(engine.acceptRequest(c.id));
      else if (t === 'd') attempt(engine.declineRequest(c.id, false).then(closeChat));
      else if (t === 'b') attempt(engine.declineRequest(c.id, true).then(closeChat));
      else if (name === 'esc' || name === 'tab') focus = 'list';
      return;
    }
    const changed = engine.blockedBy(c.id);
    if (name === 'ctrl+t' && changed) {
      if (!engine.canAcceptKey(changed.id)) return say('This key cannot be accepted here.');
      return choose(`Go on with the new key of ${clean(engine.nameOf(changed.id))}? Ask them first, on another way, if they really set up GateCape anew. (y/n)`, { y: () => attempt(engine.acceptKeyChange(changed.id)), n: () => {} });
    }
    if (name === 'tab' || name === 'backtab') { focus = 'list'; return; }
    if (name === 'esc') {
      if (replyTo || editing) { if (editing) field = new Input(); replyTo = editing = null; }
      else if (up) { up = 0; readNow(); }
      else focus = 'list';
      return;
    }
    if (name === 'enter') return send();
    if (name === 'alt+enter' || name === 'newline') return field.insert('\n');
    if (name === 'ctrl+o') return attach();
    if (name === 'ctrl+f') return find();
    if (name === 'up' && !field.text && messages.length) { focus = 'pick'; picked = messages.at(-1)!.id; return; }
    if (name === 'up' || name === 'down') { // between the lines of what is being written
      const w = chatWidth() - 2, l = field.layout(w), y = l.y + (name === 'up' ? -1 : 1);
      if (y >= 0 && y < l.rows.length) for (let n = 0; n < 5000; n++) { field.key(name === 'up' ? 'left' : 'right'); const at = field.layout(w); if (at.y === y && (name === 'up' ? at.x <= l.x : at.x >= Math.min(l.x, width(l.rows[y])))) break; if (at.y !== y && at.y !== l.y) break; }
      return;
    }
    if (field.take(k) && 'text' in k && !editing && Date.now() - lastTyping > 3000 && !closedBecause(c)) { lastTyping = Date.now(); engine.typingPing(c.id); }
  }
  function pickKey(k: Key, name: string) {
    const i = messages.findIndex((m) => m.id === picked), m = messages[i], c = conv();
    const leave = () => { focus = 'chat'; picked = null; };
    if (!m || !c || name === 'esc' || name === 'tab' || name === 'enter') return leave();
    if (name === 'up') { picked = messages[Math.max(0, i - 1)].id; return; }
    if (name === 'down') { if (i === messages.length - 1) { leave(); up = 0; } else picked = messages[i + 1].id; return; }
    if (name === 'home') { picked = messages[0].id; return; }
    if (name === 'end') { picked = messages.at(-1)!.id; return; }
    if (!('text' in k)) return;
    const real = m.type !== 'system' && m.type !== 'call';
    switch (k.text.toLowerCase()) {
      case 'r': if (real) { replyTo = m; editing = null; leave(); up = 0; } return;
      case 's':
        if (!m.file || m.once) return say(m.once ? 'View-once messages open on your phone or in the browser.' : 'This message has no file.');
        say(`Saving ${clean(m.file.name)}…`, 600_000);
        saveFile(m).then((p) => say(`Saved: ${p}`, 15_000), (e) => say(e.message, 12_000));
        return;
      case 'e':
        if (!m.mine || m.type !== 'text' || m.once || m.sched || m.todo || m.sticker || m.game || m.duel || m.race || m.loc || m.card) return say('Only your own text messages can be edited.');
        editing = m; replyTo = null; field = new Input(m.text ?? ''); leave(); up = 0; return;
      case 'd':
        return choose(m.mine && real ? 'Delete for (e)veryone, only on (m)y devices, or (n)ot at all?' : 'Delete on your devices? (m/n)', {
          m: () => attempt(engine.deleteMessageFor(m.id, false)), n: () => {}, ...(m.mine && real ? { e: () => attempt(engine.deleteMessageFor(m.id, true)) } : {}),
        });
      case '+': case '=': {
        if (!real) return;
        const keys: Record<string, () => void> = {};
        EMOJI.forEach((e, n) => { keys[String(n + 1)] = () => attempt(engine.react(c.id, m.id, e, !(m.reactions[e] ?? []).includes(engine.me!.id))); });
        return choose(`React: ${EMOJI.map((e, n) => `${n + 1} ${e}`).join('  ')}`, keys);
      }
      case 'y': {
        if (m.once) return;
        const text = clean(m.text ?? describe(m), true);
        // The Mac's own Terminal does not know the way below.
        if (SYSTEM === 'macOS' && !process.env.SSH_CONNECTION) {
          const p = spawn('/usr/bin/pbcopy', { stdio: ['pipe', 'ignore', 'ignore'], env: { LC_CTYPE: 'UTF-8' } });
          p.on('error', () => say('Could not copy.')); p.on('close', (code) => say(code ? 'Could not copy.' : 'Copied.'));
          p.stdin.on('error', () => {});
          p.stdin.end(text);
          return;
        }
        // Asks the terminal to put it on the clipboard; works over SSH in most of them.
        process.stdout.write(`\x1b]52;c;${Buffer.from(text).toString('base64')}\x07`);
        return say('Copied, if your terminal allows it.');
      }
    }
  }

  // ---------- drawing ----------
  const narrow = () => screen.cols < 72;
  const listWidth = () => (narrow() ? screen.cols : Math.max(26, Math.min(38, Math.floor(screen.cols * 0.3))));
  const chatWidth = () => (narrow() ? screen.cols : screen.cols - listWidth() - 1);

  function listRows(w: number, h: number): string[] {
    const all = listed(), out: string[] = [];
    if (filter) out.push(render([{ t: ' / ', s: 'accent' }, { t: filter.text }], w));
    const room = Math.floor((h - out.length) / 2), i = Math.max(0, all.findIndex((c) => c.id === selected));
    const from = Math.max(0, Math.min(i - Math.floor(room / 2), all.length - room));
    for (const c of all.slice(from, from + room)) {
      const sel = c.id === selected && (focus === 'list' || !narrow()), n = unreadOf(c);
      const time = shortTime(c.lastMsgAt ?? c.lastAt), badge = c.request ? ' new ' : c.unread ? ` ${c.unread > 99 ? '99+' : c.unread} ` : n ? ' • ' : '';
      const mark = c.isChannel ? '# ' : c.kind === 'group' && !c.saved ? '& ' : '';
      const base = sel ? (focus === 'list' ? 'sel' : 'pick') : undefined;
      const tw = Math.max(1, w - 3 - width(time));
      out.push(render([{ t: ' ' }, { t: fill(mark + titleOf(c), tw), s: base ?? (n ? 'bold' : undefined) }, { t: ' ' }, { t: time, s: base ?? 'dim' }, { t: ' ' }], w, base));
      const typing = engine.typing.get(c.id);
      const text = c.request ? 'wants to write to you' : typing && typing.until > Date.now() ? 'typing…' : clean(c.lastText ?? '');
      out.push(render([{ t: ' ' }, { t: fill(text, w - 2 - width(badge)), s: base ?? 'dim' }, { t: badge, s: badge ? 'badge' : base }, { t: ' ' }], w, base));
    }
    if (!all.length) out.push(render([{ t: filter ? ' Nothing found' : ' No chats yet. n starts one.', s: 'dim' }], w));
    while (out.length < h) out.push(render([], w));
    return out.slice(0, h);
  }

  function messageRows(w: number, c: Conversation): Row[] {
    const rows: Row[] = [], byId = new Map(messages.map((m) => [m.id, m]));
    let day = '', prev: Message | undefined;
    for (const m of messages) {
      const d = new Date(m.at).toDateString();
      if (d !== day) {
        day = d; prev = undefined;
        const label = TODAY(m.at) ? 'Today' : new Date(m.at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
        rows.push({ line: [] }, { line: [{ t: ' '.repeat(Math.max(0, (w - width(label)) >> 1)) + label, s: 'dim' }] });
      }
      if (m.id === newFrom) { rows.push({ line: [{ t: `── New messages ${'─'.repeat(Math.max(0, w - 18))}`, s: 'accent' }] }); prev = undefined; }
      if (m.type === 'system') { for (const l of wrap(clean(m.text ?? '', true), w - 4)) rows.push({ line: [{ t: `  ${l}`, s: 'dim' }], id: m.id }); prev = undefined; continue; }
      if (!prev || prev.from !== m.from || m.at - prev.at > 5 * 60_000) {
        const tick = !m.mine ? '' : m.pending ? ' …' : m.failed ? ' not sent' : m.readBy.some((u) => u !== engine.me?.id) ? ' ✓✓' : ' ✓';
        rows.push({ line: [] }, { line: [{ t: ` ${clean(engine.nameOf(m.from))} `, s: m.mine ? 'me' : 'name' }, { t: ` ${clock(m.at)}${tick}`, s: 'dim' }], id: m.id });
      }
      prev = m;
      if (m.fwdFrom) rows.push({ line: [{ t: `  Forwarded from ${clean(m.fwdFrom)}`, s: 'dim' }], id: m.id });
      if (m.replyTo) { const r = byId.get(m.replyTo); rows.push({ line: [{ t: cut(`  │ ${r ? `${clean(engine.nameOf(r.from))}: ${oneLine(r)}` : 'a message that is not here'}`, w - 1), s: 'accent' }], id: m.id }); }
      const body = wrap(describe(m), w - 3);
      body.forEach((l, i) => rows.push({ line: [{ t: `  ${l}`, ...(m.once || (m.type === 'file' && i === 0) || m.type === 'call' ? { s: 'accent' as const } : {}) }, ...(m.edited && i === body.length - 1 && width(l) < w - 12 ? [{ t: '  edited', s: 'dim' as const }] : [])], id: m.id }));
      const re = Object.entries(m.reactions).filter(([, u]) => u.length);
      if (re.length) rows.push({ line: [{ t: `  ${re.map(([e, u]) => `${clean(e)}${u.length > 1 ? ` ${u.length}` : ''}`).join('  ')}`, s: 'dim' }], id: m.id });
    }
    const t = engine.typing.get(c.id);
    if (t && t.until > Date.now() && t.userId !== engine.me?.id) rows.push({ line: [] }, { line: [{ t: ` ${clean(engine.nameOf(t.userId))} is typing…`, s: 'dim' }] });
    return rows;
  }

  function chatRows(w: number, h: number): { rows: string[]; cursor: { x: number; y: number } | null } {
    const c = conv();
    if (!c) {
      const text = ['', 'GateCape', '', 'Choose a chat with ↑ ↓ and Enter.', 'n: new chat    /: find    ?: all keys', ''];
      const top = Math.max(0, (h - text.length) >> 1);
      return { rows: Array.from({ length: h }, (_, i) => { const t = text[i - top] ?? ''; return render([{ t: ' '.repeat(Math.max(0, (w - width(t)) >> 1)) + t, s: i - top === 1 ? 'accent' : 'dim' }], w); }), cursor: null };
    }
    const other = c.kind === 'direct' ? c.userIds.find((u) => u !== engine.me?.id) : undefined;
    const about = c.isChannel ? 'channel' : c.saved ? 'only you' : c.kind === 'group' ? `${c.userIds.length} people` : other ? engine.statusOf(other) : '';
    const headRow = render([{ t: ` ${titleOf(c)}`, s: 'barbold' }, { t: about ? `  ${about}` : '', s: 'bar' }, { t: c.timer?.secs ? '  disappearing messages' : '', s: 'bar' }, { t: c.activeCall && Date.now() - c.activeCall.at < 45_000 ? '  incoming call: answer in the app' : '', s: 'barbold' }], w, 'bar');

    // Below: what stands above the field, and the field itself.
    const below: string[] = [], line = (b: Bit[], f?: 'bar') => below.push(render(b, w, f));
    let cursor: { x: number; y: number } | null = null;
    const why = closedBecause(c);
    if (c.request) {
      const who = clean(engine.nameOf(c.requestFrom ?? ''));
      for (const l of wrap(`${who} ${c.kind === 'group' ? 'added you to this group.' : 'wants to write to you.'} Until you accept, they do not learn that you have read anything.`, w - 2)) line([{ t: ` ${l}`, s: 'warn' }]);
      line([{ t: ' a: accept   d: decline   b: block', s: 'accent' }]);
    } else if (why) {
      for (const l of wrap(why, w - 2)) line([{ t: ` ${l}`, s: 'warn' }]);
      if (engine.blockedBy(c.id)) line([{ t: ' Ctrl+T: review the new key', s: 'accent' }]);
    } else {
      if (editing) line([{ t: ' Editing', s: 'accent' }, { t: '   Esc: leave it as it was', s: 'dim' }]);
      else if (replyTo) line([{ t: cut(` Reply to ${clean(engine.nameOf(replyTo.from))}: ${oneLine(replyTo)}`, w - 14), s: 'accent' }, { t: '   Esc: no', s: 'dim' }]);
      const l = field.layout(w - 3), most = Math.max(1, Math.min(8, Math.floor(h / 3))), from = Math.max(0, Math.min(l.y - most + 1 + (l.rows.length > l.y + 1 ? 1 : 0), l.rows.length - most));
      l.rows.slice(from, from + most).forEach((t, i) => {
        if (from + i === l.y && focus === 'chat') cursor = { x: 2 + l.x, y: below.length };
        line([{ t: i ? '  ' : '> ', s: focus === 'chat' ? 'accent' : 'dim' }, field.text ? { t } : { t: 'Message', s: 'dim' }]);
      });
    }
    below.unshift(render([{ t: '─'.repeat(w), s: 'dim' }], w));
    const room = Math.max(1, h - 1 - below.length), all = loadedFor === c.id ? messageRows(w, c) : [];
    if (focus === 'pick' && picked) { // keep the chosen message in sight
      const a = all.findIndex((r) => r.id === picked), b = all.findLastIndex((r) => r.id === picked), bottom = all.length - up;
      if (b >= bottom) up = all.length - b - 1; else if (a < bottom - room) up = Math.max(0, all.length - a - room);
    }
    up = Math.max(0, Math.min(up, all.length - room));
    const shown = all.slice(Math.max(0, all.length - up - room), all.length - up);
    const body = [...Array.from({ length: room - shown.length }, () => render([], w)), ...shown.map((r) => render(r.line, w, focus === 'pick' && r.id === picked ? 'pick' : undefined))];
    if (up && body.length) body[body.length - 1] = render([{ t: ' ↓ newer messages below (PgDn)', s: 'accent' }], w);
    const at = cursor as { x: number; y: number } | null;
    return { rows: [headRow, ...body, ...below], cursor: at && { x: at.x, y: at.y + 1 + body.length + 1 } };
  }

  function draw() {
    if (!engine.session) return;
    const W = screen.cols, H = screen.rows, total = chats().reduce((n, c) => n + unreadOf(c), 0);
    screen.title(total ? `(${total}) GateCape` : 'GateCape');
    // Notices that are about the account come first and stay until they are dealt with.
    const top: string[] = [], warn = (t: string) => { for (const l of wrap(t, W - 2)) top.push(render([{ t: ` ${l}`, s: 'warn' }], W)); };
    if (engine.resetPending) warn('Someone asked to replace all devices of your account. If it was not you, open GateCape on your phone and cancel it.');
    for (const d of engine.pendingDevices.slice(0, 1)) warn(`New sign-in on "${clean(d.name)}". Open GateCape on your phone to approve or refuse it.`);
    for (const d of engine.addedDevices.slice(0, 1)) warn(`"${clean(d.name)}" was added to your account on ${new Date(d.at).toLocaleDateString()}. Not you? Remove it in Settings, Devices, on your phone. Ctrl+G closes this.`);
    // One at a time, because Ctrl+G closes the one that is shown.
    if (!engine.addedDevices.length) for (const n of engine.signInNotices.slice(0, 1)) warn(`${clean(n.label)} was ${n.what} as a way to sign in to your account. Not you? Look at Settings, Sign-in Methods, on your phone. Ctrl+G closes this.`);
    const h = H - top.length - 1;
    let body: string[], cursor: { x: number; y: number } | null = null;
    if (help) {
      const rows = [`GateCape for the terminal ${VERSION}`, '', ...HELP.map(([k, t]) => `${fill(k, 22)} ${t}`)];
      body = Array.from({ length: h }, (_, i) => render([{ t: `  ${rows[i - 1] ?? ''}`, s: i === 1 ? 'accent' : undefined }], W));
    } else if (narrow()) {
      if (focus === 'list') body = listRows(W, h);
      else { const r = chatRows(W, h); body = r.rows; cursor = r.cursor; }
    } else {
      const lw = listWidth(), r = chatRows(W - lw - 1, h), l = listRows(lw, h), bar = render([{ t: '│', s: 'dim' }], 1);
      body = l.map((x, i) => x + bar + r.rows[i]);
      cursor = r.cursor && { x: r.cursor.x + lw + 1, y: r.cursor.y };
    }
    if (cursor) cursor.y += top.length;
    if (!cursor && filter && focus === 'list') cursor = { x: 3 + width(filter.text), y: top.length };
    let foot: string;
    if (ask) {
      const label = ` ${cut(clean(ask.label), Math.max(10, W - 24))}`, lw = width(label), room = W - lw - 1, l = ask.input.layout(100_000), from = Math.max(0, l.x - room + 1);
      let t = l.rows[0]; for (let n = 0; n < from;) { const g = [...t][0] ?? ''; t = t.slice(g.length); n += Math.max(1, width(g)); }
      foot = render([{ t: label, s: 'accent' }, { t }], W);
      cursor = { x: Math.min(W - 1, lw + l.x - from), y: H - 1 };
    } else if (choice) { foot = render([{ t: ` ${choice.label}`, s: 'warn' }], W); cursor = null; }
    else {
      const state = engine.status === 'online' ? '' : engine.status === 'connecting' ? 'Connecting…' : 'Offline: messages are sent when the connection is back';
      const hint = focus === 'pick' ? 'r reply  s save  e edit  d delete  + react  y copy  Esc back' : focus === 'list' ? 'Enter open  / find  n new  ? keys  q quit' : 'Enter send  ↑ messages  Ctrl+O file  Tab chats  Ctrl+C quit';
      foot = render([{ t: ` ${said || state || engine.syncNote || update || hint}`, s: said || state ? 'barbold' : 'bar' }], W, 'bar');
    }
    screen.draw([...top, ...body, foot].slice(0, H), cursor);
  }

  // ---------- running ----------
  const keys = new Keys(onKey);
  const onData = (b: Buffer) => { try { keys.feed(b); } catch (e) { say((e as Error).message); } };
  let drawing: ReturnType<typeof setTimeout> | undefined;
  let typingEnds: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    const last = Math.max(0, ...[...engine.typing.values()].map((x) => x.until)) - Date.now();
    if (last > 0) { clearTimeout(typingEnds); typingEnds = setTimeout(() => draw(), last + 50); }
    if (!engine.session) return ended('signed-out');
    if (engine.suspended) return ended('suspended');
    drawing ??= setTimeout(() => { drawing = undefined; void load().catch((e) => console.error(e)); draw(); }, 40);
  };
  hooks.bell = () => screen.bell();
  hooks.restart = () => ended(engine.session ? 'restart' : 'signed-out');
  const stop = () => ended('');
  const resized = () => { screen.clear(); draw(); };
  screen.open();
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('data', onData);
  process.stdout.on('resize', resized);
  for (const s of ['SIGTERM', 'SIGHUP', 'SIGINT'] as const) process.on(s, stop);
  // Some terminals never tell the focus: whoever starts the program is looking at it.
  setVisible(true);
  const off = engine.subscribe(changed);
  engine.onSchedReminder((r) => { screen.bell(); say(r.kind === 'now' ? 'A scheduled call starts now. Join it in the app.' : 'A scheduled call starts in 10 minutes.', 60_000); });
  const slow = setInterval(() => { presence(); draw(); }, 20_000);
  selected = chats()[0]?.id ?? null;
  newer().then((v) => { if (v) { update = `Version ${v} is out: gatecape.com/terminal`; draw(); } }, () => {});
  draw();
  let why = '';
  try {
    if (!engine.session) why = 'signed-out'; else if (engine.suspended) why = 'suspended'; else why = await end;
  } finally {
    off(); clearInterval(slow); clearTimeout(saidTimer); clearTimeout(drawing); clearTimeout(typingEnds);
    hooks.bell = hooks.restart = () => {};
    process.stdin.off('data', onData);
    process.stdin.setRawMode(false);
    process.stdin.pause();
    screen.close();
  }
  if (engine.session) await Promise.race([idle(), new Promise((r) => setTimeout(r, 5000))]);
  return why;
}
