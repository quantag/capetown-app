// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, concat, dec, enc } from '../bytes';
import { Line, LineError, refusedWords, xoauth2, type Place, type Secret } from './line';
import { Tokens, fromUtf7, str, type Tok } from './words';
import { ORDER, shownPath } from './tree';

/**
 * IMAP, as much as the Mail tool needs: signing in, the folders, a page of a folder, one letter, marks, moving, deleting,
 * searching and putting a sent letter into a folder. One command at a time (`run` waits for the one before).
 */
const quote = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`;

export type Role = 'inbox' | 'sent' | 'drafts' | 'trash' | 'junk' | 'archive' | '';
export interface Folder { /** As the server writes it. */ id: string; name: string; role: Role; /** It holds no letters itself. */ empty?: boolean; /** The names of the folders it lies in, and its own. */ path?: string[] }
export interface Raw { uid: number; flags: string[]; size: number; date: number; head: Uint8Array; /** How the letter's body begins, for the words under its subject in the list. */ start?: Uint8Array }
export class Refused extends Error { constructor(message: string, public signIn = false) { super(message); } }

const ROLES: [RegExp, Role][] = [[/\\sent/i, 'sent'], [/\\drafts/i, 'drafts'], [/\\trash/i, 'trash'], [/\\junk/i, 'junk'], [/\\(archive|all)/i, 'archive']];
const BY_NAME: [RegExp, Role][] = [[/^(sent|sent (items|messages|mail)|gesendet|gesendete (elemente|objekte))$/i, 'sent'], [/^(drafts?|entw\u00fcrfe)$/i, 'drafts'], [/^(trash|deleted (items|messages)|papierkorb|gel\u00f6scht(e elemente)?|bin)$/i, 'trash'], [/^(junk|spam|junk e-?mail|bulk mail)$/i, 'junk'], [/^(archive?|archiv)$/i, 'archive']];
/** With the head comes the beginning of the body, a few kilobytes: the list shows its first words. PEEK: asking marks nothing as read. */
export const START_BYTES = 4096;
const FIELDS = `BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING)] BODY.PEEK[TEXT]<0.${START_BYTES}>`;

export class Imap {
  private n = 0;
  private last: Promise<unknown> = Promise.resolve();
  caps = new Set<string>();
  /** Letters in the open folder, as the server last said. */
  exists = 0;
  private folder = '';
  /** Called when the number of letters in the open folder changes without being asked. */
  onChange: (() => void) | null = null;

  private constructor(private line: Line) {}

  static async connect(place: Place, user: string, password: Secret): Promise<Imap> {
    const line = await Line.open(place), me = new Imap(line);
    try {
      const hello = await me.answer();
      if (!/^\* (OK|PREAUTH)/i.test(hello.line)) throw new Refused('The mail server did not greet as an IMAP server does.');
      if (place.security === 'starttls') {
        await me.run('STARTTLS');
        await line.startTls();
      }
      if (!line.encrypted) throw new LineError('The connection is not encrypted, so the password was not sent.', 'certificate');
      await me.capability();
      if (me.caps.has('LOGINDISABLED')) throw new Refused('This mail server takes no password from a mail program: it wants a sign-in at its provider. Mail has that for Microsoft.', true);
      try {
        // Text of a given length, so that every sign of a password arrives as it is.
        // A token of the provider: in one line. Refused, the server says why and waits; `run` answers that with "*".
        if (typeof password !== 'string') await me.run(`AUTHENTICATE XOAUTH2 ${xoauth2(user, password.bearer)}`);
        else if (me.caps.has('AUTH=PLAIN')) await me.run('AUTHENTICATE PLAIN', [enc.encode(b64(enc.encode(`\0${user}\0${password}`)))], true);
        else await me.run(`LOGIN`, [enc.encode(user), enc.encode(password)]);
      } catch (e) { if (e instanceof Refused) throw new Refused(refusedWords(password, e.message), true); throw e; }
      await me.capability();
      return me;
    } catch (e) { line.close(); throw e; }
  }

  private async capability(): Promise<void> {
    const { data } = await this.run('CAPABILITY');
    const c = data.find((d) => str(d[0]).toUpperCase() === 'CAPABILITY');
    if (c) this.caps = new Set(c.slice(1).map((x) => str(x).toUpperCase()));
  }

  /** One answer of the server: a status line, or data with its texts read in. */
  private async answer(each?: (have: number, of: number) => void): Promise<{ line: string; toks: Tok[] }> {
    const first = dec.decode(await this.line.readLine());
    if (/^(\*|\+|\S+) (OK|NO|BAD|BYE|PREAUTH)\b/i.test(first) || first.startsWith('+')) return { line: first, toks: [] };
    const t = new Tokens();
    for (let l = first; ;) {
      const size = t.feed(l);
      if (size < 0) break;
      if (size > 64 * 1024 * 1024) throw new LineError('This letter is too large to open here.');
      t.text(await this.line.readBytes(size, each && ((have) => each(have, size))));
      l = dec.decode(await this.line.readLine());
    }
    return { line: first, toks: t.all };
  }

  /**
   * Sends a command and collects what the server says until it is done. `texts` are sent as text of a given length,
   * each after the server has said go on; with `bare` the one text is an answer of its own line (AUTHENTICATE).
   */
  run(command: string, texts: Uint8Array[] = [], bare = false, each?: (have: number, of: number) => void): Promise<{ data: Tok[][]; text: string }> {
    const next = this.last.then(async () => {
      const tag = `g${++this.n}`, data: Tok[][] = [];
      let at = 0;
      const lit = (i: number) => (bare ? '' : ` {${texts[i].length}}`);
      await this.line.write(`${tag} ${command}${texts.length && !bare ? lit(0) : ''}\r\n`);
      for (;;) {
        const a = await this.answer(each);
        if (a.line.startsWith('+')) {
          if (at >= texts.length) { await this.line.write('*\r\n'); continue; }
          const t = texts[at++];
          // A password is not cut into pieces of the line's frames together with other things: one write.
          await this.line.write(concat(t, enc.encode(`${at < texts.length ? lit(at) : ''}\r\n`)));
          continue;
        }
        if (a.line.startsWith(`${tag} `)) {
          const m = /^\S+ (OK|NO|BAD)\s*(.*)$/i.exec(a.line);
          if (m?.[1].toUpperCase() === 'OK') return { data, text: m[2] };
          throw new Refused((m?.[2] ?? a.line).replace(/^\[[^\]]*\]\s*/, '') || 'The mail server refused.');
        }
        if (/^\* BYE/i.test(a.line)) continue;
        if (a.toks.length > 1) {
          const t = a.toks.slice(1);
          if (str(t[1]).toUpperCase() === 'EXISTS') { const was = this.exists; this.exists = Number(str(t[0])); if (was !== this.exists && !/^(SELECT|EXAMINE)/.test(command)) queueMicrotask(() => this.onChange?.()); }
          else if (str(t[1]).toUpperCase() === 'EXPUNGE') this.exists = Math.max(0, this.exists - 1);
          data.push(t);
        }
      }
    });
    this.last = next.catch(() => {});
    return next;
  }

  async folders(): Promise<Folder[]> {
    const { data } = await this.run('LIST "" "*"');
    const out: Folder[] = [], marked = new Set<string>();
    for (const d of data) {
      if (str(d[0]).toUpperCase() !== 'LIST' || !Array.isArray(d[1])) continue;
      const flags = d[1].map(str).join(' '), id = str(d[3]), sep = str(d[2]);
      const name = fromUtf7(id), leaf = sep ? name.split(sep).pop()! : name;
      let role: Role = id.toUpperCase() === 'INBOX' ? 'inbox' : ROLES.find(([r]) => r.test(flags))?.[1] ?? '';
      if (role) marked.add(id);
      if (!role) role = BY_NAME.find(([r]) => r.test(leaf))?.[1] ?? '';
      const path = sep ? name.split(sep).filter(Boolean) : [name];
      out.push({ id, name: role === 'inbox' ? 'Inbox' : shownPath(path).path.join(' / '), role, path, ...(/\\noselect/i.test(flags) ? { empty: true } : {}) });
    }
    // One folder per role: the server's own mark wins over a guess by name, which came later in the list or not.
    const seen = new Set<Role>();
    for (const f of [...out].sort((a, b) => Number(!marked.has(a.id)) - Number(!marked.has(b.id)))) { if (f.role && seen.has(f.role)) f.role = ''; else if (f.role) seen.add(f.role); }
    return out.sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.name.localeCompare(b.name));
  }

  async open(folder: string): Promise<number> {
    if (this.folder !== folder) {
      this.folder = '';
      await this.run(`SELECT ${quote(folder)}`);
      this.folder = folder;
    }
    return this.exists;
  }

  private heads(data: Tok[][]): Raw[] {
    const out: Raw[] = [];
    for (const d of data) {
      if (str(d[1]).toUpperCase() !== 'FETCH' || !Array.isArray(d[2])) continue;
      const r: Raw = { uid: 0, flags: [], size: 0, date: 0, head: new Uint8Array() };
      for (let i = 0; i + 1 < d[2].length; i += 2) {
        const k = str(d[2][i]).toUpperCase(), v = d[2][i + 1];
        if (k === 'UID') r.uid = Number(str(v));
        else if (k === 'FLAGS' && Array.isArray(v)) r.flags = v.map(str);
        else if (k === 'RFC822.SIZE') r.size = Number(str(v));
        else if (k === 'INTERNALDATE') r.date = Date.parse(str(v).replace(/^(\d+)-(\w+)-(\d+) /, '$1 $2 $3 ')) || 0;
        else if (k.startsWith('BODY[TEXT]')) r.start = v instanceof Uint8Array ? v : enc.encode(str(v));
        else if (k.startsWith('BODY[')) r.head = v instanceof Uint8Array ? v : enc.encode(str(v));
      }
      if (r.uid) out.push(r);
    }
    return out;
  }

  /** The letters number `from` to `to` of a folder, counted from the oldest (1). */
  async page(folder: string, from: number, to: number): Promise<Raw[]> {
    await this.open(folder);
    if (to < 1 || from > to) return [];
    return this.heads((await this.run(`FETCH ${Math.max(1, from)}:${to} (UID FLAGS RFC822.SIZE INTERNALDATE ${FIELDS})`)).data);
  }

  async byUid(folder: string, uids: number[]): Promise<Raw[]> {
    await this.open(folder);
    if (!uids.length) return [];
    return this.heads((await this.run(`UID FETCH ${uids.join(',')} (UID FLAGS RFC822.SIZE INTERNALDATE ${FIELDS})`)).data);
  }

  /** A whole letter as it lies on the server. Reading it this way does not mark it as read. */
  async letter(folder: string, uid: number, each?: (have: number, of: number) => void): Promise<Uint8Array | null> {
    await this.open(folder);
    const { data } = await this.run(`UID FETCH ${uid} (BODY.PEEK[])`, [], false, each);
    for (const d of data) if (str(d[1]).toUpperCase() === 'FETCH' && Array.isArray(d[2])) for (let i = 0; i + 1 < d[2].length; i += 2) if (str(d[2][i]).toUpperCase() === 'BODY[]') { const v = d[2][i + 1]; return v instanceof Uint8Array ? v : enc.encode(str(v)); }
    return null;
  }

  async mark(folder: string, uids: number[], flag: '\\Seen' | '\\Flagged' | '\\Answered', on: boolean): Promise<void> {
    await this.open(folder);
    if (uids.length) await this.run(`UID STORE ${uids.join(',')} ${on ? '+' : '-'}FLAGS.SILENT (${flag})`);
  }

  async move(folder: string, uids: number[], to: string): Promise<void> {
    await this.open(folder);
    if (!uids.length) return;
    const set = uids.join(',');
    if (this.caps.has('MOVE')) { await this.run(`UID MOVE ${set} ${quote(to)}`); return; }
    await this.run(`UID COPY ${set} ${quote(to)}`);
    await this.erase(folder, uids);
  }

  /** Deletes for good. */
  async erase(folder: string, uids: number[]): Promise<void> {
    await this.open(folder);
    if (!uids.length) return;
    await this.run(`UID STORE ${uids.join(',')} +FLAGS.SILENT (\\Deleted)`);
    // Without UIDPLUS everything that was marked as deleted before goes too, as in every mail program.
    await this.run(this.caps.has('UIDPLUS') ? `UID EXPUNGE ${uids.join(',')}` : 'EXPUNGE');
  }

  /** The numbers (UID) of the letters that hold these words, newest last. */
  async search(folder: string, words: string): Promise<number[]> {
    await this.open(folder);
    const ascii = /^[\x20-\x7e]*$/.test(words);
    const { data } = await this.run(`UID SEARCH ${ascii ? '' : 'CHARSET UTF-8 '}TEXT`, [enc.encode(words)]);
    const out: number[] = [];
    for (const d of data) if (str(d[0]).toUpperCase() === 'SEARCH') for (const x of d.slice(1)) out.push(Number(str(x)));
    return out.filter(Boolean).sort((a, b) => a - b);
  }

  /** Puts a letter into a folder, marked as read. */
  async append(folder: string, letter: Uint8Array, flags = '\\Seen'): Promise<void> {
    await this.run(`APPEND ${quote(folder)} (${flags})`, [letter]);
  }

  async alive(): Promise<void> { await this.run('NOOP'); }

  close(): void {
    // Said and gone: the answer is not waited for.
    void this.line.write(`g${++this.n} LOGOUT\r\n`).catch(() => {}).then(() => this.line.close());
  }
  set onEnd(f: ((e: LineError) => void) | null) { this.line.onEnd = f; }
}
