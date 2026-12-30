// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Imap, Refused, type Folder, type Raw } from './imap';
import { LineError, type Secret } from './line';
import { concat } from '../bytes';
import { build, firstWords, read, type Draft, type Letter, type Person } from './mime';
import { Pop3, type Item } from './pop3';
import { send, trySending } from './smtp';
import { change, loadBook, type Account } from './store';

/**
 * One mailbox while the Mail window is open: the same questions for IMAP and POP3, so that the window need not know
 * which it is. The password is here in memory, and nowhere else, until `close`.
 */
export interface Head { id: string; from: Person | null; to: Person[]; subject: string; date: number; size: number; seen: boolean; flagged: boolean; answered: boolean; /** It probably carries files. */ files: boolean; /** Its first words, where the list could get them. */ preview?: string }
export interface Page { heads: Head[]; total: number }
export type { Folder };
export const INBOX: Folder = { id: 'INBOX', name: 'Inbox', role: 'inbox' };
const KEEP_ALIVE_MS = 2 * 60_000;
/** Letters whose whole text is held while the window is open, so that going back to one does not fetch it again. */
const HELD = 30;

async function head(id: string, raw: Uint8Array, size: number, flags: string[], arrived: number, start?: Uint8Array): Promise<Head> {
  const has = (f: string) => flags.some((x) => x.toLowerCase() === f);
  try {
    // The beginning of the body is cut off somewhere: if it cannot be read with the head, the head alone will do.
    const l = await (start?.length ? read(concat(raw, start)).catch(() => read(raw)) : read(raw)), preview = firstWords(l.text, l.html);
    return { id, from: l.from, to: l.to, subject: l.subject, date: l.date || arrived, size, seen: has('\\seen'), flagged: has('\\flagged'), answered: has('\\answered'), files: l.mixed, ...(preview ? { preview } : {}) };
  } catch { return { id, from: null, to: [], subject: '(this letter could not be read)', date: arrived, size, seen: has('\\seen'), flagged: false, answered: false, files: false }; }
}

export class Box {
  private imap: Promise<Imap> | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private closed = false;
  private letters = new Map<string, Uint8Array>();
  private popHeads = new Map<string, Head>();
  private popItems: Item[] = [];
  private popLast: Promise<unknown> = Promise.resolve();
  private opened = new Set<string>();
  /** New letters came, or the line ended: the window looks again. */
  onChange: (() => void) | null = null;

  /** `password`: the password, or for a mailbox that signs in at its provider a way to get a token that is still good. */
  constructor(readonly account: Account, private password: string | (() => Promise<Secret>)) {}
  private secret(): Promise<Secret> { return typeof this.password === 'string' ? Promise.resolve(this.password) : this.password(); }

  /** Signs in for reading and for sending, and keeps nothing: the check before a mailbox is saved. */
  static async test(a: Account, password: Secret): Promise<void> {
    if (a.kind === 'imap') (await Imap.connect(a.in, a.user, password)).close();
    else await (await Pop3.connect(a.in, a.user, password)).leave();
    await trySending(a.out, a.user, password);
  }

  // ---------- IMAP: one line, opened when needed and again when it ended ----------
  private line(): Promise<Imap> {
    if (this.closed) return Promise.reject(new LineError('Mail was closed.', 'closed'));
    if (!this.imap) {
      const p = this.imap = this.secret().then((s) => Imap.connect(this.account.in, this.account.user, s));
      p.then((i) => {
        if (this.closed || this.imap !== p) return i.close();
        i.onChange = () => this.onChange?.();
        i.onEnd = () => { if (this.imap === p) this.imap = null; };
      }, () => { if (this.imap === p) this.imap = null; });
      clearInterval(this.timer);
      this.timer = setInterval(() => { void this.imap?.then((i) => i.alive()).catch(() => {}); }, KEEP_ALIVE_MS);
    }
    return this.imap;
  }
  /** Once more on a new line when the old one had ended meanwhile; a refusal by the mail server is not tried again. */
  private async on<T>(f: (i: Imap) => Promise<T>): Promise<T> {
    const first = this.imap;
    try { return await f(await this.line()); } catch (e) {
      if (!(e instanceof LineError) || e.kind !== 'closed' || !first || this.closed) throw e;
      if (this.imap === first) this.imap = null;
      return f(await this.line());
    }
  }

  // ---------- POP3: a short visit for each question, one after the other ----------
  private visit<T>(f: (p: Pop3) => Promise<T>): Promise<T> {
    const next = this.popLast.then(async () => {
      if (this.closed) throw new LineError('Mail was closed.', 'closed');
      const p = await Pop3.connect(this.account.in, this.account.user, await this.secret());
      let out: T;
      try { out = await f(p); } catch (e) { p.drop(); throw e; }
      await p.leave().catch(() => {});
      return out;
    });
    this.popLast = next.catch(() => {});
    return next;
  }
  private async number(p: Pop3, id: string): Promise<number> {
    this.popItems = await p.list();
    const it = this.popItems.find((x) => x.id === id);
    if (!it) throw new Refused('This letter is not in the mailbox any more.');
    return it.n;
  }

  get pop(): boolean { return this.account.kind === 'pop3'; }

  async folders(): Promise<Folder[]> {
    if (this.pop) return [INBOX];
    const all = await this.on((i) => i.folders());
    return all.length ? all : [INBOX];
  }

