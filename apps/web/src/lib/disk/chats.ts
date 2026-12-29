// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, ApiError, NetworkError } from '../api';
import { safeMime } from '../attachments';
import { uuid } from '../bytes';
import type { Message } from '../engine';
import { kvGet, kvSet, secureGet, secureSet } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';
import type { Slot } from './inbox';

/**
 * The files of chats go to the folder Attachments on the person's Disk by themselves: what they send and what they
 * get. The messenger says which messages have come and which were taken back; this file does the rest, with what
 * ./inbox.ts gives it, and never asks for the Vault. The bytes are not sent again: the server gives the upload of the
 * chat a second name. All devices of the person do this for every file, and the server takes each one once.
 *
 * It begins when the Disk was opened once (keepSlot). What waits is a list of message ids: a message that is deleted
 * before its turn is simply not there any more. A Disk with no room for it leaves the rest waiting, and the chat goes
 * on as ever.
 */
/** What the messenger tells about its messages (engine.ts sets it). */
export const chat: { message: (id: string) => Promise<Message | undefined>; /** Whether the file of this message is one to keep. */ fits: (m: Message) => boolean; /** The messages with files of the last weeks. */ recent: (since: number) => Promise<string[]> } =
  { message: async () => undefined, fits: () => false, recent: async () => [] };

const SLOT = 'disk-slot', SWITCH = 'disk-chats', TODO = 'diskChats', WEEKS = 30 * 86_400_000, MANY = 25, LIMIT = 6000;
/** `add`: messages whose files are to go in. `drop`: files that were deleted from a chat for everybody, each as its sender and its upload. `swept`: the Disk for which the older messages were looked through. `full`: how many found no room. */
interface Todo { add: string[]; drop: string[]; swept?: string; full?: number }
const todo = async (): Promise<Todo> => { const t = await kvGet<Partial<Todo>>(TODO).catch(() => undefined); return { ...t, add: t?.add ?? [], drop: t?.drop ?? [] }; };
let queue: Promise<unknown> = Promise.resolve();
const turn = <R>(f: () => Promise<R>): Promise<R> => { const p = queue.then(f, f); queue = p.catch(() => {}); return p; };
const change = (f: (t: Todo) => void) => turn(async () => { const t = await todo(); f(t); t.add = [...new Set(t.add)].slice(-LIMIT); t.drop = [...new Set(t.drop)].slice(-LIMIT); await kvSet(TODO, t); });

const B32 = /^[A-Za-z0-9+/]{43}=$/;
/** The id of an upload, as the server knows them. A message can say anything here, and one such would make the server refuse a whole request. */
const UPLOAD = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isSlot = (x: any): x is Slot => !!x && typeof x === 'object' && typeof x.kid === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(x.kid) && B32.test(x.pub) && B32.test(x.s);
const slot = async (): Promise<Slot | null> => { const s = await secureGet<Slot>(SLOT).catch(() => undefined); return isSlot(s) ? s : null; };

// ---------- the switch, on unless the person turns it off ----------
interface Switch { off: boolean; v: number }
const choice = async (): Promise<Switch | null> => (await secureGet<Switch>(SWITCH).catch(() => undefined)) ?? null;
export const chatsOn = async (): Promise<boolean> => !(await choice())?.off;
export async function setChatsOn(on: boolean): Promise<void> {
  await secureSet(SWITCH, { off: !on, v: Date.now() } satisfies Switch);
  touched();
  if (on) soon();
}

// ---------- on all of the person's devices (../tools/sync.ts) ----------
/** The Disk was opened here: this device can put files in from now on, and the others learn how. */
export async function keepSlot(s: Slot): Promise<void> {
  const had = await slot();
  if (had?.kid !== s.kid || had.pub !== s.pub || had.s !== s.s) { await secureSet(SLOT, { kid: s.kid, pub: s.pub, s: s.s }); touched(); }
  soon();
}
export async function diskItems(): Promise<ToolItem[]> {
  const s = await slot(), c = await choice();
  return [...(s ? [{ k: 'disk', id: 'slot', v: 1, d: s }] : []), ...(c ? [{ k: 'disk', id: 'chats', v: c.v, d: { off: c.off } }] : [])];
}
export async function takeDisk(list: ToolItem[]): Promise<boolean> {
  let changed = false;
  for (const i of list) {
    if (i.k !== 'disk' || !sound(i.v)) continue;
    // One account has one Disk, and its slot never changes: what this device has stays.
    if (i.id === 'slot' && isSlot(i.d) && !(await slot())) { await secureSet(SLOT, { kid: i.d.kid, pub: i.d.pub, s: i.d.s }); changed = true; }
    if (i.id === 'chats' && typeof (i.d as any)?.off === 'boolean' && i.v > ((await choice())?.v ?? 0)) { await secureSet(SWITCH, { off: (i.d as Switch).off, v: i.v } satisfies Switch); changed = true; }
  }
  if (changed) { arrived(); soon(); }
  return changed;
}

