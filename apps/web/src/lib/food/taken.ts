// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * When a photo was taken, by the clock of the place where it was taken, as the camera wrote it into the file. Only
 * that date is read, never where it was taken. Nothing is found in pictures from messengers, which lose it, and a
 * screenshot's date says nothing about a meal. An iPhone hands the date over for a photo chosen from the library;
 * one taken with the camera right in the page comes without it (WebKit bug 207088).
 */
const MOST = 80 * 1048576, EARLIEST = 2000;

/** The date in a block of Exif data that begins at `at`: DateTimeOriginal, or DateTimeDigitized. */
function dateIn(b: DataView, at: number): string | undefined {
  const little = b.getUint16(at) === 0x4949, u16 = (o: number) => b.getUint16(at + o, little), u32 = (o: number) => b.getUint32(at + o, little);
  const words = (o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b.getUint8(at + o + i)); return s; };
  const list = (o: number) => { const m = new Map<number, number>(), n = Math.min(u16(o), 500); for (let i = 0; i < n; i++) m.set(u16(o + 2 + i * 12), o + 2 + i * 12); return m; };
  const more = list(u32(4)).get(0x8769);
  if (more === undefined) return undefined;
  const tags = list(u32(more + 8)), note = tags.get(0x9286);
  if (note !== undefined) { const n = Math.min(u32(note + 4), 40); if (/screenshot/i.test(words(n > 4 ? u32(note + 8) : note + 8, n))) return undefined; }
  for (const t of [0x9003, 0x9004]) { const e = tags.get(t); if (e !== undefined && u32(e + 4) >= 19) return words(u32(e + 8), 19); }
  return undefined;
}

/** The same from the bytes of a file (JPEG, HEIC, PNG, WebP): the words that open its Exif data are looked for. */
export function takenIn(bytes: Uint8Array, now: number): number | undefined {
  const b = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tiff = (at: number) => at + 8 <= bytes.length && ((bytes[at] === 0x49 && bytes[at + 1] === 0x49 && bytes[at + 2] === 42 && !bytes[at + 3]) || (bytes[at] === 0x4d && bytes[at + 1] === 0x4d && !bytes[at + 2] && bytes[at + 3] === 42));
  for (let i = bytes.indexOf(0x49); i >= 0; i = bytes.indexOf(0x49, i + 1)) if (tiff(i) && marked(bytes, i)) return read(b, i, now);
  for (let i = bytes.indexOf(0x4d); i >= 0; i = bytes.indexOf(0x4d, i + 1)) if (tiff(i) && marked(bytes, i)) return read(b, i, now);
  return undefined;
}
/** "Exif" and two zeros stand before it, or the name of the piece in a PNG, or in a WebP the name and its length. */
function marked(x: Uint8Array, at: number): boolean {
  const word = (o: number) => (o >= 0 ? String.fromCharCode(x[o], x[o + 1], x[o + 2], x[o + 3]) : '');
  return (word(at - 6) === 'Exif' && !x[at - 2] && !x[at - 1]) || word(at - 4) === 'eXIf' || word(at - 8) === 'EXIF';
}
function read(b: DataView, at: number, now: number): number | undefined {
  let s: string | undefined;
  // A damaged file points outside of itself.
  try { s = dateIn(b, at); } catch { return undefined; }
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(s ?? '');
  if (!m) return undefined;
  const [y, mo, d, h, mi, sec] = m.slice(1).map(Number), t = new Date(y, mo - 1, d, h, mi, sec);
  // A camera whose clock was never set, or runs ahead, says nothing.
  if (y < EARLIEST || t.getMonth() !== mo - 1 || t.getDate() !== d || h > 23 || mi > 59 || t.getTime() > now + 60_000) return undefined;
  return Math.min(t.getTime(), now);
}
export const takenAt = async (photo: Blob, now = Date.now()): Promise<number | undefined> =>
  (photo.size > MOST ? undefined : takenIn(new Uint8Array(await photo.arrayBuffer()), now));