  /** The newest `count` letters of a folder, newest first. */
  async page(folder: string, count: number): Promise<Page> {
    if (!this.pop) {
      return this.on(async (i) => {
        await i.open(folder);
        // Asked anew, so that a letter that came meanwhile is counted.
        await i.alive();
        const n = i.exists, raws = await i.page(folder, Math.max(1, n - count + 1), n);
        return { heads: (await Promise.all(raws.map((r) => this.imapHead(r)))).sort((a, b) => Number(b.id) - Number(a.id)), total: n };
      });
    }
    this.opened = new Set((await loadBook()).opened[this.account.id] ?? []);
    return this.visit(async (p) => {
      const items = this.popItems = await p.list(), newest = items.slice(-count).reverse();
      for (const it of newest) if (!this.popHeads.has(it.id)) this.popHeads.set(it.id, await head(it.id, await p.head(it.n), it.size, [], 0));
      // What is gone from the server is forgotten here too.
      const here = new Set(items.map((x) => x.id));
      for (const k of [...this.popHeads.keys()]) if (!here.has(k)) this.popHeads.delete(k);
      return { heads: newest.map((it) => ({ ...this.popHeads.get(it.id)!, seen: this.opened.has(it.id) })), total: items.length };
    });
  }
  private imapHead = (r: Raw) => head(String(r.uid), r.head, r.size, r.flags, r.date, r.start);

  /** Letters with these words, newest first; at most `count`. POP3 can only look through the heads it has. */
  async search(folder: string, words: string, count: number): Promise<Head[]> {
    if (this.pop) {
      const w = words.toLowerCase();
      return [...this.popHeads.values()].filter((h) => `${h.subject} ${h.from?.name ?? ''} ${h.from?.address ?? ''}`.toLowerCase().includes(w)).map((h) => ({ ...h, seen: this.opened.has(h.id) })).sort((a, b) => b.date - a.date).slice(0, count);
    }
    return this.on(async (i) => {
      const uids = (await i.search(folder, words)).slice(-count);
      return (await Promise.all((await i.byUid(folder, uids)).map((r) => this.imapHead(r)))).sort((a, b) => Number(b.id) - Number(a.id));
    });
  }

  /** A whole letter, read. Opening it does not mark it: `mark` does. */
  async letter(folder: string, id: string, each?: (have: number, of: number) => void): Promise<Letter> {
    const key = `${folder}\n${id}`;
    let raw = this.letters.get(key);
    if (!raw) {
      const got = this.pop
        ? await this.visit(async (p) => { const n = await this.number(p, id), size = this.popItems.find((x) => x.n === n)?.size ?? 0; return p.letter(n, each && ((have) => each(have, size))); })
        : await this.on((i) => i.letter(folder, Number(id), each));
      if (!got) throw new Refused('This letter is not in the mailbox any more.');
      raw = got;
      this.letters.set(key, raw);
      for (const k of this.letters.keys()) { if (this.letters.size <= HELD) break; this.letters.delete(k); }
    }
    return read(raw);
  }

  async mark(folder: string, ids: string[], what: 'seen' | 'flagged' | 'answered', on: boolean): Promise<void> {
    if (this.pop) {
      if (what !== 'seen') return;
      for (const id of ids) { if (on) this.opened.add(id); else this.opened.delete(id); }
      const here = new Set(this.popItems.map((x) => x.id));
      await change((b) => { b.opened[this.account.id] = [...new Set([...(b.opened[this.account.id] ?? []).filter((x) => !ids.includes(x)), ...(on ? ids : [])])].filter((x) => !here.size || here.has(x)); });
      return;
    }
    await this.on((i) => i.mark(folder, ids.map(Number), what === 'seen' ? '\\Seen' : what === 'flagged' ? '\\Flagged' : '\\Answered', on));
  }

  /** Into the trash folder, or for good when there is none, when it lies there already, or with POP3. */
  async remove(folder: string, ids: string[], trash: string | undefined): Promise<'moved' | 'gone'> {
    for (const id of ids) this.letters.delete(`${folder}\n${id}`);
    if (this.pop) {
      await this.visit(async (p) => { for (const id of ids) await p.erase(await this.number(p, id)); });
      for (const id of ids) this.popHeads.delete(id);
      return 'gone';
    }
    if (trash && trash !== folder) { await this.on((i) => i.move(folder, ids.map(Number), trash)); return 'moved'; }
    await this.on((i) => i.erase(folder, ids.map(Number)));
    return 'gone';
  }

  async move(folder: string, ids: string[], to: string): Promise<void> {
    for (const id of ids) this.letters.delete(`${folder}\n${id}`);
    await this.on((i) => i.move(folder, ids.map(Number), to));
  }

  /**
   * Sends a letter and puts a copy into the folder for sent letters. `kept` false: it is sent, but the copy could not
   * be stored (the letter is not sent a second time for that).
   */
  async send(d: Draft, sent: string | undefined): Promise<{ kept: boolean }> {
    const { letter } = build(d);
    await send(this.account.out, this.account.user, await this.secret(), d.from.address, [...d.to, ...d.cc, ...d.bcc].map((p) => p.address), letter);
    if (this.pop) return { kept: false };
    try {
      return await this.on(async (i) => {
        // Gmail puts what is sent through it into its own folder; a second copy would lie beside it.
        if (i.caps.has('X-GM-EXT-1') || !sent) return { kept: i.caps.has('X-GM-EXT-1') };
        await i.append(sent, letter);
        return { kept: true };
      });
    } catch { return { kept: false }; }
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    void this.imap?.then((i) => i.close()).catch(() => {});
    this.imap = null;
    this.letters.clear(); this.popHeads.clear();
    this.password = '';
  }
}