// ---------- what the messenger says ----------
/** Messages with files have come, or were sent. */
export async function note(ids: string[]): Promise<void> {
  if (!ids.length || !(await slot()) || !(await chatsOn())) return; // the first opening of the Disk looks through the last weeks
  await change((t) => { t.add.push(...ids); });
  soon();
}
/** Files that were deleted from their chat for everybody: they go from the Disk too, those that came from this sender. */
export async function takenBack(files: { from: string; id: string }[]): Promise<void> {
  const ids = files.filter((f) => UPLOAD.test(f.id));
  if (!ids.length || !(await slot())) return;
  await change((t) => { t.drop.push(...ids.map((f) => `${f.from} ${f.id}`)); });
  soon();
}
/** Something was deleted from the Disk: what waited for room is tried again. */
export const roomMade = (): void => soon();
/** How many files of chats found no room on the Disk. */
export const waiting = async (): Promise<number> => { const t = await todo(); return Math.min(t.full ?? 0, t.add.length); };

let timer: ReturnType<typeof setTimeout> | undefined;
/** After a moment, so that the photos of an album go in one request. */
const soon = (): void => { clearTimeout(timer); timer = setTimeout(() => { void flush().catch((e) => console.warn('files of chats for the Disk', e)); }, 1500); };

/** "image.jpg" says nothing in a folder with hundreds of them: such names get the day and the time. */
const PLAIN = /^(image|photo|picture|video|movie|file|document|attachment|img|small)([ _-]?\(?\d{1,3}\)?)?$/i;
function nameFor(cleanName: (t: string) => string | null, name: string, at: number): string {
  const n = cleanName(name) ?? 'file', dot = n.lastIndexOf('.'), stem = dot > 0 ? n.slice(0, dot) : n;
  if (!PLAIN.test(stem)) return n;
  const d = new Date(at), two = (x: number) => String(x).padStart(2, '0');
  return `${stem} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}${dot > 0 ? n.slice(dot) : ''}`;
}

/** Sends what waits. Called after a change, and by the messenger whenever it is connected again. */
export const flush = (): Promise<void> => turn(async () => {
  const s = await slot();
  if (!s) return;
  const t = await todo(), on = await chatsOn(), save = () => kvSet(TODO, t);
  try {
    if (on && t.swept !== s.kid) { t.add = [...new Set([...(await chat.recent(Date.now() - WEEKS)), ...t.add])].slice(-LIMIT); t.swept = s.kid; await save(); }
    if (!on && t.add.length) { t.add = []; t.full = 0; await save(); }
    if (!t.add.length && !t.drop.length) return;
    const [{ folderOf, putIn, tagOf }, { ATTACHMENTS, cleanName, readMeta }] = await Promise.all([import('./inbox'), import('./crypto')]);
    // First what was taken back, so that nothing goes in that is to go out.
    while (t.drop.length) {
      const some = t.drop.slice(0, 500);
      await api('POST', '/disk/attachments/drop', { tags: await Promise.all(some.map((x) => { const [from, id] = x.split(' '); return tagOf(s, from, id); })) });
      t.drop = t.drop.slice(some.length); await save();
    }
    const dirId = folderOf(s), later: string[] = [];
    let full: string[] = [];
    while (t.add.length && !full.length) {
      const some = t.add.slice(0, MANY), items: { of: string; tag: string; src: string; id: string; file: string; meta: string }[] = [];
      for (const of of some) {
        const m = await chat.message(of), f = m?.file;
        if (!m || !f || !UPLOAD.test(f.id) || !chat.fits(m)) continue;
        const tag = await tagOf(s, m.from, f.id);
        if (items.some((i) => i.tag === tag)) continue;
        const id = uuid(), file = uuid(), mime = safeMime(f.mime);
        const meta = readMeta({ n: nameFor(cleanName, f.name, m.at), p: dirId, t: m.at, s: f.size, ...(mime === 'application/octet-stream' ? {} : { m: mime }), f: { id: file, key: f.key, nonce: f.nonce, chunk: f.chunk, sha256: f.sha256 } });
        // A file whose key is none cannot be opened in the chat either.
        if (meta) items.push({ of, tag, src: f.id, id, file, meta: await putIn(s, id, meta) });
      }
      if (items.length) {
        const dir = { id: dirId, meta: await putIn(s, dirId, { n: ATTACHMENTS, p: null, t: Date.now() }) };
        const ask = async (l: typeof items) => (await api<{ states: string[] }>('POST', '/disk/attachments', { dir, items: l.map(({ of: _, ...i }) => i) })).states;
        const refused = (e: unknown) => { if (!(e instanceof ApiError && e.status === 400)) throw e; console.warn('files of chats were not taken by the Disk', e); };
        let states: string[] = [];
        try { states = await ask(items); }
        // Something in it is not understood. One by one then: that one is left out, or it would stand in the way for good, and the others go in.
        catch (e) { refused(e); if (items.length > 1) for (const i of items) states.push(...(await ask([i]).catch((x) => { refused(x); return ['no']; }))); }
        items.forEach((i, n) => { if (states[n] === 'full') full.push(i.of); else if (states[n] === 'wait') later.push(i.of); });
      }
      // Those with no room wait at the end, behind newer ones that may be smaller.
      t.add = [...t.add.slice(some.length), ...full]; t.full = full.length ? t.add.length : 0;
      await kvSet(TODO, { ...t, add: [...t.add, ...later] });
    }
    t.add = [...t.add, ...later]; await save();
  } catch (e) {
    // No connection, a server that does not know this yet, or one that asks to wait: at the next occasion.
    if (!(e instanceof NetworkError || (e instanceof ApiError && [404, 409, 429, 500, 502, 503].includes(e.status)))) throw e;
  }
});
