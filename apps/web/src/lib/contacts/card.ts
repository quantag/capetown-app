// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * One card of the Contacts tool: a person or a company, with as many phones, addresses and links as they have. A card
 * can stand for somebody in the messenger (`user`), and then it adds to what the messenger knows of them; or for
 * somebody who has no GateCape at all. Nothing here asks a server anything: a card is checked, compared and joined on
 * the device. This file is plain data and runs in Node too (the tests, the formats).
 */
export interface Entry { type: string; value: string }
export interface Address { type: string; street: string; city: string; region: string; zip: string; country: string }
export interface Social { kind: string; value: string }
export interface Extra { label: string; value: string }
export interface Card {
  id: string;
  /** The time of its last change: the newest wins between the person's devices. */
  v: number;
  /** Deleted: only id and version stay, so that a device that was away does not bring it back. */
  gone?: true;
  /** The person in the messenger this card is about. */
  user?: string;
  /** The person's own card, the one they show to others. */
  me?: true;
  fav?: true;
  prefix: string; first: string; middle: string; last: string; suffix: string;
  nick: string; org: string; dept: string; title: string;
  phones: Entry[]; emails: Entry[]; addresses: Address[]; socials: Social[];
  /** YYYY-MM-DD, or --MM-DD when the year is not known. */
  bday: string;
  /** Other days: an anniversary, a name day. `value` as `bday`. */
  dates: Entry[];
  note: string;
  /** Fields of the person's own making. */
  extras: Extra[];
  groups: string[];
  /** A small JPEG as a data URL. */
  photo?: string;
}

export const CARDS_MAX = 5000, LIST_MAX = 20, TEXT_MAX = 200, NOTE_MAX = 4000, GROUPS_MAX = 20, PHOTO_MAX = 48_000;
export const PHONE_TYPES = ['mobile', 'home', 'work', 'main', 'fax', 'other'], MAIL_TYPES = ['home', 'work', 'other'], ADDRESS_TYPES = ['home', 'work', 'other'], DATE_TYPES = ['anniversary', 'other'];
/** How a kind of an entry is shown: the known ones in words, the person's own as they wrote them. */
export const typeName = (t: string): string => ({ mobile: 'Mobile', home: 'Home', work: 'Work', main: 'Main', fax: 'Fax', other: 'Other', anniversary: 'Anniversary' } as Record<string, string>)[t] ?? t;

export const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const DAY = 86_400_000;
const str = (x: unknown, max = TEXT_MAX): string => (typeof x === 'string' ? x.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\r?\n/g, max > TEXT_MAX ? '\n' : ' ').trim().slice(0, max) : '');
const list = <T>(x: unknown, read: (y: any) => T | null, max = LIST_MAX): T[] => (Array.isArray(x) ? x.slice(0, max * 3).map((y) => (y && typeof y === 'object' ? read(y) : null)).filter((y): y is T => !!y).slice(0, max) : []);
/** A day as it is kept: with a year, or without one. Null: not a day. */
export function day(x: unknown): string {
  const m = typeof x === 'string' ? /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(x) : null;
  if (!m) return '';
  const mo = +m[2], d = +m[3], y = m[1] === '-' ? 2000 : +m[1];
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || (m[1] !== '-' && (y < 1000 || y > 9999))) return '';
  return `${m[1] === '-' ? '-' : m[1]}-${m[2]}-${m[3]}`;
}
export const photoOk = (p: unknown): p is string => typeof p === 'string' && p.length <= PHOTO_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p);

export const blank = (id: string = crypto.randomUUID()): Card => ({ id, v: 0, prefix: '', first: '', middle: '', last: '', suffix: '', nick: '', org: '', dept: '', title: '', phones: [], emails: [], addresses: [], socials: [], bday: '', dates: [], note: '', extras: [], groups: [] });

