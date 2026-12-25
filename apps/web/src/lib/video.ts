// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** A video for the profile: checked, with a still picture for the grid, and without what the camera wrote into the file. */
export const VIDEO_MAX_SECONDS = 60;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const UNREADABLE = 'This video cannot be used here. Try an MP4 or MOV file.';

const typeOf = (f: File): string => {
  const t = f.type.toLowerCase().split(';')[0];
  if (t) return t;
  return /\.mov$/i.test(f.name) ? 'video/quicktime' : /\.webm$/i.test(f.name) ? 'video/webm' : 'video/mp4';
};
export const isVideo = (f: File): boolean => f.type.startsWith('video/') || (!f.type && /\.(mp4|m4v|mov|webm)$/i.test(f.name));

const when = (el: HTMLVideoElement, ev: string, start: () => void) => new Promise<void>((ok, no) => {
  const end = (f: () => void) => { clearTimeout(t); el.removeEventListener(ev, good); el.removeEventListener('error', bad); f(); };
  const good = () => end(ok), bad = () => end(() => no(new Error(UNREADABLE)));
  const t = setTimeout(bad, 15_000);
  el.addEventListener(ev, good); el.addEventListener('error', bad);
  start();
});

export async function profileVideo(file: File): Promise<{ full: File; thumb: File; dur: number }> {
  if (file.size > VIDEO_MAX_BYTES) throw new Error(`This video is too large (limit ${VIDEO_MAX_BYTES / 1024 / 1024} MB).`);
  const mime = typeOf(file) === 'video/x-m4v' ? 'video/mp4' : typeOf(file);
  if (!/^video\/(mp4|quicktime)$/.test(mime)) throw new Error(UNREADABLE);
  const bytes = new Uint8Array(await file.arrayBuffer());
  cleanMp4(bytes);
  const full = new File([bytes], `video.${mime === 'video/mp4' ? 'mp4' : 'mov'}`, { type: mime });
  const v = document.createElement('video'), url = URL.createObjectURL(full);
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    // The cleaned file is the one that is looked at: if cleaning had broken it, it would show here.
    await when(v, 'loadeddata', () => { v.src = url; v.load(); });
    const dur = v.duration;
    if (!Number.isFinite(dur) || dur <= 0) throw new Error(UNREADABLE);
    if (dur > VIDEO_MAX_SECONDS + 0.9) throw new Error(`Videos can be up to ${VIDEO_MAX_SECONDS} seconds long.`);
    await when(v, 'seeked', () => { v.currentTime = Math.min(0.3, dur / 2); });
    const side = Math.min(v.videoWidth, v.videoHeight);
    if (!side) throw new Error(UNREADABLE);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(side, 400);
    c.getContext('2d')!.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.78));
    if (b?.type !== 'image/jpeg') throw new Error(UNREADABLE);
    return { full, thumb: new File([b], 'small.jpg', { type: 'image/jpeg' }), dur: Math.min(60, Math.max(0.1, Math.round(dur * 10) / 10)) };
  } finally {
    v.removeAttribute('src'); v.load();
    URL.revokeObjectURL(url);
  }
}

/** The boxes that a player needs, by the box they are in. Everything else goes: notes, places, unknown things. */
const KEEP: Record<string, string> = {
  file: 'ftyp moov mdat wide', moov: 'mvhd trak iods', trak: 'tkhd edts mdia tapt', edts: 'elst', mdia: 'mdhd hdlr minf elng',
  minf: 'vmhd smhd hdlr dinf stbl', dinf: 'dref', stbl: 'stsd stts ctts stsc stsz stco co64 stss stps sdtp sbgp sgpd cslg',
};

/**
 * Takes out of an MP4 or MOV file what phones and cameras write beside picture and sound: the place, the time, the
 * model, tracks of notes that run along (an iPhone and a GoPro write some) with their contents, subtitles. The
 * boxes stay where they are as empty space, so nothing else in the file moves. Changes the bytes in place, and
 * throws for a file it does not understand to the end: such a file must not go up as a cleaned one.
 */
