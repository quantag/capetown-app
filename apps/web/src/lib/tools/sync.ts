// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { toolsChanged, type ToolItem } from './changed';
import type { DocSync } from './docs';

import { sshItems, takeSsh } from '../ssh/store';
import { diskItems, takeDisk } from '../disk/chats';
import { mailItems, takeMail } from '../mail/store';
import { takeWeather, weatherItems } from '../weather/store';
import { takeVpn, vpnItems } from '../vpn/store';

/**
 * The settings of the tools on all of a person's devices: the servers of the SSH client with the names of its keys,
 * the mailboxes of Mail, the towns of Weather. They travel over the hidden own-devices group like the Vault and the
 * calendar, end-to-end encrypted, and to nobody else; GateCape's server sees neither what they are nor that they are
 * settings. A device that is linked gets all of them (engine.sendHistory).
 *
 * No secret is among them. A password or a private key is in the Vault, which has its own way to the other devices and
 * its own two keys; here is only the id of its entry. Each store decides what it takes from another device and what it
 * keeps to itself (takeSsh, takeMail, takeWeather): this file only carries.
 *
 * To add a tool: give its store `items` and `take` like the three here, call `touched()` (./changed) where it changes,
 * and name it in TOOLS.
 *
 * Documents (spreadsheets, tapes of the Pocket Synth, the cards of Contacts) are larger or many and go by ./docs.ts: in the lists here they stand with
 * their version only, and a device asks with `want` for the ones it lacks. The choices of the app and
 * what the games hold (./kept.ts) go the same way.
 */
export type ToolsWire = {
  t: 'tools'; list?: ToolItem[];
  /** What this device has, in a few letters: who has something else sends all. */
  ask?: string;
  /** Documents this device asks for whole. */
  want?: { k: string; id: string }[];
  /** Documents that were asked for and do not come: too large to travel, or no longer there. */
  none?: { k: string; id: string }[];
};

const TOOLS: { items: () => Promise<ToolItem[]>; take: (list: ToolItem[]) => Promise<boolean> }[] = [
  { items: sshItems, take: takeSsh },
  { items: mailItems, take: takeMail },
  { items: weatherItems, take: takeWeather },
  { items: vpnItems, take: takeVpn },
  // How a device puts files of chats on the Disk, and whether it does.
  { items: diskItems, take: takeDisk },
  // The Monitor's store comes when it is needed, not with the messenger: every app is downloaded when it is opened.
  { items: async () => (await import('../monitor/store')).monitorItems(), take: async (list) => (await import('../monitor/store')).takeMonitor(list) },
  // The calendars a person follows by address (lib/calendar/subs.ts), fetched like the Monitor's store.
  { items: async () => (await import('../calendar/subs')).subItems(), take: async (list) => (list.some((i) => i.k === 'calendar.sub') ? (await import('../calendar/subs')).takeSubs(list) : false) },
  // The place and switches of Astro.
  { items: async () => (await import('../astro/store')).astroItems(), take: async (list) => (list.some((i) => i.k === 'astro') ? (await import('../astro/store')).takeAstro(list) : false) },
  // Loaded when it is needed: the Tester's store is no part of the first download.
  { items: async () => (await import('../tester/store')).testerItems(), take: async (list) => (list.some((i) => i.k === 'tester.suite') ? (await import('../tester/store')).takeTester(list) : false) },
  { items: async () => (await import('../projects/store')).projectItems(), take: async (list) => (list.some((i) => i.k === 'project') ? (await import('../projects/store')).takeProjects(list) : false) },
  // The databases of DB, their kept statements and certificates; loaded when needed, like the Tester's.
  { items: async () => (await import('../db/store')).dbItems(), take: async (list) => (list.some((i) => i.k.startsWith('db.')) ? (await import('../db/store')).takeDb(list) : false) },
  // The accounts of Git and the name in one's commits; the tokens are in the Vault, the repositories on the Disk.
  { items: async () => (await import('../git/store')).gitItems(), take: async (list) => (list.some((i) => i.k.startsWith('git.')) ? (await import('../git/store')).takeGit(list) : false) },
  // The signatures kept in the PDFs tool; its store is fetched when needed.
  { items: async () => (await import('../pdf/store')).pdfItems(), take: async (list) => (list.some((i) => i.k === 'pdf.signs') ? (await import('../pdf/store')).takePdf(list) : false) },
  // The shelf of eBook: which books, where the person stopped, the bookmarks. The files of the books stay on their device.
  { items: async () => (await import('../ebook/store')).ebookItems(), take: async (list) => (list.some((i) => i.k === 'ebook') ? (await import('../ebook/store')).takeEbook(list) : false) },
  // The person's details in Food (weight, height, country); the diary itself goes with the documents below.
  { items: async () => (await import('../food/store')).meItems(), take: async (list) => (list.some((i) => i.k === 'food.me') ? (await import('../food/store')).takeMe(list) : false) },
  // What Convert was last set to: formats, quality, size.
  { items: async () => (await import('../convert/store')).convertItems(), take: async (list) => (list.some((i) => i.k === 'convert') ? (await import('../convert/store')).takeConvert(list) : false) },
  // What the Tuner is set to: the instrument, its tuning, the pitch of A.
  { items: async () => (await import('../tuner/store')).tunerItems(), take: async (list) => (list.some((i) => i.k === 'tuner') ? (await import('../tuner/store')).takeTuner(list) : false) },
  // The settings of DJ, and the cue points and beats of tracks by their fingerprints.
  { items: async () => (await import('../dj/store')).djItems(), take: async (list) => (list.some((i) => i.k === 'dj' || i.k === 'dj.track') ? (await import('../dj/store')).takeDj(list) : false) },
  // The worksheets of Math; loaded when needed.
  { items: async () => (await import('../math/store')).mathItems(), take: async (list) => (list.some((i) => i.k === 'math.sheet') ? (await import('../math/store')).takeMath(list) : false) },
  // The cars somebody marked in Cars; loaded when needed.
  { items: async () => (await import('../cars/store')).carItems(), take: async (list) => (list.some((i) => i.k === 'cars') ? (await import('../cars/store')).takeCars(list) : false) },
  // The AIs, chats and characters of MultiAI, and which entry of the Vault holds which key; its topics go with the documents below.
  { items: async () => (await import('../multiai/store')).multiAiItems(), take: async (list) => (list.some((i) => i.k.startsWith('multiai.')) ? (await import('../multiai/store')).takeMultiAi(list) : false) },
];
// The stores of the documents and ./kept.ts are fetched when first needed: they bring the formulas of the spreadsheet
// and the sounds of the games along, which the first download of the app does without.
let docs: Promise<DocSync[]> | null = null;
const DOCS = (): Promise<DocSync[]> => (docs ??= Promise.all([import('../sheet/sheet').then((m) => m.sheetDocs), import('../synth/store').then((m) => m.tapeDocs), import('../paper/store').then((m) => m.paperDocs), import('../slides/store').then((m) => m.deckDocs), import('../boomedit/store').then((m) => m.mapDocs), import('../contacts/store').then((m) => m.contactDocs), import('../food/store').then((m) => m.foodDocs), import('../multiai/store').then((m) => m.topicDocs), import('../stickers/store').then((m) => m.stickerDocs), import('../code/store').then((m) => m.codeDocs), import('./kept').then((m) => m.keptDocs)]).catch((e) => { docs = null; throw e; }));
const OWED = 'tools-owed', PIECE = 100_000, ITEMS_MAX = 5000, WANT_MAX = 12;