/** A card from storage, a file or another device, made safe: known fields only, every text cut to its length. Null: not a card. */
export function clean(x: unknown, now = Date.now()): Card | null {
  const c = x as any;
  if (!c || typeof c !== 'object' || !isId(c.id) || !Number.isInteger(c.v) || c.v < 0 || c.v > now + DAY) return null;
  if (c.gone === true) return { ...blank(c.id.toLowerCase()), v: c.v, gone: true };
  const entry = (y: any): Entry | null => { const value = str(y.value); return value ? { type: str(y.type, 40) || 'other', value } : null; };
  const groups = [...new Set(list(c.groups?.map?.((g: unknown) => ({ g })), (y) => str(y.g, 60) || null, GROUPS_MAX))];
  return {
    ...blank(c.id.toLowerCase()), v: c.v,
    ...(isId(c.user) ? { user: c.user.toLowerCase() } : {}), ...(c.me === true ? { me: true as const } : {}), ...(c.fav === true ? { fav: true as const } : {}),
    prefix: str(c.prefix, 40), first: str(c.first), middle: str(c.middle), last: str(c.last), suffix: str(c.suffix, 40),
    nick: str(c.nick), org: str(c.org), dept: str(c.dept), title: str(c.title),
    phones: list(c.phones, entry), emails: list(c.emails, entry),
    addresses: list(c.addresses, (y) => { const a = { type: str(y.type, 40) || 'home', street: str(y.street, 400), city: str(y.city), region: str(y.region), zip: str(y.zip, 40), country: str(y.country) }; return a.street || a.city || a.region || a.zip || a.country ? a : null; }),
    socials: list(c.socials, (y) => { const value = str(y.value, 400); return value ? { kind: str(y.kind, 40).toLowerCase() || 'web', value } : null; }),
    bday: day(c.bday), dates: list(c.dates, (y) => { const value = day(y.value); return value ? { type: str(y.type, 40) || 'other', value } : null; }),
    note: str(c.note, NOTE_MAX),
    extras: list(c.extras, (y) => { const label = str(y.label, 60), value = str(y.value, 400); return label && value ? { label, value } : null; }),
    groups,
    ...(photoOk(c.photo) ? { photo: c.photo } : {}),
  };
}

/** The name somebody wrote on a card: the name parts, the nickname or the company. '' when none of them. */
export const ownName = (c: Card): string => [c.prefix, c.first, c.middle, c.last, c.suffix].filter(Boolean).join(' ') || c.nick || c.org;
/** The name a card goes by: the name on it, or else a mail address or a number. '' when there is nothing at all. */
export const nameOf = (c: Card): string => ownName(c) || c.emails[0]?.value || c.phones[0]?.value || '';
/** What the list sorts by: the family name first, where there is one. */
export const sortKey = (c: Card): string => ([c.last, c.first, c.middle].filter(Boolean).join(' ') || nameOf(c)).toLocaleLowerCase();
/** Has nothing in it that anybody typed. */
export const empty = (c: Card): boolean => !nameOf(c) && !c.addresses.length && !c.socials.length && !c.bday && !c.note && !c.extras.length && !c.title && !c.dept;

