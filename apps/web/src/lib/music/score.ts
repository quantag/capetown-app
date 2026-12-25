// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Drum, Hit, Note, Part, Patch, Score } from './fm';

/**
 * How a tune is written down. A tune is a row of sections; each section has a chord for every bar, and every part
 * says what it plays there:
 *  - `tune`: the notes, one string a bar. A bar has 8 or 16 steps, or 12 for a tune in threes: a note ("F#5"), "-" holds it, "." is silence,
 *    "~G5" slides into the note from the one before.
 *    With `pick` a held note is struck anew on every step, the tremolo of a surf guitar.
 *  - `bass`: a pattern of the chord's own notes, R (root), 3, 5, 7, 8 (octave), n (a half step below the next root).
 *  - `chop`: the whole chord in a rhythm, "x" strikes, "-" holds.
 *  - `run`: the chord's notes one by one, 1 the lowest to 8.
 * A pattern shorter than the section is played again and again.
 */
export interface Line { tune?: string[]; bass?: string[]; chop?: string[]; run?: string[]; vol?: number; pick?: boolean }
export interface Section { chords: string[]; lines: Record<string, Line>; drums?: Partial<Record<Drum, string[]>> }
export interface Voice { patch: Patch; vol: number; pan?: number; echo?: number; /** The key around which chords lie. */ at?: number }
export interface Tune { bpm: number; /** How late the second of two short steps comes, 0 to 0.3. */ swing?: number; voices: Record<string, Voice>; drumVol: number; /** Sections heard once, before the round begins. */ intro?: string[]; order: string[]; sections: Record<string, Section> }

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitch = (n: string, s: string) => NAMES[n] + (s === '#' ? 1 : s === 'b' ? -1 : 0);
export function keyOf(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return pitch(m[1], m[2]) + 12 * (Number(m[3]) + 1);
}
const KINDS: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus: [0, 5, 7, 10], add9: [0, 2, 4, 7],
  m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], 6: [0, 4, 7, 9], dim: [0, 3, 6, 9], 5: [0, 7],
};
export function chord(name: string): { root: number; tones: number[] } {
  const m = /^([A-G])([#b]?)(.*)$/.exec(name), kind = m && KINDS[m[3]];
  if (!m || !kind) throw new Error(`not a chord: ${name}`);
  return { root: pitch(m[1], m[2]), tones: kind };
}
/** The chord's notes laid close around a key, so that one chord moves to the next in small steps. */
const close = (name: string, at: number): number[] => {
  const { root, tones } = chord(name);
  return tones.map((t) => { let k = (root + t) % 12; while (k < at - 6) k += 12; return k; }).sort((a, b) => a - b);
};

export function score(t: Tune): Score {
  const beat = 60 / t.bpm, bar = beat * 4, notes: Record<string, Note[]> = {}, hits: Hit[] = [];
  for (const v of Object.keys(t.voices)) notes[v] = [];
  const row = [...(t.intro ?? []), ...t.order], all = row.flatMap((id) => t.sections[id].chords);
  let b0 = 0;
  for (const id of row) {
    const sec = t.sections[id], n = sec.chords.length;
    const steps = (s: string, where: string) => {
      const x = s.trim().split(/\s+/);
      if (![8, 12, 16].includes(x.length)) throw new Error(`${id}, ${where}: ${x.length} steps in "${s}"`);
      return x;
    };
    const time = (b: number, i: number, of: number) => (b0 + b) * bar + (i * bar) / of + (of === 16 && i % 2 ? ((t.swing ?? 0) * bar) / 16 : 0);
    for (const [v, line] of Object.entries(sec.lines)) {
      const out = notes[v], at = t.voices[v].at ?? 60, vol = line.vol ?? 1;
      let held: Note[] = [], prev: number | undefined;
      for (let b = 0; b < n; b++) {
        const src = line.tune ?? line.bass ?? line.chop ?? line.run!;
        if (line.tune && src.length !== n) throw new Error(`${id}, ${v}: ${src.length} bars of ${n}`);
        const bits = steps(src[b % src.length], v), c = chord(sec.chords[b]), next = chord(all[(b0 + b + 1) % all.length]);
        bits.forEach((x, i) => {
          const now = time(b, i, bits.length), stop = time(b, i + 1, bits.length);
          if (x === '-' && line.pick && held.length) { held = held.map((h) => ({ ...h, t: now, d: stop - now, vol: vol * (i % 2 ? 0.7 : i % 4 ? 0.82 : 0.94), from: undefined })); out.push(...held); return; }
          if (x === '-') { for (const h of held) h.d = stop - h.t; return; }
          held = [];
          if (x === '.') return;
          let keys: number[], from: number | undefined;
          if (line.tune) { const s = x.startsWith('~'); keys = [keyOf(s ? x.slice(1) : x)]; if (s) from = prev; }
          else if (line.bass) {
            const low = (r: number) => { let k = r; while (k < at - 5) k += 12; return k; }, r = low(c.root);
            const tone = ({ R: 0, 3: c.tones.find((y) => y === 3 || y === 4) ?? 7, 5: c.tones.includes(6) ? 6 : 7, 7: c.tones.find((y) => y === 10 || y === 11) ?? 12, 8: 12 } as Record<string, number>)[x];
            keys = [x === 'n' ? low(next.root) - 1 : r + tone];
            if (Number.isNaN(keys[0])) throw new Error(`${id}, ${v}: "${x}"`);
          } else {
            const lying = close(sec.chords[b], at);
            if (line.chop) keys = lying;
            else { const k = Number(x) - 1; if (!(k >= 0)) throw new Error(`${id}, ${v}: "${x}"`); keys = [lying[k % lying.length] + 12 * Math.floor(k / lying.length)]; }
          }
          // The strong steps of a bar a little louder than the ones between.
          const push = i % (bits.length / 4) === 0 ? 1 : i % 2 === 0 || bits.length !== 16 ? 0.92 : 0.84;
          held = keys.map((key) => ({ t: now, d: stop - now, key, vol: vol * push, from }));
          out.push(...held); prev = keys[0];
        });
      }
    }
    for (const [d, rows] of Object.entries(sec.drums ?? {}) as [Drum, string[]][])
      for (let b = 0; b < n; b++) {
        const row = rows[b % rows.length].replace(/\s/g, '');
        if (row.length !== 16 && row.length !== 12) throw new Error(`${id}, ${d}: "${rows[b % rows.length]}"`);
        // x a full stroke, o a softer one, i a light one.
        [...row].forEach((x, i) => { if (x !== '.') hits.push({ t: time(b, i, row.length), drum: d, vol: x === 'x' ? 1 : x === 'o' ? 0.65 : 0.35 }); });
      }
    b0 += n;
  }
  const parts: Part[] = Object.entries(t.voices).map(([v, x]) => ({ patch: x.patch, vol: x.vol, pan: x.pan, echo: x.echo, notes: notes[v] }));
  const intro = (t.intro ?? []).reduce((n, id) => n + t.sections[id].chords.length, 0) * bar;
  return { length: b0 * bar, intro, beat, parts, hits, drumVol: t.drumVol };
}
