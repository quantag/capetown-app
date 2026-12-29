// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { imageSrc } from '../paper/model';
import { DECK_MAX, NAME_MAX, deckFrom, type Deck, type Item } from './model';
import { fromPptx, type ReadPic } from './pptxRead';
import { PPTX_MIME, toPptx } from './pptxWrite';

/** Files in and out of Slides, in a browser: opening and saving .pptx, and pictures made to fit. */
export const OPENS = `.pptx,${PPTX_MIME}`, FILE_MAX = 60_000_000, FILE_LABEL = 'Presentation file (.pptx)';
/** A picture is kept at most this large: enough for a full screen, small enough that a whole presentation reaches the other devices. */
const SIDE = 1600, SRC_MAX = 420_000;

const decoded = (src: string): Promise<HTMLImageElement> => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('This picture could not be read.')); im.src = src; });
/** A picture as a presentation keeps it, with the part `cut` off its sides. Only one that is here already is read: an address from a file would be a request to a stranger's server. */
export async function fitPicture(src: string, cut?: [number, number, number, number]): Promise<{ src: string; w: number; h: number }> {
  if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(src) && !src.startsWith(`blob:${location.origin}/`)) throw new Error('This picture could not be read.');
  const im = await decoded(src), [l, t, r, b] = cut ?? [0, 0, 0, 0], x = im.naturalWidth * l, y = im.naturalHeight * t, w = Math.max(1, im.naturalWidth * Math.max(0.02, 1 - l - r)), h = Math.max(1, im.naturalHeight * Math.max(0.02, 1 - t - b));
  if (!im.naturalWidth || !im.naturalHeight) throw new Error('This picture could not be read.');
  // A small one stays as it is, a moving GIF moves on. WebP is written anew: many programs that open .pptx do not show it.
  if (!cut && /^data:image\/(png|jpeg|gif);/.test(src) && src.length <= SRC_MAX && Math.max(w, h) <= SIDE * 1.5) return { src, w, h };
  const probe = document.createElement('canvas'); probe.width = probe.height = 48; const g0 = probe.getContext('2d', { willReadFrequently: true })!; g0.drawImage(im, x, y, w, h, 0, 0, 48, 48);
  const clear = !/^data:image\/jpeg/.test(src) && g0.getImageData(0, 0, 48, 48).data.some((v, i) => i % 4 === 3 && v < 250);
  for (let side = Math.min(SIDE, Math.max(w, h)), q = 0.85; side >= 120; side = Math.round(side * 0.75), q = Math.max(0.6, q - 0.07)) {
    const k = side / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d')!.drawImage(im, x, y, w, h, 0, 0, c.width, c.height);
    const out = clear ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', q);
    if (imageSrc(out) && out.length <= SRC_MAX) return { src: out, w, h };
  }
  throw new Error('This picture is too large.');
}
/** A picture file somebody chose, pasted or dropped. */
export async function pictureFile(f: Blob): Promise<{ src: string; w: number; h: number }> {
  if (!/^image\/(png|jpeg|gif|webp|bmp|avif|heic|heif)$/.test(f.type)) throw new Error('Only pictures can be put in: PNG, JPEG, GIF or WebP.');
  if (f.size > 40_000_000) throw new Error('This picture is too large.');
  if (/^image\/(png|jpeg|gif)$/.test(f.type) && f.size < 300_000) return fitPicture(await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); }));
  const url = URL.createObjectURL(f);
  try { return await fitPicture(url); } finally { URL.revokeObjectURL(url); }
}

const listed = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
/** A file from the device as a presentation, and in words what of it could not be kept. */
export async function openFile(f: File): Promise<{ name: string; deck: Deck; note: string }> {
  if (f.size > FILE_MAX) throw new Error('This file is too large: up to 60 MB can be opened.');
  const bytes = new Uint8Array(await f.arrayBuffer()), OTHER = 'This file could not be opened. Slides opens presentation files that end with .pptx.';
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('This is a presentation of an old kind (.ppt), or one locked with a password. Save it as .pptx without a password first.');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error(OTHER);
  let made: ReturnType<typeof fromPptx>;
  try { made = fromPptx(bytes); } catch (e: any) { throw /too large|no slides/.test(e?.message) ? e : new Error(OTHER); }
  const { deck, lost } = made, pics: Record<string, string> = {}, done = new Map<string, Promise<string | null>>();
  let n = 0;
  const look = async (items: Item[]): Promise<Item[]> => (await Promise.all(items.map(async (i) => {
    if (i.k !== 'pic') return i;
    const { cut, ...p } = i as ReadPic, k = `${p.pic} ${cut ?? ''}`;
    if (!done.has(k)) done.set(k, fitPicture(deck.pics[p.pic], cut).then((r) => { const id = `p${++n}`; pics[id] = r.src; return id; }, () => null));
    const id = await done.get(k)!;
    if (!id) lost.add('some pictures of a kind that cannot be shown');
    return id ? { ...p, pic: id } : null;
  }))).filter((i): i is Item => !!i);
  const slides: Deck['slides'] = [], backs: Item[][] = [];
  for (const b of deck.backs ?? []) backs.push(await look(b));
  for (const s of deck.slides) slides.push({ ...s, items: await look(s.items) });
  const name = (f.name.replace(/\.[^.]*$/, '').replace(/\s+/g, ' ').trim() || 'Presentation').slice(0, NAME_MAX);
  const whole = deckFrom({ ...deck, id: crypto.randomUUID(), name, at: Date.now(), pics, slides, ...(backs.length ? { backs } : {}) });
  if (!whole) throw new Error(OTHER);
  if (JSON.stringify(whole).length > DECK_MAX) throw new Error('This presentation is too large to keep here: its pictures take too much room.');
  return { name, deck: whole, note: lost.size ? `Not taken from the file: ${listed([...lost])}.` : '' };
}
export const fileName = (d: Pick<Deck, 'name'>): string => `${d.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Presentation'}.pptx`;
export const asFile = (d: Deck): File => new File([toPptx(d)], fileName(d), { type: PPTX_MIME });