/** Something changed here and has not gone out yet. Kept, so that a closed app sends it at its next start. */
let dirty = 0;
toolsChanged.add(() => { dirty++; void secureSet(OWED, true).catch(() => {}); });

async function all(): Promise<ToolItem[]> {
  const lists = await Promise.all(TOOLS.map((t) => t.items().catch((e) => { console.warn('a tool did not give its settings', e); return [] as ToolItem[]; })));
  return lists.flat();
}
/**
 * The documents, each with its version and no more. `whole`: a kind of many small things (the cards of Contacts) gives
 * them as they are, so that a device that lacks them need not ask for each one.
 */
async function heads(whole = false): Promise<ToolItem[]> {
  const lists = await Promise.all((await DOCS()).map((d) => ((whole && d.whole) || d.heads)().catch((e) => { console.warn('the documents of a tool could not be listed', e); return [] as ToolItem[]; })));
  return lists.flat();
}
function pack(items: ToolItem[], last: Partial<ToolsWire> = {}, each: Partial<ToolsWire> = {}): ToolsWire[] {
  const pieces: ToolsWire[] = [];
  let part: ToolItem[] = [], size = 0;
  for (const i of items) { const n = JSON.stringify(i).length; if (part.length && size + n > PIECE) { pieces.push({ t: 'tools', list: part, ...each }); part = []; size = 0; } part.push(i); size += n; }
  pieces.push({ t: 'tools', list: part, ...each, ...last });
  return pieces;
}
/** Equal on two devices that hold the same. The keys of servers are left out: a device keeps its own where they differ. */
function mark(items: ToolItem[]): string {
  let h = 0x811c9dc5, n = 0;
  for (const s of items.filter((i) => i.k !== 'ssh.host').map((i) => `${i.k}:${i.id}:${i.v}${i.gone ? 'x' : ''}`).sort()) { n++; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; }
  return `${n}.${h.toString(36)}`;
}
export const toolsQuestion = async (): Promise<ToolsWire> => ({ t: 'tools', ask: mark([...(await all()), ...(await heads())]) });

