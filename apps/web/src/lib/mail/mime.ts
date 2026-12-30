// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import PostalMime from 'postal-mime';
import { b64, concat, enc } from '../bytes';

/** Writing a letter as mail servers want it, and reading one. */
export interface Person { name: string; address: string }
export interface FileIn { name: string; type: string; data: Uint8Array }
export interface Draft { from: Person; to: Person[]; cc: Person[]; bcc: Person[]; subject: string; text: string; files: FileIn[]; /** The letter this answers: its Message-ID and those before it. */ answers?: { id: string; before: string[] } }

const ADDRESS = /^[^\s@<>(),;:"]+@(?:[^\s@<>(),;:".]+\.)+[^\s@<>(),;:".]{2,}$/;
export const isAddress = (a: string) => a.length <= 254 && ADDRESS.test(a);

/** Reads what people type into "To": addresses with commas or semicolons, with or without a name. `bad` is what was not understood. */
export function readPeople(text: string): { people: Person[]; bad: string[] } {
  const people: Person[] = [], bad: string[] = [];
  let part = '', quoted = false, angle = false;
  const done = () => {
    const t = part.trim(); part = '';
    if (!t) return;
    const m = /^(.*)<([^<>]*)>$/.exec(t), address = (m ? m[2] : t).trim().replace(/^mailto:/i, ''), name = m ? m[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1') : '';
    if (isAddress(address)) { if (!people.some((p) => p.address.toLowerCase() === address.toLowerCase())) people.push({ name, address }); } else bad.push(t);
  };
  for (const c of text) {
    if (c === '"') quoted = !quoted; else if (!quoted && c === '<') angle = true; else if (c === '>') angle = false;
    if (!quoted && !angle && (c === ',' || c === ';' || c === '\n')) done(); else part += c;
  }
  done();
  return { people, bad };
}
export const person = (p: Person) => (p.name ? `${p.name} <${p.address}>` : p.address);

/** Nothing typed into a field may start a new line of the head. */
const one = (s: string) => s.replace(/[\r\n\0]+/g, ' ').trim();
const ascii = (s: string) => /^[\x20-\x7e]*$/.test(s);
/** Words that are not plain Latin, for a head line (RFC 2047), in pieces that fit a line. */
function word(s: string): string {
  if (ascii(s)) return s;
  const out: string[] = [];
  let piece = '';
  for (const ch of s) { if (enc.encode(piece + ch).length > 39) { out.push(piece); piece = ''; } piece += ch; }
  if (piece) out.push(piece);
  return out.map((p) => `=?UTF-8?B?${b64(enc.encode(p))}?=`).join('\r\n ');
}
const who = (p: Person): string => {
  const n = one(p.name);
  return n ? `${ascii(n) ? `"${n.replace(/[\\"]/g, '\\$&')}"` : word(n)} <${p.address}>` : p.address;
};
const lines76 = (s: string) => s.replace(/.{76}/g, '$&\r\n').replace(/\r\n$/, '');
const fileName = (n: string) => one(n).replace(/[\\/"]/g, '_') || 'file';
const fileType = (t: string) => (/^[\w.+-]+\/[\w.+-]+$/.test(t) ? t : 'application/octet-stream');
const random = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** In world time: the time zone of the device is nobody's business. */
const stamp = (d: Date) => `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${[d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()].map((n) => String(n).padStart(2, '0')).join(':')} +0000`;

/** The finished letter. No line of it names the program or the device. Bcc is not in it: those go only to the server. */
export function build(d: Draft, now = new Date()): { letter: Uint8Array; id: string } {
  const id = `<${random(16)}@${d.from.address.split('@')[1]}>`;
  const head = [
    `Date: ${stamp(now)}`,
    `From: ${who(d.from)}`,
    ...(d.to.length ? [`To: ${d.to.map(who).join(',\r\n ')}`] : []),
    ...(d.cc.length ? [`Cc: ${d.cc.map(who).join(',\r\n ')}`] : []),
    `Subject: ${word(one(d.subject))}`,
    `Message-ID: ${id}`,
    ...(d.answers?.id ? [`In-Reply-To: ${one(d.answers.id)}`, `References: ${[...d.answers.before, d.answers.id].map(one).filter((x) => /^<[^\s<>]+>$/.test(x)).slice(-20).join('\r\n ')}`] : []),
    'MIME-Version: 1.0',
  ];
  const text = d.text.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n');
  const simple = ascii(text.replace(/\r\n/g, '')) && text.split('\r\n').every((l) => l.length <= 900);
  const body = [`Content-Type: text/plain; charset=utf-8`, `Content-Transfer-Encoding: ${simple ? '7bit' : 'base64'}`, '', simple ? text : lines76(b64(enc.encode(text)))];
  if (!d.files.length) return { letter: enc.encode([...head, ...body, ''].join('\r\n')), id };
  const edge = `=_${random(12)}`;
  const parts: Uint8Array[] = [enc.encode([...head, `Content-Type: multipart/mixed; boundary="${edge}"`, '', `--${edge}`, ...body, ''].join('\r\n'))];
  for (const f of d.files) {
    const n = fileName(f.name);
    parts.push(enc.encode([`--${edge}`, `Content-Type: ${fileType(f.type)}; name="${ascii(n) ? n : word(n).replace(/\r\n /g, ' ')}"`,
      `Content-Disposition: attachment; ${ascii(n) ? `filename="${n}"` : `filename*=UTF-8''${encodeURIComponent(n).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`}`,
      'Content-Transfer-Encoding: base64', '', lines76(b64(f.data)), ''].join('\r\n')));
  }
  parts.push(enc.encode(`--${edge}--\r\n`));
  return { letter: concat(...parts), id };
}

export interface FileOut { name: string; type: string; data: Uint8Array<ArrayBuffer>; /** Shown inside the letter, by this name. */ inside?: string }
export interface Letter { from: Person | null; to: Person[]; cc: Person[]; replyTo: Person[]; subject: string; date: number; id: string; before: string[]; text: string; html: string; files: FileOut[] }
interface Addr { name?: string; address?: string; group?: Addr[] }
const flat = (a: Addr[] | undefined): Person[] => (a ?? []).flatMap((x) => (x.group ? flat(x.group) : x.address ? [{ name: x.name ?? '', address: x.address }] : []));

/** The first words of a letter for the list, in one line: what a reader would see first, without the signs senders hide there to fill the line. */
export function firstWords(text: string, html: string): string {
  let t = text;
  if (!t.trim() && html && typeof DOMParser !== 'undefined') {
    // Read in a document of its own, where nothing runs or loads. What was cut off in the middle of a style or a tag falls away.
    const d = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/td|\/tr)\b[^>]*>/gi, '$& '), 'text/html');
    for (const e of d.querySelectorAll('script,style,head,title,template')) e.remove();
    t = d.body?.textContent ?? '';
  }
  return t.replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufffd]/g, '').replace(/\s+/g, ' ').trim().slice(0, 220);
}