export function cleanMp4(b: Uint8Array): void {
  interface Box { type: string; at: number; body: number; end: number }
  const no = (): never => { throw new Error(UNREADABLE); };
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (at: number, end: number) => (at + 4 <= end ? view.getUint32(at) : no());
  const name = (at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
  const boxes = (from: number, to: number): Box[] => {
    const out: Box[] = [];
    let at = from;
    while (at < to) {
      let size = u32(at, to), head = 8;
      if (at + 8 > to) no();
      if (size === 1) { if (at + 16 > to) no(); size = Number(view.getBigUint64(at + 8)); head = 16; } else if (size === 0) size = to - at;
      if (size < head || at + size > to) no();
      out.push({ type: name(at + 4), at, body: at + head, end: at + size });
      at += size;
    }
    return out;
  };
  const inside = (x: Box, type: string): Box => boxes(x.body, x.end).find((y) => y.type === type) ?? no();
  const empty = (x: Box) => { b.set([0x66, 0x72, 0x65, 0x65], x.at + 4); b.fill(0, x.body, x.end); };
  /** Overwrites everything a track plays, wherever it lies in the file. */
  const wipeSamples = (trak: Box) => {
    const stbl = inside(inside(inside(trak, 'mdia'), 'minf'), 'stbl'), all = boxes(stbl.body, stbl.end);
    const table = (...types: string[]) => all.find((y) => types.includes(y.type)) ?? no();
    const sizes = table('stsz'), runs = table('stsc'), chunks = table('stco', 'co64');
    const one = u32(sizes.body + 4, sizes.end), count = u32(sizes.body + 8, sizes.end);
    const wide = chunks.type === 'co64' ? 8 : 4, n = u32(chunks.body + 4, chunks.end), nRuns = u32(runs.body + 4, runs.end);
    let sample = 0, run = 0;
    for (let c = 0; c < n && sample < count; c++) {
      const p = chunks.body + 8 + c * wide;
      if (p + wide > chunks.end) no();
      let at = wide === 8 ? Number(view.getBigUint64(p)) : view.getUint32(p);
      while (run + 1 < nRuns && u32(runs.body + 8 + (run + 1) * 12, runs.end) <= c + 1) run++;
      const here = Math.min(u32(runs.body + 8 + run * 12 + 4, runs.end), count - sample);
      if (one) { if (at + one * here > b.length) no(); b.fill(0, at, at + one * here); } else for (let k = 0; k < here; k++) {
        const size = u32(sizes.body + 12 + (sample + k) * 4, sizes.end);
        if (at + size > b.length) no();
        b.fill(0, at, at + size);
        at += size;
      }
      sample += here;
    }
    if (sample < count) no();
  };
  const walk = (list: Box[], where: string) => {
    const keep = KEEP[where].split(' ');
    for (const x of list) {
      if (x.type === 'moof') no(); // a film in pieces keeps its tables elsewhere
      else if (!keep.includes(x.type)) empty(x);
      else if (/^(mvhd|tkhd|mdhd)$/.test(x.type)) {
        const times = b[x.body] === 1 ? 16 : 8;
        if (x.body + 4 + times > x.end) no();
        b.fill(0, x.body + 4, x.body + 4 + times);
      } else if (KEEP[x.type]) walk(boxes(x.body, x.end), x.type);
    }
  };
  const top = boxes(0, b.length), moov = top.filter((x) => x.type === 'moov');
  if (moov.length !== 1 || top.some((x) => x.type === 'moof')) no();
  // First the tracks that are neither picture nor sound, while their tables still say where their contents are.
  for (const t of boxes(moov[0].body, moov[0].end)) {
    if (t.type !== 'trak') continue;
    const h = inside(inside(t, 'mdia'), 'hdlr');
    if (h.body + 12 > h.end) no();
    if (/^(vide|soun)$/.test(name(h.body + 8))) continue;
    wipeSamples(t);
    empty(t);
  }
  walk(top, 'file');
}
