// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { blank, day, social, socialUrl, network, type Card, type Entry } from './card';

/**
 * vCard, the file of an address book (.vcf): read in the versions 2.1, 3.0 and 4.0 as phones, Google, Apple and
 * Outlook write them, and written as 3.0 (what most programs take) or 4.0. Read and written on the device. A picture
 * that a file only names by an address is left out: nothing is fetched because a file says so.
 */
export interface RawPhoto { mime: string; b64: string }
export interface Read { cards: Card[]; /** Pictures as the file has them, by the card's id: the window makes them small. */ photos: Map<string, RawPhoto>; /** Entries that held nothing to keep. */ skipped: number }
export const FILE_MAX = 40_000_000, RAW_PHOTO_MAX = 6_000_000;

/** The text of a file: UTF-8 where it is that, UTF-16 with its mark, otherwise the Western letters of old programs. */
export function textOf(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^\ufeff/, ''); } catch { return new TextDecoder('windows-1252').decode(b); }
}

interface Line { group: string; name: string; params: Record<string, string[]>; value: string }
/** Splits at a sign that has no backslash before it. */
function parts(s: string, at: string): string[] {
  const out: string[] = []; let cur = '';
  for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === '\\' && i + 1 < s.length) { cur += ch + s[++i]; } else if (ch === at) { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur);
  return out;
}
const plain = (s: string): string => s.replace(/\\([\\,;:nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c)).trim();
function quoted(s: string, charset: string): string {
  const bytes: number[] = [], t = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < t.length; i++) { const m = t[i] === '=' ? /^[0-9A-Fa-f]{2}/.exec(t.slice(i + 1, i + 3)) : null; if (m) { bytes.push(parseInt(m[0], 16)); i += 2; } else for (const x of new TextEncoder().encode(t[i])) bytes.push(x); }
  const b = new Uint8Array(bytes);
  try { return new TextDecoder(charset || 'utf-8', { fatal: true }).decode(b); } catch { return textOf(b); }
}
function lines(text: string): Line[] {
  const raw = text.split(/\r\n|\n|\r/), whole: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i];
    if (/^[ \t]/.test(l) && whole.length) { whole[whole.length - 1] += l.slice(1); continue; }
    // Version 2.1 breaks a quoted-printable value with "=" at the end of a line.
    if (/ENCODING=QUOTED-PRINTABLE|;QUOTED-PRINTABLE/i.test(l.split(':')[0])) while (/=$/.test(l) && i + 1 < raw.length) l = l.slice(0, -1) + raw[++i];
    whole.push(l);
  }
  const out: Line[] = [];
  for (const l of whole) {
    let colon = -1, inq = false;
    for (let i = 0; i < l.length; i++) { if (l[i] === '"') inq = !inq; else if (l[i] === ':' && !inq) { colon = i; break; } }
    if (colon < 1) continue;
    const head = l.slice(0, colon).split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/), first = head[0], dot = first.indexOf('.');
    const params: Record<string, string[]> = {};
    for (const p of head.slice(1)) {
      const eq = p.indexOf('='), k = (eq < 0 ? 'TYPE' : p.slice(0, eq)).toUpperCase(), v = (eq < 0 ? p : p.slice(eq + 1)).replace(/^"|"$/g, '');
      (params[k] ??= []).push(...(k === 'TYPE' ? v.split(',') : [v]).map((x) => x.trim()).filter(Boolean));
    }
    let value = l.slice(colon + 1);
    if (/^QUOTED-PRINTABLE$/i.test(params.ENCODING?.[0] ?? '') || params.TYPE?.some((t) => /^QUOTED-PRINTABLE$/i.test(t))) value = quoted(value, params.CHARSET?.[0] ?? '');
    out.push({ group: dot > 0 ? first.slice(0, dot).toLowerCase() : '', name: (dot > 0 ? first.slice(dot + 1) : first).toUpperCase(), params, value });
  }
  return out;
}
/** A day as a file writes it: 1990-05-17, 19900517, --0517, with or without a time behind it. */
export function dayFrom(v: string, noYear = false): string {
  const s = v.trim().replace(/T.*$/, ''), m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(s) ?? /^(--)-?(\d{2})-?(\d{2})$/.exec(s);
  if (!m) return '';
  return day(`${m[1] === '--' || noYear || m[1] === '1604' ? '-' : m[1]}-${m[2]}-${m[3]}`);
}
const label = (s: string): string => s.replace(/^_\$!<(.*)>!\$_$/, '$1').trim();
const TEL: Record<string, string> = { cell: 'mobile', mobile: 'mobile', iphone: 'mobile', home: 'home', work: 'work', main: 'main', fax: 'fax', other: 'other' };
function kindOf(l: Line, known: Record<string, string>, own: string | undefined, fallback: string): string {
  if (own) { const k = own.toLowerCase(); return known[k] ?? own.slice(0, 40); }
  const t = (l.params.TYPE ?? []).map((x) => x.toLowerCase());
  if (t.includes('fax') && known.fax) return 'fax';
  for (const x of t) if (known[x]) return known[x];
  return fallback;
}
const SERVICES: Record<string, string> = { twitter: 'x', 'x.com': 'x', sinaweibo: 'weibo', 'linkedin.com': 'linkedin' };

