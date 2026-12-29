// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import file from '../../assets/cars.bin?url';
import { fold } from '../weather/places';

/**
 * The library of the Cars tool: 10,600 car models of 670 makes (tools/cars/build.py), looked through on the device.
 * The models, their sizes and what follows what are Wikidata's (CC0); years, body, class and drive are facts read
 * from Wikipedia. The file is loaded when the tool is opened (250 kB, once).
 */
export interface Car {
  /** Its place in the library; not kept anywhere, it changes with a new list. */
  at: number;
  /** Its number at Wikidata, which stays. */
  q: number;
  make: string; name: string;
  /** Years of production; `to` is null while it is still made, both are 0 where nobody wrote them down. */
  from: number; to: number | null;
  body: string[]; cls: string[]; drive: string[]; fuel: string[];
  /** Millimetres and kilograms, 0: unknown. */
  length: number; width: number; height: number; mass: number;
  before: number; after: number;
  weight: number; also: string[];
  /** Its page on the English Wikipedia, '' if it has none. */
  page: string;
}
type Row = [number, number, string, number, number, number, number, number, number, number, number, number, number, number, number, number, string, string];
const DRIVE = ['front wheels', 'rear wheels', 'all wheels'], FUEL = ['petrol', 'diesel', 'electric', 'hybrid'];
const words = (bits: number, of: string[]) => of.filter((_, i) => (bits >> i) & 1);
export const STILL = 9999;
export { fold };

export class Library {
  readonly makes: { name: string; count: number; weight: number }[];
  private rows: Row[]; private body: string[]; private cls: string[];
  private byQ = new Map<number, number>();
  /** All names, folded, one line each: "make name|also|also". */
  private text: string; private start: Uint32Array;

  constructor(data: { makes: string[]; body: string[]; cls: string[]; cars: Row[] }) {
    this.rows = data.cars; this.body = data.body; this.cls = data.cls;
    this.makes = data.makes.map((name) => ({ name, count: 0, weight: 0 }));
    const lines: string[] = [];
    this.rows.forEach((r, i) => {
      this.byQ.set(r[0], i);
      const m = this.makes[r[1]]; m.count++; m.weight += r[15];
      lines.push(fold(`${m.name} ${r[2]}|${r[16]}`).replace(/\n/g, ' '));
    });
    this.text = `\n${lines.join('\n')}\n`;
    this.start = new Uint32Array(this.rows.length);
    for (let i = 0, at = 1; i < this.rows.length; i++) { this.start[i] = at; at = this.text.indexOf('\n', at) + 1; }
  }

  get count() { return this.rows.length; }
  at(i: number): Car | null {
    const r = this.rows[i];
    if (!r) return null;
    return { at: i, q: r[0], make: this.makes[r[1]].name, name: r[2], from: r[3], to: r[4] === STILL ? null : r[4], body: words(r[5], this.body), cls: words(r[6], this.cls), drive: words(r[7], DRIVE), fuel: words(r[8], FUEL),
      length: r[9], width: r[10], height: r[11], mass: r[12], before: r[13] - 1, after: r[14] - 1, weight: r[15], also: r[16] ? r[16].split('|') : [], page: r[17] || (r[15] >= 3 ? `${this.makes[r[1]].name} ${r[2]}` : '') };
  }
  byNumber(q: number): Car | null { const i = this.byQ.get(q); return i === undefined ? null : this.at(i); }
  /** The cars of a make, by name; the first year decides between two of one name. */
  of(make: string): Car[] {
    const m = this.makes.findIndex((x) => x.name === make), out: Car[] = [];
    this.rows.forEach((r, i) => { if (r[1] === m) out.push(this.at(i)!); });
    return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.from - b.from);
  }
  private owner(pos: number): number { let lo = 0, hi = this.rows.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.start[m] <= pos) lo = m; else hi = m - 1; } return lo; }
  /** The best matches for what was typed: every word must begin a word of the car's name; the better known come first. */
  find(typed: string, max = 40): Car[] {
    const ask = fold(typed).replace(/[|\n]/g, ' ').split(/\s+/).filter(Boolean);
    if (!ask.length || ask.join('').length < 2) return [];
    const first = ask.reduce((a, b) => (b.length > a.length ? b : a)), hits = new Map<number, number>();
    for (let pos = this.text.indexOf(first); pos >= 0; pos = this.text.indexOf(first, pos + 1)) {
      const i = this.owner(pos);
      if (hits.has(i)) continue;
      const line = this.text.slice(this.start[i], this.text.indexOf('\n', this.start[i]));
      let score = this.rows[i][15];
      const ok = ask.every((w) => { const at = line.search(new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u')); if (at < 0) return false; if (at === 0) score += 30; return true; });
      if (!ok) continue;
      if (line.split('|')[0] === ask.join(' ')) score += 200;
      hits.set(i, score);
    }
    return [...hits].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, max).map(([i]) => this.at(i)!);
  }
}

/** "1974 to 2012", "since 2019", '' when unknown. */
export const years = (c: Pick<Car, 'from' | 'to'>): string => (!c.from ? '' : c.to === null ? `since ${c.from}` : !c.to || c.to === c.from ? String(c.from) : `${c.from} to ${c.to}`);
export const title = (c: Pick<Car, 'make' | 'name'>): string => (c.name.toLowerCase().startsWith(c.make.toLowerCase()) ? c.name : `${c.make} ${c.name}`);

let loading: Promise<Library> | null = null;
export function library(): Promise<Library> {
  loading ??= (async () => {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old for the library of cars. An iPhone needs iOS 16.4 or newer.');
    const r = await fetch(file).catch(() => null);
    if (!r?.ok || !r.body) throw new Error('The library of cars could not be loaded. Check the connection and try again.');
    try { return new Library(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()); }
    catch { throw new Error('The library of cars did not arrive whole. Try again.'); }
  })();
  loading.catch(() => { loading = null; });
  return loading;
}
