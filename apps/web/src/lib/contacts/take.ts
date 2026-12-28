// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { squarePhoto } from '../photo';
import { adds, indexOf, join, twin, type Card } from './card';
import { saveCards } from './store';
import type { RawPhoto } from './vcard';

/**
 * Taking cards from outside (a file of an address book, a .vcf in a chat) into the cards that are here. First it is
 * weighed: which are new, which add to a card here, which bring nothing. Only then, and only when the person says so,
 * are they kept. Nothing from outside is ever kept by itself, and nothing of the person's is removed or replaced.
 */
export interface Found { cards: Card[]; photos: Map<string, RawPhoto>; skipped: number; files: string[] }
export interface Plan { fresh: Card[]; grown: Card[]; same: number; /** For each card that will be kept: the cards of the file it is made of. */ from: Map<string, string[]> }

export function weigh(found: Found, have: Card[]): Plan {
  // One's own card is not a card of the list: nothing from outside is ever joined to it.
  const index = indexOf(have.filter((c) => !c.me && !c.gone)), fresh: Card[] = [], grown = new Map<string, Card>(), from = new Map<string, string[]>();
  let same = 0;
  for (const c of found.cards) {
    const t = twin(c, index), base = t ? grown.get(t.id) ?? t : undefined;
    if (!base) { fresh.push(c); for (const [k, v] of indexOf([c])) if (!index.has(k)) index.set(k, v); from.set(c.id, [c.id]); continue; }
    const isNew = fresh.includes(base);
    // The picture is made small when the cards are kept; a card that only brings a picture counts as adding something.
    if (!adds(base, c) && !(found.photos.has(c.id) && !base.photo)) { if (!isNew) same++; continue; }
    const j = join(base, c);
    from.set(base.id, [...(from.get(base.id) ?? []), c.id]);
    if (isNew) fresh[fresh.indexOf(base)] = j; else grown.set(base.id, j);
    for (const k of indexOf([j]).keys()) if (index.get(k)?.id === j.id || !index.has(k)) index.set(k, j);
  }
  return { fresh, grown: [...grown.values()], same, from };
}

const LABELS: Record<string, string> = { prefix: 'Title', first: 'First name', middle: 'Middle name', last: 'Last name', suffix: 'Suffix', nick: 'Nickname', org: 'Company', dept: 'Department', title: 'Job title', bday: 'Birthday', note: 'Note', phones: 'Phone', emails: 'Mail', addresses: 'Address', socials: 'Link', dates: 'Day', extras: 'Field', groups: 'Group', fav: 'Favourite' };
const words = (x: unknown): string => (typeof x === 'string' ? x : x && typeof x === 'object' ? Object.entries(x).filter(([k, v]) => k !== 'type' && typeof v === 'string' && v).map(([, v]) => v).join(', ') : String(x));
/** What a card would get, line by line, in words: for showing before somebody else's file may add to a card that is here. */
export function added(was: Card, now: Card, picture = false): string[] {
  const out: string[] = [], a = was as unknown as Record<string, unknown>, b = now as unknown as Record<string, unknown>;
  for (const k of Object.keys(LABELS)) {
    const x = a[k], y = b[k];
    if (Array.isArray(y)) { const had = new Set((Array.isArray(x) ? x : []).map((i) => JSON.stringify(i))); for (const i of y) if (!had.has(JSON.stringify(i))) out.push(`${LABELS[k]}: ${words(i)}`); }
    else if (y && JSON.stringify(x) !== JSON.stringify(y)) out.push(`${LABELS[k]}: ${words(y)}`);
  }
  if (picture && !was.photo) out.push('A picture');
  // Whatever else differs is said too, so that nothing is added unseen.
  if (!out.length && adds(was, now)) out.push('Other details');
  return out;
}

const bytesOf = (b64: string): Uint8Array<ArrayBuffer> => { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
/** Keeps what was weighed. `group`: a group for all of them. `say`: how far it is. Returns the cards as they are kept. */
export async function keep(found: Found, plan: Plan, group = '', say: (step: string) => void = () => {}): Promise<Card[]> {
  const g = group.trim().slice(0, 60), list = [...plan.fresh, ...plan.grown].map((c) => (g && !c.groups.includes(g) ? { ...c, groups: [...c.groups, g] } : { ...c }));
  const need = list.filter((c) => !c.photo && (plan.from.get(c.id) ?? []).some((id) => found.photos.has(id)));
  let n = 0;
  for (const c of need) {
    say(`Pictures: ${++n} of ${need.length}`);
    const raw = found.photos.get((plan.from.get(c.id) ?? []).find((id) => found.photos.has(id))!)!;
    // A picture that cannot be read is left out; the card comes all the same.
    c.photo = await squarePhoto(new Blob([bytesOf(raw.b64)], { type: raw.mime })).catch(() => undefined);
  }
  const out: Card[] = [];
  for (let i = 0; i < list.length; i += 500) { say(`Saving: ${Math.min(i + 500, list.length)} of ${list.length}`); out.push(...await saveCards(list.slice(i, i + 500))); }
  return out;
}