/**
 * What to send my other devices now, in pieces, and what to call once all of it went out. Null: nothing. `every`: all
 * lists and which documents there are, also when nothing changed here (for a device that was just linked, or one that
 * asked). `ask`: the last piece carries what this device has, so that the other one sends back what is missing here.
 * Otherwise: the lists when one of them changed, and each document that changed, whole.
 */
export async function outgoingTools(every: boolean, ask = false): Promise<{ pieces: ToolsWire[]; done: () => Promise<void> } | null> {
  const at = dirty, lists = every || !!dirty || (await secureGet<boolean>(OWED).catch(() => false)) === true;
  // Something that changed again while this was on its way is still owed.
  const sent = async () => { if (lists && dirty === at) { dirty = 0; await secureSet(OWED, false); } };
  if (every) {
    const items = [...(await all()), ...(await heads(true))];
    return items.length ? { pieces: pack(items, ask ? { ask: mark(items) } : {}), done: sent } : null;
  }
  const owed = await Promise.all((await DOCS()).map((d) => d.owed().catch((e) => { console.warn('the documents of a tool could not be read', e); return { items: [] as ToolItem[], done: async () => {} }; })));
  const items = [...(lists ? await all() : []), ...owed.flatMap((o) => o.items)];
  if (!lists && !owed.some((o) => o.items.length)) { for (const o of owed) await o.done(); return null; }
  return { pieces: items.length ? pack(items) : [], done: async () => { await sent(); for (const o of owed) await o.done(); } };
}

/** Documents asked for and not here yet, by kind and id; asked a few at a time. `skip`: said not to come, in this visit. */
const wanted = new Map<string, { k: string; id: string }>(), asking = new Set<string>(), skip = new Set<string>();
let askedAt = 0;
const WANT_WAIT = 120_000;
function nextWant(): ToolsWire[] {
  // The device that was asked went away: the question is asked again, of whoever is there.
  if (asking.size && Date.now() - askedAt > WANT_WAIT) asking.clear();
  if (asking.size || !wanted.size) return [];
  const want = [...wanted.values()].slice(0, WANT_MAX);
  for (const x of want) asking.add(`${x.k}:${x.id}`);
  askedAt = Date.now();
  return [{ t: 'tools', want }];
}

/**
 * Something from another device of mine. `answer`: that device asked and has something else than this one; 'all' sends
 * everything here and asks back, 'rest' sends everything and asks nothing (so two devices never go on asking).
 */
export async function receiveTools(w: ToolsWire): Promise<{ changed: boolean; answer: false | 'all' | 'rest'; reply: ToolsWire[] }> {
  const list = (Array.isArray(w.list) ? w.list.slice(0, ITEMS_MAX) : []).filter((i): i is ToolItem => !!i && typeof i === 'object' && typeof i.k === 'string' && typeof i.id === 'string' && typeof i.v === 'number');
  let changed = false;
  const reply: ToolsWire[] = [];
  if (list.length) {
    for (const t of TOOLS) changed = (await t.take(list).catch((e) => { console.warn('settings of a tool from another device were not taken', e); return false; })) || changed;
    for (const d of await DOCS()) {
      const got = await d.take(list).catch((e) => { console.warn('documents of a tool from another device were not taken', e); return { changed: false, want: [] as string[] }; });
      changed = got.changed || changed;
      for (const id of got.want) if (!skip.has(`${d.k}:${id}`)) wanted.set(`${d.k}:${id}`, { k: d.k, id });
    }
    // What came whole is no longer waited for, taken or not.
    for (const i of list) if (i.d !== undefined || i.gone) { wanted.delete(`${i.k}:${i.id}`); asking.delete(`${i.k}:${i.id}`); }
  }
  const pairs = (x: unknown) => (Array.isArray(x) ? x.slice(0, WANT_MAX).filter((p): p is { k: string; id: string } => !!p && typeof p.k === 'string' && typeof p.id === 'string') : []);
  for (const x of pairs(w.none)) { const key = `${x.k}:${x.id}`; if (asking.has(key)) { asking.delete(key); wanted.delete(key); skip.add(key); } }
  if (list.length || w.none) reply.push(...nextWant());
  if (Array.isArray(w.want)) {
    const want = pairs(w.want), none: { k: string; id: string }[] = [];
    for (const d of await DOCS()) {
      const ids = want.filter((x) => x.k === d.k).map((x) => x.id), items = await d.full(ids).catch(() => [] as ToolItem[]);
      // One document a piece: a piece that is lost on the way costs one document.
      for (const i of items) reply.push({ t: 'tools', list: [i] });
      none.push(...ids.filter((id) => !items.some((i) => i.id === id)).map((id) => ({ k: d.k, id })));
    }
    if (none.length) reply.push({ t: 'tools', none });
  }
  if (typeof w.ask !== 'string') return { changed, answer: false, reply };
  const mine = [...(await all()), ...(await heads())];
  return { changed, answer: !mine.length || mark(mine) === w.ask ? false : list.length ? 'rest' : 'all', reply };
}
