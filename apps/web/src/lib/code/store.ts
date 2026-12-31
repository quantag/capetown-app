// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { docSync, type DocSync } from '../tools/docs';
import { secureDelete, secureGet, secureSet } from '../storage';

/**
 * The files of the code editor. A file is its name and its text; it is kept on this device in the encrypted store,
 * one record per file and one list of them, as the spreadsheet keeps its sheets. Nothing goes to the server; the
 * person's other devices get the files end-to-end encrypted (codeDocs).
 *
 * A file that came from the device keeps the line ends it had there (Windows files end their lines with two signs),
 * so saving it back changes only what the person changed. Inside the editor a line always ends with one.
 */
/**
 * A file that was opened from a server of the SSH client. `server` is the id of the server there, `title` its
 * user@host as it was (to show), `path` the real path as the bytes the server gave (one sign per byte), `hash` the
 * SHA-256 of the file as it was last read from or written to the server. `ahead`: changed here since then.
 * This never leaves the device: it is in no hand-over link (fileFrom drops it).
 */
export interface Remote { server: string; title: string; /** user@host:port the file was read from; it is written back only there. */ at: string; path: string; hash: string; ahead?: true; /** The text that is ahead came from another device of mine, not from typing here: Save asks before it is written there. */ other?: true; /** A file of the Disk (`server` is 'disk'): its row in the Disk's list and the sealed file under it. */ item?: string; file?: string }
export interface CodeFile {
  id: string; name: string; at: number; text: string;
  /** The file's lines end the Windows way. */
  crlf?: true;
  /** The language chosen by hand; otherwise the name of the file says it. */
  lang?: string;
  remote?: Remote;
}
export interface CodeInfo { id: string; name: string; at: number; size: number; /** On which server and where, for a file of a server. */ remote?: Pick<Remote, 'server' | 'title' | 'path'> }

export const NAME_MAX = 120, TEXT_MAX = 2_000_000, FILES_MAX = 300, OPEN_BYTES = 4_000_000;

/** A name as a file may have it everywhere: no path, no signs that a file system refuses. */
export function cleanName(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\x00-\x1f\x7f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).replace(/[. ]+$/, '');
}
export const blank = (name: string): CodeFile => ({ id: crypto.randomUUID(), name, at: Date.now(), text: '' });

/**
 * The bytes of a file as text, or the reason why not. Programs and pictures are not text: a zero byte gives them
 * away. Text that is not UTF-8 is read as UTF-16 where its first bytes say so, else as Western European.
 */
export function readBytes(name: string, bytes: Uint8Array): { file: CodeFile } | { error: string } {
  if (bytes.length > OPEN_BYTES) return { error: `"${name}" is too large: files up to 4 MB can be opened.` };
  const utf16 = bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
  if (!utf16 && bytes.subarray(0, 8000).includes(0)) return { error: `"${name}" is not a text file.` };
  let text: string;
  try { text = new TextDecoder(utf16 ? (bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8', { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder('windows-1252').decode(bytes); }
  if (text.length > TEXT_MAX) return { error: `"${name}" is too large: files up to 2 million signs can be opened.` };
  const crlf = text.includes('\r\n') && !/(^|[^\r])\n/.test(text);
  return { file: { ...blank(cleanName(name) || 'file.txt'), text: text.replace(/\r\n?/g, '\n'), ...(crlf ? { crlf: true as const } : {}) } };
}
/** The text as it goes back into a file. */
export const fileText = (f: Pick<CodeFile, 'text' | 'crlf'>): string => (f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);

/** A file that came from outside, checked piece by piece. */
export function fileFrom(x: any): CodeFile | null {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || typeof x.text !== 'string' || x.text.length > TEXT_MAX) return null;
  const name = cleanName(String(x.name ?? ''));
  return {
    id: x.id, name: name || 'file.txt', at: Number.isInteger(x.at) && x.at > 0 && x.at < 1e15 ? x.at : Date.now(), text: x.text.replace(/\r\n?/g, '\n'),
    ...(x.crlf === true ? { crlf: true as const } : {}), ...(typeof x.lang === 'string' && /^[a-z0-9]{1,20}$/.test(x.lang) ? { lang: x.lang } : {}),
  };
}

/** A name that no file in the list has yet: notes.txt, notes 2.txt. */
export function freeName(want: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map((n) => n.toLowerCase()));
  if (!names.has(want.toLowerCase())) return want;
  const dot = want.lastIndexOf('.'), stem = dot > 0 ? want.slice(0, dot) : want, end = dot > 0 ? want.slice(dot) : '';
  for (let n = 2; ; n++) { const name = `${stem} ${n}${end}`; if (!names.has(name.toLowerCase())) return name; }
}

// ---------- keeping ----------
const LIST = 'codefiles', key = (id: string) => `code:${id}`;
// One write after the other, so that the list never loses an entry to a write that began earlier.
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<CodeInfo[]> => (await secureGet<CodeInfo[]>(LIST)) ?? [];

/** The files on this device, the one changed last on top. */
export const listFiles = (): Promise<CodeInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadFile = (id: string): Promise<CodeFile | undefined> => turn(() => secureGet<CodeFile>(key(id)));
const write = async (f: CodeFile, list: CodeInfo[]): Promise<void> => {
  await secureSet(key(f.id), f);
  await secureSet(LIST, [{ id: f.id, name: f.name, at: f.at, size: f.text.length, ...(f.remote ? { remote: { server: f.remote.server, title: f.remote.title, path: f.remote.path } } : {}) }, ...list.filter((x) => x.id !== f.id)]);
};
const put = (f: CodeFile): Promise<void> => turn(async () => {
  // Where the file belongs on a server is known to this device alone and stays as it is; a text that is other than
  // what was last read there is ahead of the server, and marked as not typed here: whoever holds another device of mine
  // must not get a text onto a server through this one without a question.
  const had = await secureGet<CodeFile>(key(f.id));
  await write(had?.remote ? { ...f, remote: { ...had.remote, ...(had.text !== f.text ? { ahead: true as const, other: true as const } : {}) } } : f, await readList());
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  return list.find((x) => x.id === id)?.at ?? 0;
});
/**
 * The files are the same on all of a person's devices (lib/tools/docs.ts): text and name travel end-to-end encrypted,
 * up to CODE_LIMIT. Where a file belongs on a server (`remote`) never travels: fileFrom drops it from what comes, and
 * it is left out of what goes.
 */
export const CODE_LIMIT = 2_500_000;
export const codeDocs: DocSync = docSync<CodeFile>({
  k: 'code', limit: CODE_LIMIT, max: FILES_MAX, nameMax: NAME_MAX,
  list: () => turn(readList), put, drop: async (id) => { await drop(id); }, from: fileFrom,
  load: async (id) => { const f = await turn(() => secureGet<CodeFile>(key(id))); if (!f) return f; const { remote: _here, ...rest } = f; return rest; },
});
export const saveFile = async (f: CodeFile): Promise<void> => {
  await turn(async () => {
    const list = await readList();
    if (!list.some((x) => x.id === f.id) && list.length >= FILES_MAX) throw new Error(`The code editor keeps up to ${FILES_MAX} files. Delete one you no longer need.`);
    await write(f, list);
  });
  await codeDocs.changed(f.id);
};
export const deleteFile = async (id: string): Promise<void> => { await codeDocs.removed(id, await drop(id)); };
