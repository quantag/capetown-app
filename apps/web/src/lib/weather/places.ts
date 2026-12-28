// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import file from '../../assets/places.bin?url';

/**
 * 110,000 towns of the world (GeoNames, made by tools/places/build.py), looked through on the device: what somebody
 * types, and where they are, is told to nobody. The file is loaded when the first town is looked for (1.6 MB, once).
 */
export interface Place { name: string; /** Two letters. */ country: string; /** The state, for the US only: its towns share many names. */ state?: string; zone: string; lat: number; lon: number }

const FOLD: Record<string, string> = { ß: 'ss', ł: 'l', ø: 'o', æ: 'ae', œ: 'oe', đ: 'd', ð: 'd', þ: 'th', ı: 'i', '’': "'", ʼ: "'", 'ʻ': "'" };
/** Small letters with no marks above or below: "Zürich" and "zurich", "Королёв" and "королев" are the same. */
export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[ßłøæœđðþı’ʼʻ]/g, (c) => FOLD[c]);

export class Places {
  private countries: string[]; private zones: string[]; private names: string[];
  private country: Uint16Array; private zone: Uint16Array; private lat: Int16Array; private lon: Int16Array; private size: string; private states: string[]; private state: Uint16Array;
  /** All names, folded: "|berlin|берлин|…" and a line break for each place; `start` is where each one begins. */
  private text: string; private start: Uint32Array;

  constructor(data: string) {
    const [countries, zones, names, others, country, zone, lat, lon, size, states, state] = data.split('\0');
    this.countries = countries.split('\n'); this.zones = zones.split('\n'); this.names = names.split('\n'); this.size = size; this.states = states.split('\n');
    const n = this.names.length;
    const sums = <T extends Uint16Array | Int16Array>(into: T, col: string): T => { let sum = 0; col.split('\n').forEach((x, i) => { into[i] = sum += Number(x); }); return into; };
    this.country = sums(new Uint16Array(n), country); this.zone = sums(new Uint16Array(n), zone);
    this.lat = sums(new Int16Array(n), lat); this.lon = sums(new Int16Array(n), lon);
    this.state = sums(new Uint16Array(n), state);
    const more = others.split('\n');
    this.text = fold(this.names.map((x, i) => `|${x}|${more[i]}`).join('\n')) + '\n';
    this.start = new Uint32Array(n);
    for (let i = 0, at = 0; i < n; i++) { this.start[i] = at; at = this.text.indexOf('\n', at) + 1; }
  }

  get count() { return this.names.length; }
  private at(i: number): Place { return { name: this.names[i], country: this.countries[this.country[i]], ...(this.state[i] ? { state: this.states[this.state[i]].split('|')[1] } : {}), zone: this.zones[this.zone[i]], lat: this.lat[i] / 100, lon: this.lon[i] / 100 }; }
  /** Which place a position in `text` belongs to. */
  private owner(pos: number): number { let lo = 0, hi = this.names.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.start[m] <= pos) lo = m; else hi = m - 1; } return lo; }

  /** The best matches for what was typed, the largest first; "Paris, US", "Paris, France" or "Paris, Texas" looks there only. */
  find(typed: string, max = 12): Place[] {
    const [what, where = ''] = typed.split(',').map((x) => fold(x).replace(/[|\n]/g, '').trim());
    if (what.length < 2) return [];
    const inState = where && new Set(this.states.flatMap((s, i) => (i && s.toLowerCase().split('|').some((x, j) => (j ? x.startsWith(where) : x === where)) ? [i] : [])));
    const inside = where && new Set(this.countries.flatMap((c, i) => (c.toLowerCase() === where || fold(countryName(c)).startsWith(where) ? [i] : [])));
    const best = new Map<number, number>();
    // The beginning of a name counts more than the beginning of a word in it, and the whole name most of all.
    for (const [mark, points] of [['|', 6], [' ', 0], ['-', 0]] as const) {
      for (let pos = this.text.indexOf(mark + what); pos >= 0; pos = this.text.indexOf(mark + what, pos + 1)) {
        const i = this.owner(pos);
        if (inside && inState && !inside.has(this.country[i]) && !inState.has(this.state[i])) continue;
        const end = this.text[pos + 1 + what.length], first = pos === this.start[i];
        const score = this.size.charCodeAt(i) + points + (mark === '|' && (end === '|' || end === '\n') ? 6 : 0) + (first ? 1 : 0);
        if (score > (best.get(i) ?? 0)) best.set(i, score);
      }
    }
    return [...best].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, max).map(([i]) => this.at(i));
  }

  /** The town closest to a position, and how far it is. */
  near(lat: number, lon: number): { place: Place; km: number } {
    let best = 0, least = Infinity;
    for (let i = 0; i < this.names.length; i++) { const d = km(lat, lon, this.lat[i] / 100, this.lon[i] / 100); if (d < least) { least = d; best = i; } }
    return { place: this.at(best), km: least };
  }

  /** For telling places of one name apart: the next large town. */
  beside(p: Place): string | null {
    let best = -1, least = 150;
    for (let i = 0; i < this.names.length; i++) {
      if (this.size.charCodeAt(i) < 104 || Math.abs(this.lat[i] / 100 - p.lat) > 1.4) continue; // 'h': 128,000 people and more
      const d = km(p.lat, p.lon, this.lat[i] / 100, this.lon[i] / 100);
      if (d > 0.5 && d < least) { least = d; best = i; }
    }
    return best < 0 ? null : this.names[best];
  }
}

const RAD = Math.PI / 180;
export function km(a: number, b: number, c: number, d: number): number {
  const s = Math.sin(((c - a) * RAD) / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin(((d - b) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** "Illinois, United States" */
export const whereIs = (p: Place): string => (p.state ? `${p.state}, ` : '') + countryName(p.country);

let names: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try { return (names ??= new Intl.DisplayNames(['en'], { type: 'region' })).of(code) ?? code; } catch { return code; }
}

let loading: Promise<Places> | null = null;
export function places(): Promise<Places> {
  loading ??= (async () => {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old for the list of towns. An iPhone needs iOS 16.4 or newer.');
    const r = await fetch(file).catch(() => null);
    if (!r?.ok || !r.body) throw new Error('The list of towns could not be loaded. Check the connection and try again.');
    try { return new Places(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()); }
    catch { throw new Error('The list of towns did not arrive whole. Try again.'); }
  })();
  loading.catch(() => { loading = null; });
  return loading;
}
