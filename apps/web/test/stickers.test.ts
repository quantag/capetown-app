// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Sticker maker without a browser: what stays of a photo, the shapes, the brush, and what is taken for a sticker.
// Run: node test/run.mjs stickers  (in apps/web)
import 'fake-indexeddb/auto';
import { b64 } from '../src/lib/bytes';
import { boxOf, brush, copyMask, fullMask, shapeMask, spread, subjectMask, withoutSpecks, type Mask } from '../src/lib/stickers/mask';
import { FIRST_PACK, addSticker, deleteSticker, fileOf, listStickers, loadSticker, moveSticker, packName, packsOf, stickerDocs, stickerOf } from '../src/lib/stickers/store';
import { secureSet } from '../src/lib/storage';

let bad = 0;
const check = (name: string, v: boolean, more?: unknown) => { if (!v) { bad++; console.log('FAIL', name, more ?? ''); } };
const part = (m: Mask) => m.a.reduce((n, v) => n + v, 0) / 255 / (m.w * m.h);
const at = (m: Mask, x: number, y: number) => m.a[y * m.w + x];

// A dark disc on light ground. The model's answer is soft and one point beside the real place.
{
  const w = 200, h = 160, side = 40, rgba = new Uint8ClampedArray(w * h * 4), raw = new Float32Array(side * side);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.hypot(x - 100, y - 80) < 50 ? 40 : 220; rgba.set([v, v, v, 255], (y * w + x) * 4); }
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) raw[y * side + x] = 1 / (1 + Math.exp((Math.hypot((x + 0.5) * 5 - 104, (y + 0.5) * 4 - 80) - 50) / 3));
  const m = subjectMask(raw, side, rgba, w, h);
  let wrong = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((at(m, x, y) >= 128) !== Math.hypot(x - 100, y - 80) < 50) wrong++;
  const plain = spread(raw, side, w, h); let before = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((plain[y * w + x] >= 0.5) !== Math.hypot(x - 100, y - 80) < 50) before++;
  check('the edge moves to where the photo changes', wrong < before / 2, [wrong, before]);
  check('the middle stays and the corner goes', at(m, 100, 80) === 255 && at(m, 2, 2) === 0);
  const none = subjectMask(new Float32Array(side * side).fill(0.02), side, rgba, w, h);
  check('a photo with nothing in it leaves nothing', boxOf(none) === null);
  const odd = raw.slice(); odd[5] = NaN; odd[9] = Infinity;
  check('a wild number does no harm', at(subjectMask(odd, side, rgba, w, h), 100, 80) === 255);
}
// Specks and holes.
{
  const m = shapeMask(120, 120, { kind: 'circle', x: 0.5, y: 0.5, r: 0.4 });
  brush(m, 6, 6, 6, 6, 2, true); brush(m, 60, 60, 60, 60, 1, false);
  const c = withoutSpecks(m);
  check('a speck beside it goes', at(m, 6, 6) === 255 && at(c, 6, 6) === 0);
  check('a pinhole in it is filled', at(m, 60, 60) < 128 && at(c, 60, 60) === 255);
  brush(m, 60, 60, 60, 60, 15, false);
  check('a real hole stays', at(withoutSpecks(m), 60, 60) === 0);
}
// Shapes.
for (const [kind, least, most] of [['circle', 0.76, 0.81], ['square', 0.97, 0.995], ['heart', 0.45, 0.85], ['star', 0.35, 0.6]] as const) {
  const m = shapeMask(200, 200, { kind, x: 0.5, y: 0.5, r: 0.5 }), p = part(m), b = boxOf(m)!;
  check(`${kind}: a sensible part of its square`, p > least && p < most, p);
  check(`${kind}: its middle is in it, the corner is not, left is as right`, at(m, 100, 100) === 255 && at(m, 1, 1) === 0 && Math.abs(b.x - (200 - b.x - b.w)) <= 2, b);
}
check('a shape over the edge does no harm', boxOf(shapeMask(50, 80, { kind: 'star', x: 0, y: 1, r: 1 })) !== null);
// The brush.
{
  const m = fullMask(100, 100), k = copyMask(m);
  brush(m, 20, 50, 80, 50, 5, false);
  check('the brush takes a line away', at(m, 50, 50) === 0 && at(m, 50, 40) === 255 && at(m, 5, 50) === 255);
  brush(m, 20, 50, 80, 50, 8, true);
  check('and brings it back', m.a.every((v, i) => v === k.a[i]));
  brush(m, -50, -50, 300, 300, 4, false);
  check('a line that leaves the photo does no harm', at(m, 50, 50) === 0);
}
// What is taken for a sticker from another device.
const png = new Uint8Array(300); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = new Uint8Array(300); webp.set([...'RIFF\0\0\0\0WEBP'].map((c) => c.charCodeAt(0)));
const good = { id: crypto.randomUUID(), name: 'x', at: 5, made: 4, pack: 'Cats', data: b64(webp) };
check('a sticker is taken', stickerOf(good)?.type === 'image/webp' && stickerOf({ ...good, data: b64(png) })?.type === 'image/png');
check('what is more than a sticker is left out', !('evil' in stickerOf({ ...good, evil: 1 })!));
for (const [name, x] of Object.entries({
  nothing: null, 'no picture': { ...good, data: b64(new TextEncoder().encode('<svg onload=alert(1)></svg><!-- long enough -->')) }, 'no base64': { ...good, data: 'data:image/png;base64,xx' },
  'a wrong id': { ...good, id: '../x' }, 'an empty pack': { ...good, pack: '' }, 'a long pack': { ...good, pack: 'x'.repeat(41) }, 'too large': { ...good, data: 'A'.repeat(700_000) }, 'no time': { ...good, at: 'now' },
})) check(`not a sticker: ${name}`, stickerOf(x) === null);
check('the name of a pack is tidied', packName('  My \n cats  ') === 'My cats');
// The store and the way to the other devices.
{
  const a = await addSticker(new Blob([webp]), 'Cats'), b = await addSticker(new Blob([png]), '  ');
  check('two stickers in two packs', packsOf(await listStickers()).map((p) => p.name).sort().join() === `Cats,${FIRST_PACK}`);
  check('a sticker comes back as it was', fileOf((await loadSticker(a.id))!).size === 300 && (await loadSticker(b.id))!.type === 'image/png');
  await moveSticker(b.id, 'Cats');
  check('moved to a pack', packsOf(await listStickers()).length === 1 && (await loadSticker(b.id))!.at > b.at);
  const out = await stickerDocs.owed();
  check('both go to the other devices, whole', out.items.length === 2 && out.items.every((i) => i.k === 'sticker' && !!i.d));
  await out.done(); await deleteSticker(a.id);
  const later = await stickerDocs.owed();
  check('a deleted one is told', (await listStickers()).length === 1 && later.items.length === 1 && later.items[0].gone === true && (await loadSticker(a.id)) === null);
  const id = crypto.randomUUID();
  await stickerDocs.take([{ k: 'sticker', id, v: 9, d: { ...good, id, at: 9 } }, { k: 'sticker', id: crypto.randomUUID(), v: 9, d: { ...good, data: 'nonsense' } }]);
  check('one from another device is taken, nonsense is not', (await listStickers()).length === 2 && (await loadSticker(id))?.pack === 'Cats');
  // The room for all of them together.
  const was = await listStickers(); await secureSet('stickers', was.map((x) => ({ ...x, size: 80_000_000 })));
  let full = ''; try { await addSticker(new Blob([webp]), 'Cats'); } catch (e: any) { full = e.message; }
  check('no more stickers than there is room for', /fill the room/.test(full)); await secureSet('stickers', was);
  let no = ''; try { await addSticker(new Blob(['<html>']), 'Cats'); } catch (e: any) { no = e.message; }
  check('something that is no picture is not kept', /could not be kept/.test(no));
}
console.log(bad ? `${bad} failed` : 'all good');
process.exit(bad ? 1 : 0);