/** Reads a letter, or only its head. */
export async function read(raw: Uint8Array): Promise<Letter & { mixed: boolean }> {
  const m = await PostalMime.parse(raw, { maxNestingDepth: 30 } as object);
  const type = String(m.headers?.find((h) => h.key === 'content-type')?.value ?? '');
  return {
    from: flat(m.from ? [m.from as Addr] : [])[0] ?? null, to: flat(m.to as Addr[]), cc: flat(m.cc as Addr[]), replyTo: flat(m.replyTo as Addr[]),
    subject: m.subject ?? '', date: m.date ? Date.parse(m.date) || 0 : 0, id: m.messageId ?? '', before: (m.references ?? '').split(/\s+/).filter(Boolean),
    text: m.text ?? '', html: m.html ?? '',
    files: (m.attachments ?? []).map((a, i) => ({
      name: a.filename || `file ${i + 1}`, type: a.mimeType || 'application/octet-stream',
      data: typeof a.content === 'string' ? enc.encode(a.content) : new Uint8Array(a.content as ArrayBuffer),
      ...(a.contentId && (a.related || a.disposition === 'inline') ? { inside: a.contentId.replace(/^<|>$/g, '') } : {}),
    })),
    mixed: /multipart\/mixed/i.test(type),
  };
}

/** The text of the letter that is answered, each line marked, under a line that says whose it is. */
export function quoted(l: Pick<Letter, 'from' | 'date' | 'text'>, said: string): string {
  return `\n\n${said}\n${l.text.replace(/\r\n?/g, '\n').trimEnd().split('\n').map((x) => (x.startsWith('>') ? `>${x}` : `> ${x}`)).join('\n')}\n`;
}
/** "Re: " once, whatever stands there already. */
export const subjectWith = (mark: 'Re' | 'Fwd', s: string) => `${mark}: ${s.replace(/^\s*((re|aw|fwd?|wg)\s*:\s*)+/i, '')}`;

/** The letter as DATA wants it: lines end with CR LF, a line that starts with a dot gets a second one, and a dot alone ends it. */
export function stuffed(letter: Uint8Array): Uint8Array {
  // Counted first: a letter with files is large, and a list of numbers of it would be many times larger.
  const walk = (put: (c: number) => void): void => {
    let start = true;
    for (let i = 0; i < letter.length; i++) {
      const c = letter[i];
      if (start && c === 46) put(46);
      if (c === 10 && letter[i - 1] !== 13) put(13);
      if (c === 13 && letter[i + 1] !== 10) { put(13); put(10); start = true; continue; }
      put(c);
      start = c === 10;
    }
    if (!start) { put(13); put(10); }
    put(46); put(13); put(10);
  };
  let n = 0;
  walk(() => { n++; });
  const out = new Uint8Array(n);
  n = 0;
  walk((c) => { out[n++] = c; });
  return out;
}