function card(ls: Line[], photos: Map<string, RawPhoto>): Card | null {
  const c = blank(), labels = new Map<string, string>();
  for (const l of ls) if (l.name === 'X-ABLABEL' && l.group) labels.set(l.group, label(plain(l.value)));
  let fn = '', hasN = false, company = false;
  const own = (l: Line) => (l.group ? labels.get(l.group) : undefined);
  for (const l of ls) {
    const v = plain(l.value);
    switch (l.name) {
      case 'N': { const [last = '', first = '', middle = '', prefix = '', suffix = ''] = parts(l.value, ';').map(plain); Object.assign(c, { last, first, middle: middle.replace(/,/g, ' '), prefix, suffix }); hasN = !!(last || first || middle); break; }
      case 'FN': fn = v; break;
      case 'NICKNAME': c.nick ||= v; break;
      case 'ORG': { const [org = '', ...dept] = parts(l.value, ';').map(plain); c.org ||= org; c.dept ||= dept.filter(Boolean).join(', '); break; }
      case 'TITLE': c.title ||= v; break;
      case 'X-ABSHOWAS': company = /company/i.test(v); break;
      case 'TEL': if (v) c.phones.push({ type: kindOf(l, TEL, own(l), 'other'), value: v.replace(/^tel:/i, '') }); break;
      case 'EMAIL': if (v) c.emails.push({ type: kindOf(l, { home: 'home', work: 'work', other: 'other' }, own(l), 'other'), value: v.replace(/^mailto:/i, '') }); break;
      case 'ADR': { const [box = '', ext = '', street = '', city = '', region = '', zip = '', country = ''] = parts(l.value, ';').map(plain); c.addresses.push({ type: kindOf(l, { home: 'home', work: 'work', other: 'other' }, own(l), 'home'), street: [street, ext, box].filter(Boolean).join(', ').replace(/\n/g, ', '), city, region, zip, country }); break; }
      case 'BDAY': c.bday ||= dayFrom(v, !!l.params['X-APPLE-OMIT-YEAR']); break;
      case 'ANNIVERSARY': case 'X-ANNIVERSARY': { const d = dayFrom(v); if (d) c.dates.push({ type: 'anniversary', value: d }); break; }
      case 'X-ABDATE': { const d = dayFrom(v, !!l.params['X-APPLE-OMIT-YEAR']); if (d) c.dates.push({ type: kindOf(l, { anniversary: 'anniversary', other: 'other' }, own(l), 'other'), value: d }); break; }
      case 'NOTE': c.note = [c.note, v].filter(Boolean).join('\n'); break;
      case 'CATEGORIES': c.groups.push(...parts(l.value, ',').map(plain).filter(Boolean)); break;
      case 'URL': if (v) c.socials.push(social('web', v)); break;
      case 'X-SOCIALPROFILE': {
        const t = (l.params.TYPE ?? []).map((x) => x.toLowerCase()).find((x) => x !== 'pref') ?? '', kind = SERVICES[t] ?? t, user = l.params['X-USER']?.[0];
        if (user && kind) c.socials.push({ kind, value: user });
        else if (/^https?:/i.test(v)) { const s = social(kind || 'web', v); c.socials.push(s.kind === 'web' && kind ? { kind, value: v } : s); }
        else if (v) c.socials.push({ kind: kind || 'web', value: v.replace(/^x-apple:/i, '') });
        break;
      }
      case 'IMPP': {
        const m = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(v), service = (l.params['X-SERVICE-TYPE']?.[0] ?? m?.[1] ?? '').toLowerCase(), who = decodeSafe(m ? m[2] : v);
        if (who) c.socials.push({ kind: SERVICES[service] ?? (service === 'x-apple' || !service ? 'web' : service), value: who });
        break;
      }
      case 'X-GATECAPE-FIELD': { const lb = own(l); if (lb && v) c.extras.push({ label: lb, value: v }); break; }
      case 'PHOTO': case 'LOGO': {
        if (photos.has(c.id)) break;
        const data = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is.exec(l.value.trim());
        const enc = (l.params.ENCODING?.[0] ?? '').toLowerCase(), type = (l.params.TYPE ?? []).find((x) => /^(jpe?g|png|gif|webp|bmp)$/i.test(x)) ?? l.params.MEDIATYPE?.[0]?.replace(/^image\//i, '') ?? 'jpeg';
        const b64 = data ? data[2] : enc === 'b' || enc === 'base64' ? l.value : '', tidy = b64.replace(/\s+/g, '');
        if (tidy && tidy.length <= RAW_PHOTO_MAX && /^[A-Za-z0-9+/]+={0,2}$/.test(tidy)) photos.set(c.id, { mime: data ? data[1].toLowerCase() : `image/${type.toLowerCase().replace('jpg', 'jpeg')}`, b64: tidy });
        break;
      }
    }
  }
  if (!hasN && fn && !(company || fn === c.org)) { const w = fn.split(/\s+/); if (w.length > 1) { c.last = w.pop()!; c.first = w.join(' '); } else c.first = fn; }
  return c;
}
const decodeSafe = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** Every card of a .vcf text. A card that the checks of `clean` (./card) would refuse is still returned: the store checks. */
export function parseVcards(text: string, max = Infinity): Read {
  const photos = new Map<string, RawPhoto>(), cards: Card[] = [];
  let cur: Line[] | null = null, depth = 0, skipped = 0;
  for (const l of lines(text)) {
    if (l.name === 'BEGIN' && /^vcard$/i.test(l.value.trim())) { if (depth++ === 0) cur = []; continue; }
    if (l.name === 'END' && /^vcard$/i.test(l.value.trim())) {
      // A card inside a card (an agent, in old files) belongs to nobody here.
      if (--depth === 0 && cur) { const c = cards.length < max ? card(cur, photos) : null; if (c && (c.first || c.last || c.nick || c.org || c.phones.length || c.emails.length)) cards.push(c); else { skipped++; if (c) photos.delete(c.id); } cur = null; }
      if (depth < 0) depth = 0;
      continue;
    }
    if (depth === 1 && cur) cur.push(l);
  }
  return { cards, photos, skipped };
}

/** MECARD, the short form that phones put into QR codes. */
export function parseMecard(text: string): Card | null {
  if (!/^MECARD:/i.test(text)) return null;
  const c = blank();
  for (const f of parts(text.slice(7), ';')) {
    const at = f.indexOf(':'), k = f.slice(0, at).toUpperCase(), v = f.slice(at + 1).replace(/\\([\\;:,"])/g, '$1').trim();
    if (at < 1 || !v) continue;
    if (k === 'N') { const [last = '', first = ''] = parts(f.slice(at + 1), ',').map((x) => x.replace(/\\(.)/g, '$1').trim()); if (first) { c.last = last; c.first = first; } else c.first = last; }
    else if (k === 'TEL') c.phones.push({ type: 'mobile', value: v });
    else if (k === 'EMAIL') c.emails.push({ type: 'other', value: v });
    else if (k === 'URL') c.socials.push(social('web', v));
    else if (k === 'ADR') c.addresses.push({ type: 'home', street: v.replace(/,+/g, ', ').replace(/^[, ]+|[, ]+$/g, ''), city: '', region: '', zip: '', country: '' });
    else if (k === 'NOTE') c.note = v;
    else if (k === 'BDAY') c.bday = dayFrom(v);
    else if (k === 'NICKNAME') c.nick = v;
    else if (k === 'ORG') c.org = v;
  }
  return c;
}

// ---------- writing ----------
const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
/** A line of at most 75 bytes, continued on the next with a space, as the format asks. No letter is cut in half. */
function fold(l: string): string {
  const enc = new TextEncoder();
  if (enc.encode(l).length <= 75) return l;
  let out = '', cur = '', n = 0;
  for (const ch of l) { const w = enc.encode(ch).length; if (n + w > (out ? 74 : 75)) { out += (out ? '\r\n ' : '') + cur; cur = ''; n = 0; } cur += ch; n += w; }
  return out + (out ? '\r\n ' : '') + cur;
}
const TEL_OUT: Record<string, string> = { mobile: 'CELL', home: 'HOME', work: 'WORK', main: 'MAIN', fax: 'FAX', other: 'OTHER' };
export interface WriteOptions { version?: '3.0' | '4.0'; photo?: boolean }
export function toVcard(c: Card, o: WriteOptions = {}): string {
  const v4 = o.version === '4.0', out: string[] = ['BEGIN:VCARD', `VERSION:${v4 ? '4.0' : '3.0'}`];
  let item = 0;
  /** A kind the format knows goes as TYPE; the person's own word goes as a label, the way Apple and Google do it. */
  const typed = (name: string, e: Entry, known: Record<string, string>, value: string, more = '') => {
    const t = known[e.type];
    if (t) out.push(`${name};TYPE=${v4 ? t.toLowerCase() : t}${more}:${value}`);
    else { const g = `item${++item}`; out.push(`${g}.${name}${more}:${value}`, `${g}.X-ABLabel:${esc(e.type)}`); }
  };
  const fn = [c.prefix, c.first, c.middle, c.last, c.suffix].filter(Boolean).join(' ') || c.nick || c.org || c.emails[0]?.value || c.phones[0]?.value || '';
  out.push(`N:${[c.last, c.first, c.middle, c.prefix, c.suffix].map(esc).join(';')}`, `FN:${esc(fn)}`);
  if (c.nick) out.push(`NICKNAME:${esc(c.nick)}`);
  if (c.org || c.dept) out.push(`ORG:${esc(c.org)}${c.dept ? `;${esc(c.dept)}` : ''}`);
  if (c.title) out.push(`TITLE:${esc(c.title)}`);
  if (!c.first && !c.last && c.org) out.push('X-ABShowAs:COMPANY');
  for (const p of c.phones) typed('TEL', p, TEL_OUT, esc(p.value));
  for (const e of c.emails) typed('EMAIL', e, { home: 'HOME', work: 'WORK', other: 'OTHER' }, esc(e.value), v4 ? '' : ';TYPE=INTERNET');
  for (const a of c.addresses) typed('ADR', { type: a.type, value: '' }, { home: 'HOME', work: 'WORK', other: 'OTHER' }, ['', '', a.street, a.city, a.region, a.zip, a.country].map(esc).join(';'));
  const dayOut = (d: string) => (d.startsWith('--') ? (v4 ? `--${d.slice(2, 4)}${d.slice(5)}` : `1604-${d.slice(2)}`) : v4 ? d.replace(/-/g, '') : d);
  const omit = (d: string) => (!v4 && d.startsWith('--') ? ';X-APPLE-OMIT-YEAR=1604' : '');
  if (c.bday) out.push(`BDAY${omit(c.bday)}:${dayOut(c.bday)}`);
  for (const d of c.dates) {
    if (d.type === 'anniversary') out.push(`${v4 ? 'ANNIVERSARY' : 'X-ANNIVERSARY'}${omit(d.value)}:${dayOut(d.value)}`);
    else { const g = `item${++item}`; out.push(`${g}.X-ABDATE${omit(d.value)}:${dayOut(d.value)}`, `${g}.X-ABLabel:${esc(d.type)}`); }
  }
  for (const s of c.socials) {
    const url = socialUrl(s);
    if (s.kind === 'web') out.push(`URL:${esc(url ?? s.value)}`);
    else out.push(`X-SOCIALPROFILE;TYPE=${s.kind.replace(/[^a-z0-9.-]/gi, '') || 'other'};X-USER="${s.value.replace(/["\r\n]/g, '')}":${esc(url ?? `x-apple:${s.value}`)}`);
  }
  for (const e of c.extras) { const g = `item${++item}`; out.push(`${g}.X-GATECAPE-FIELD:${esc(e.value)}`, `${g}.X-ABLabel:${esc(e.label)}`); }
  if (c.groups.length) out.push(`CATEGORIES:${c.groups.map(esc).join(',')}`);
  if (c.note) out.push(`NOTE:${esc(c.note)}`);
  if (o.photo !== false && c.photo) out.push(v4 ? `PHOTO:${c.photo}` : `PHOTO;ENCODING=b;TYPE=JPEG:${c.photo.slice(c.photo.indexOf(',') + 1)}`);
  out.push('END:VCARD');
  return out.map(fold).join('\r\n') + '\r\n';
}
export const toVcards = (cards: Card[], o: WriteOptions = {}): string => cards.map((c) => toVcard(c, o)).join('');

/**
 * A card as the text of a QR code. A code holds little, so the picture is never in it, and a long card loses its note,
 * then its own fields, then its addresses, until it fits. `left`: what had to stay out.
 */
export function forCode(c: Card, max = 1400): { text: string; left: string[] } {
  const size = (x: Card) => new TextEncoder().encode(toVcard(x, { photo: false })).length;
  let cur: Card = { ...c, photo: undefined, groups: [] };
  const left: string[] = [];
  for (const [what, cut] of [['the note', (x: Card) => ({ ...x, note: '' })], ['your own fields', (x: Card) => ({ ...x, extras: [] })], ['other days', (x: Card) => ({ ...x, dates: [] })], ['addresses', (x: Card) => ({ ...x, addresses: [] })], ['some links', (x: Card) => ({ ...x, socials: x.socials.slice(0, 3) })], ['some phones and mail addresses', (x: Card) => ({ ...x, phones: x.phones.slice(0, 2), emails: x.emails.slice(0, 2) })]] as [string, (x: Card) => Card][]) {
    if (size(cur) <= max) break;
    const next = cut(cur);
    if (size(next) < size(cur)) { cur = next; left.push(what); }
  }
  return { text: toVcard(cur, { photo: false }), left };
}
/** What a scanned code holds, as a card to look at before it is kept. Null: nothing of a person. */
export function fromCode(text: string): Card | null {
  const t = text.trim();
  if (/^BEGIN:VCARD/i.test(t)) return parseVcards(t, 1).cards[0] ?? null;
  if (/^MECARD:/i.test(t)) return parseMecard(t);
  const c = blank();
  if (/^tel:/i.test(t)) c.phones.push({ type: 'mobile', value: decodeSafe(t.slice(4)) });
  else if (/^mailto:/i.test(t)) c.emails.push({ type: 'other', value: decodeSafe(t.slice(7).split('?')[0]) });
  else if (/^https?:\/\/\S+$/i.test(t)) { const s = social('web', t); if (s.kind === 'web' || !network(s.kind)) return null; c.socials.push(s); c.nick = s.value; }
  else return null;
  return c;
}