// ---------- links to other networks ----------
export interface Network { id: string; name: string; /** The address of somebody there; {u} is their name. None: there are no addresses there. */ url?: string; /** How a pasted address is known: the host, and what goes before the name. */ host?: RegExp; hint: string; phone?: true }
export const NETWORKS: Network[] = [
  { id: 'gatecape', name: 'GateCape', url: 'https://gatecape.app/profiles/{u}', host: /^(?:www\.)?(?:gatecape\.app|getcapetown\.app)\/profiles\/@?([^/?#]+)/i, hint: 'username' },
  { id: 'telegram', name: 'Telegram', url: 'https://t.me/{u}', host: /^(?:www\.)?(?:t\.me|telegram\.me)\/@?([^/?#]+)/i, hint: 'username' },
  { id: 'whatsapp', name: 'WhatsApp', url: 'https://wa.me/{u}', host: /^(?:www\.)?wa\.me\/\+?([0-9]+)/i, hint: 'phone number', phone: true },
  { id: 'signal', name: 'Signal', hint: 'phone number or username' },
  { id: 'viber', name: 'Viber', hint: 'phone number' },
  { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/{u}', host: /^(?:www\.)?instagram\.com\/@?([^/?#]+)/i, hint: 'username' },
  { id: 'facebook', name: 'Facebook', url: 'https://www.facebook.com/{u}', host: /^(?:www\.|m\.)?(?:facebook|fb)\.com\/([^/?#]+)/i, hint: 'username' },
  { id: 'x', name: 'X', url: 'https://x.com/{u}', host: /^(?:www\.)?(?:x|twitter)\.com\/@?([^/?#]+)/i, hint: 'username' },
  { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com/in/{u}', host: /^(?:[a-z]+\.)?linkedin\.com\/in\/([^/?#]+)/i, hint: 'name in the address' },
  { id: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com/@{u}', host: /^(?:www\.)?tiktok\.com\/@([^/?#]+)/i, hint: 'username' },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/@{u}', host: /^(?:www\.|m\.)?youtube\.com\/@([^/?#]+)/i, hint: 'channel name' },
  { id: 'threads', name: 'Threads', url: 'https://www.threads.net/@{u}', host: /^(?:www\.)?threads\.(?:net|com)\/@([^/?#]+)/i, hint: 'username' },
  { id: 'snapchat', name: 'Snapchat', url: 'https://www.snapchat.com/add/{u}', host: /^(?:www\.)?snapchat\.com\/add\/([^/?#]+)/i, hint: 'username' },
  { id: 'github', name: 'GitHub', url: 'https://github.com/{u}', host: /^(?:www\.)?github\.com\/([^/?#]+)\/?$/i, hint: 'username' },
  { id: 'patreon', name: 'Patreon', url: 'https://www.patreon.com/{u}', host: /^(?:www\.)?patreon\.com\/([^/?#]+)/i, hint: 'page name' },
  { id: 'discord', name: 'Discord', hint: 'username' },
  { id: 'skype', name: 'Skype', hint: 'name' },
  { id: 'web', name: 'Web site', hint: 'address' },
];
export const network = (kind: string): Network | undefined => NETWORKS.find((n) => n.id === kind);
export const networkName = (kind: string): string => network(kind)?.name ?? kind;
/** A web address as a browser may open it, or null. Only http and https: nothing that runs. */
export function webAddress(x: string): string | null {
  const s = x.trim(), full = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : /^[^\s/]+\.[a-z]{2,}(?:[/?#]|$)/i.test(s) ? `https://${s}` : '';
  try { const u = new URL(full); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null; } catch { return null; }
}
/** Where a link leads, or null where there is no address for it (Signal, Discord): then it is shown as text. */
export function socialUrl(s: Social): string | null {
  const v = s.value.trim(), n = network(s.kind);
  if (/^https?:/i.test(v) || s.kind === 'web') return webAddress(v);
  if (!n?.url) return null;
  const u = n.phone ? v.replace(/\D/g, '') : v.replace(/^@/, '');
  return u && /^[^\s/?#]+$/.test(u) ? n.url.replace('{u}', encodeURIComponent(u)) : null;
}
/** A pasted address or a typed name, as a link of the network it belongs to. */
export function social(kind: string, value: string): Social {
  const v = value.trim(), bare = v.replace(/^https?:\/\//i, '');
  if (/^https?:\/\//i.test(v) || kind === 'web') for (const n of NETWORKS) { const m = n.host?.exec(bare); if (m) { let u = m[1]; try { u = decodeURIComponent(u); } catch { /* as it is */ } return { kind: n.id, value: u }; } }
  return { kind: kind || 'web', value: v.slice(0, 400) };
}

// ---------- the same person twice ----------
export const mailKey = (v: string): string => v.trim().toLowerCase();
/** The digits of a number. Two numbers are one when the last nine agree: with and without the country's code. */
export const phoneKey = (v: string): string => { const d = v.replace(/\D/g, ''); return d.length >= 7 ? d.slice(-9) : ''; };
const nameKey = (c: Card): string => [c.first, c.middle, c.last].filter(Boolean).join(' ').toLocaleLowerCase().replace(/\s+/g, ' ');
/** What two cards of one person share: a mail address, a phone number, the person in the messenger, or the whole name. */
export function keysOf(c: Card): string[] {
  const k = [...c.emails.map((e) => `m:${mailKey(e.value)}`), ...c.phones.map((p) => phoneKey(p.value)).filter(Boolean).map((p) => `p:${p}`)];
  if (c.user) k.push(`u:${c.user}`);
  const n = nameKey(c);
  if (n && n.includes(' ')) k.push(`n:${n}`);
  return k;
}
/** Two cards with one name are two people when both have phones or mail and none of them agree. */
function same(a: Card, b: Card): boolean {
  if (a.user && b.user && a.user !== b.user) return false;
  const ka = keysOf(a), kb = new Set(keysOf(b));
  if (ka.some((k) => !k.startsWith('n:') && kb.has(k))) return true;
  const told = (c: Card) => c.emails.length + c.phones.length > 0;
  return ka.some((k) => k.startsWith('n:') && kb.has(k)) && !(told(a) && told(b));
}
/** Cards that are one person, in groups of two or more. The person's own card is never joined with another. */
export function doubles(cards: Card[]): Card[][] {
  const by = new Map<string, number[]>(), live = cards.filter((c) => !c.gone && !c.me), parent = live.map((_, i) => i);
  const top = (i: number): number => (parent[i] === i ? i : (parent[i] = top(parent[i])));
  live.forEach((c, i) => { for (const k of keysOf(c)) { const l = by.get(k); if (l) l.push(i); else by.set(k, [i]); } });
  for (const l of by.values()) for (let i = 1; i < l.length; i++) if (same(live[l[0]], live[l[i]])) parent[top(l[i])] = top(l[0]);
  const sets = new Map<number, Card[]>();
  live.forEach((c, i) => { const t = top(i); sets.set(t, [...(sets.get(t) ?? []), c]); });
  return [...sets.values()].filter((s) => s.length > 1);
}
/** The card among `cards` that is the same person as `c`, if any. `index`: keysOf of all of them, made once for many questions. */
export function indexOf(cards: Card[]): Map<string, Card> { const m = new Map<string, Card>(); for (const c of cards) if (!c.gone && !c.me) for (const k of keysOf(c)) if (!m.has(k)) m.set(k, c); return m; }
export function twin(c: Card, index: Map<string, Card>): Card | undefined {
  for (const k of keysOf(c)) { const o = index.get(k); if (o && o.id !== c.id && same(c, o)) return o; }
  return undefined;
}
const addAll = <T>(into: T[], more: T[], key: (x: T) => string): T[] => { const have = new Set(into.map(key)), out = [...into]; for (const x of more) { const k = key(x); if (!have.has(k) && out.length < LIST_MAX) { have.add(k); out.push(x); } } return out; };
/** `more` joined into `c`: what `c` has stays, what it lacks is added. Nothing is removed. */
export function join(c: Card, more: Card): Card {
  const out: Card = { ...c };
  for (const f of ['prefix', 'first', 'middle', 'last', 'suffix', 'nick', 'org', 'dept', 'title', 'bday'] as const) if (!out[f]) out[f] = more[f];
  // A name is taken whole or not at all: never the first name of one and the family name of the other.
  if (c.first || c.last) { out.first = c.first; out.middle = c.middle; out.last = c.last; out.prefix = c.prefix; out.suffix = c.suffix; }
  out.phones = addAll(c.phones, more.phones, (p) => phoneKey(p.value) || p.value);
  out.emails = addAll(c.emails, more.emails, (e) => mailKey(e.value));
  out.addresses = addAll(c.addresses, more.addresses, (a) => [a.street, a.city, a.zip, a.country].join('|').toLowerCase());
  out.socials = addAll(c.socials, more.socials, (s) => `${s.kind}:${s.value.toLowerCase()}`);
  out.dates = addAll(c.dates, more.dates, (d) => `${d.type}:${d.value}`);
  out.extras = addAll(c.extras, more.extras, (e) => `${e.label}:${e.value}`.toLowerCase());
  out.groups = [...new Set([...c.groups, ...more.groups])].slice(0, GROUPS_MAX);
  if (more.note && !c.note.includes(more.note)) out.note = [c.note, more.note].filter(Boolean).join('\n').slice(0, NOTE_MAX);
  if (!out.photo && more.photo) out.photo = more.photo;
  if (!out.user && more.user) out.user = more.user;
  if (more.fav) out.fav = true;
  return out;
}
/** Whether joining `more` into `c` would add anything. */
export const adds = (c: Card, more: Card): boolean => JSON.stringify({ ...join(c, more), v: 0 }) !== JSON.stringify({ ...c, v: 0 });

// ---------- days ----------
/** The next time a day of the year comes round, from today on, and how old somebody becomes then. */
export function nextDay(value: string, today = new Date()): { at: Date; in: number; age?: number } | null {
  const m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const on = (y: number) => { const d = new Date(y, +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 ? d : new Date(y, 2, 1); };
  let at = on(t.getFullYear());
  if (at < t) at = on(t.getFullYear() + 1);
  return { at, in: Math.round((at.getTime() - t.getTime()) / DAY), ...(m[1] !== '-' ? { age: at.getFullYear() - +m[1] } : {}) };
}
/**
 * The days of the cards that fall between two moments, for the Calendar: birthdays and the other days of a card, once
 * for every year in between. 29 February is 1 March in a year without one, as in nextDay. `years`: how many it is then,
 * when the year is known.
 */
export function daysIn(cards: Card[], from: number, to: number): { card: Card; birthday: boolean; what: string; at: number; years?: number }[] {
  const out: { card: Card; birthday: boolean; what: string; at: number; years?: number }[] = [];
  if (!(to > from) || to - from > 400 * DAY) return out;
  const y0 = new Date(from).getFullYear(), y1 = new Date(to).getFullYear();
  for (const card of cards) {
    if (card.gone || card.me) continue;
    for (const d of [...(card.bday ? [{ birthday: true, what: 'Birthday', value: card.bday }] : []), ...card.dates.map((x) => ({ birthday: false, what: typeName(x.type), value: x.value }))]) {
      const m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(d.value);
      if (!m) continue;
      for (let y = y0; y <= y1; y++) {
        let day = new Date(y, +m[2] - 1, +m[3]);
        if (day.getMonth() !== +m[2] - 1) day = new Date(y, 2, 1);
        const at = day.getTime(), years = m[1] === '-' ? undefined : y - +m[1];
        // Nobody has a birthday before being born.
        if (at >= from && at < to && (years === undefined || years >= 0)) out.push({ card, birthday: d.birthday, what: d.what, at, ...(years ? { years } : {}) });
      }
    }
  }
  return out;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayWords = (value: string): string => { const m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(value); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]}${m[1] === '-' ? '' : ` ${m[1]}`}` : value; };
