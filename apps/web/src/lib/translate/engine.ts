// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Translating on the device: the language packs it keeps, and the program that reads them, in a worker of its own.
 * The text goes from the window to that worker and back, and nowhere else: nothing here sends it to a server.
 */
import { isGuest, needAccount } from '../guest';
import { ENGINE, PACKS, packUrl, route, type Lang, type PackFile, type Pair } from './packs';

/** The packs are the same for every account on the device and hold nothing of a person. public/sw.js knows this name too, so that a new version of the app leaves them alone. */
const STORE = 'capetown-translate';

// ---------- the packs on this device ----------
export async function kept(): Promise<Set<Pair>> {
  const c = await caches.open(STORE), have = new Set((await c.keys()).map((r) => new URL(r.url).pathname)), all = Object.entries(PACKS) as [Pair, readonly PackFile[]][];
  // A file of an older pack is of no use to anybody any more.
  const known = new Set(all.flatMap(([, files]) => files.map(packUrl)));
  for (const path of have) if (!known.has(path)) void c.delete(path);
  return new Set(all.filter(([, files]) => files.every((f) => have.has(packUrl(f)))).map(([p]) => p));
}
export async function forget(p: Pair): Promise<void> {
  const c = await caches.open(STORE);
  for (const f of PACKS[p]!) await c.delete(packUrl(f));
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Fetches what is missing of these packs. `got` hears how many bytes have arrived. Files that came whole stay when it is stopped. */
export async function load(pairs: Pair[], got: (bytes: number) => void, signal: AbortSignal): Promise<void> {
  // The public pages hold no languages and may not run the translator's program (their Content-Security-Policy).
  if (isGuest()) throw needAccount('A language is downloaded once and then translates on your device. That works in GateCape, with a free account.');
  const c = await caches.open(STORE);
  let sum = 0;
  for (const f of pairs.flatMap((p) => PACKS[p]!)) {
    if (!(await c.match(packUrl(f)))) {
      const r = await fetch(packUrl(f), { signal, cache: 'no-store' }).catch((e) => { throw signal.aborted ? e : new Error('No connection. The language could not be loaded.'); });
      // A site answers with its home page where it has no such file.
      if (!r.ok || !r.body || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error('This language can’t be loaded right now. Try again later.');
      const parts: Uint8Array<ArrayBuffer>[] = [], reader = r.body.getReader();
      let n = 0;
      try {
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; got(sum + Math.min(n, f.bytes)); }
      } catch (e) { throw signal.aborted ? e : new Error('The connection broke. Press Download to go on.'); }
      const whole = await new Blob(parts).arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', whole)) !== f.sha256) throw new Error('The language did not arrive whole. Try again.');
      try { await c.put(packUrl(f), new Response(whole, { headers: { 'content-type': 'application/octet-stream' } })); }
      catch { throw new Error('There is not enough room on this device for the language.'); }
    }
    sum += f.bytes; got(sum);
  }
}
async function unpacked(f: PackFile): Promise<ArrayBuffer> {
  const r = await (await caches.open(STORE)).match(packUrl(f));
  if (!r?.body) throw new Error('A language is missing on this device. Load it again.');
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// ---------- the program ----------
/** WebAssembly with SIMD (iOS 16.4, and other browsers since 2021): a tiny program that uses it is accepted or not. */
export const canTranslate = () => typeof Worker !== 'undefined' && typeof caches !== 'undefined' && typeof DecompressionStream !== 'undefined' && typeof WebAssembly !== 'undefined'
  && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

/** One worker with the packs of the last translation in it. Close it when the window closes: it holds up to a few hundred MB. */
export class Translator {
  private worker: Worker | null = null;
  private ready: Promise<unknown> | null = null;
  private asks = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private n = 0;
  private inside = new Set<Pair>();
  private turn: Promise<unknown> = Promise.resolve();
  /** Lines translated before, so that typing on translates only the line that changed. */
  private known = new Map<string, string>();

  private ask<T>(name: string, args: unknown[], move: Transferable[] = []): Promise<T> {
    return new Promise((ok, no) => { const id = ++this.n; this.asks.set(id, { ok, no }); this.worker!.postMessage({ id, name, args }, move); });
  }
  private start(): Promise<unknown> {
    return (this.ready ??= (() => {
      const w = (this.worker = new Worker(ENGINE.dir + ENGINE.start));
      w.onmessage = ({ data }) => { const a = this.asks.get(data.id); this.asks.delete(data.id); if (data.error) a?.no(new Error(data.error.message ?? 'The translator failed.')); else a?.ok(data.result); };
      w.onerror = () => this.stop(new Error('The translator could not start. Check the connection and try again.'));
      return this.ask('initialize', [{ cacheSize: 0 }]).catch((e) => { this.stop(e); throw e; });
    })());
  }
  private stop(e: Error) { this.worker?.terminate(); this.worker = null; this.ready = null; this.inside.clear(); for (const a of this.asks.values()) a.no(e); this.asks.clear(); }
  close() { this.stop(new Error('closed')); this.known.clear(); }

  /** Translates line by line; `now` gets what is there so far. Stops quietly between two lines once `old()` is true. */
  translate(from: Lang, to: Lang, text: string, now: (text: string) => void, old: () => boolean): Promise<void> {
    const job = this.turn.then(async () => {
      if (old()) return;
      const pairs = route(from, to), out: string[] = [];
      const key = (line: string) => `${from}-${to} ${line}`;
      const models = pairs.map((p) => { const [a, b] = p.split('-'); return { from: a, to: b }; });
      for (const line of text.split('\n')) {
        const plain = line.trim();
        if (plain && !this.known.has(key(plain))) {
          await this.start();
          await this.keep(pairs);
          if (old()) return;
          const [r] = await this.ask<{ target: { text: string } }[]>('translate', [{ models, texts: [{ text: plain, html: false }] }]);
          if (this.known.size > 500) this.known.clear();
          this.known.set(key(plain), r.target.text);
        }
        if (old()) return;
        out.push(plain && this.known.get(key(plain))!);
        now(out.join('\n'));
      }
    });
    this.turn = job.catch(() => {});
    return job;
  }
  /** Puts these packs into the worker and takes the others out: each needs a good deal of memory. */
  private async keep(pairs: Pair[]) {
    const sides = (p: Pair) => { const [from, to] = p.split('-'); return { from, to }; };
    for (const p of this.inside) if (!pairs.includes(p)) { await this.ask('freeTranslationModel', [sides(p)]); this.inside.delete(p); }
    for (const p of pairs) if (!this.inside.has(p)) {
      const [model, shortlist, vocab] = await Promise.all(PACKS[p]!.map(unpacked));
      await this.ask('loadTranslationModel', [sides(p), { model, shortlist, vocabs: [vocab] }], [model, shortlist, vocab]);
      this.inside.add(p);
    }
  }
}
