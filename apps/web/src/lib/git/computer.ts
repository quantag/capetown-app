// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { saveFile } from '../files/device';
import type { Say } from './engine';
import type { Repo } from './repo';

/**
 * A repository out to the person's computer: a folder with everything a clone has, so that git there goes on with it.
 * Chrome and Edge write into a folder the person chooses; elsewhere it is one ZIP file with the same inside. It goes
 * one way only: GateCape reads nothing from that folder. Of git's settings only GateCape's own are written
 * (worker.ts, plain), so nothing in it runs by itself.
 */
interface Dir { name: string; getDirectoryHandle: (n: string, o?: { create?: boolean }) => Promise<Dir>; getFileHandle: (n: string, o?: { create?: boolean }) => Promise<{ createWritable: () => Promise<{ write: (b: Uint8Array<ArrayBuffer>) => Promise<void>; close: () => Promise<void> }> }>; keys: () => AsyncIterable<string> }
const picker = () => (window as unknown as { showDirectoryPicker?: (o: { mode: 'readwrite'; id: string }) => Promise<Dir> }).showDirectoryPicker;
export const hasFolders = (): boolean => typeof picker() === 'function';
export const COPY_MAX = 50_000;

/** Names that Windows takes for a device or cannot hold; they are left out on every computer. */
export const nameFits = (path: string): boolean => path.split('/').every((p) => !!p && p !== '.' && p !== '..' && !/^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i.test(p.trim()) && !/[<>:"|?*\\\x00-\x1f]/.test(p) && !/[. ]$/.test(p));

/** Lets the person choose where, and writes a new folder there. Null: nothing chosen. Gives the files that were left out. */
export async function toFolder(repo: Repo, say: Say, stopped: () => boolean): Promise<{ name: string; left: string[] } | null> {
  let place: Dir;
  try { place = await picker()!.call(window, { mode: 'readwrite', id: 'gatecape-git' }); } catch (e: any) { if (e?.name === 'AbortError') return null; throw e; }
  const there = new Set<string>();
  for await (const n of place.keys()) there.add(n.toLowerCase());
  const own = nameFits(repo.title) ? repo.title : 'repository';
  let name = own;
  for (let i = 2; there.has(name.toLowerCase()); i++) name = `${own}-${i}`;
  const root = await place.getDirectoryHandle(name, { create: true }), dirs = new Map<string, Dir>([['', root]]), left: string[] = [];
  const dir = async (path: string): Promise<Dir> => { const had = dirs.get(path); if (had) return had; const cut = path.lastIndexOf('/'), d = await (await dir(cut < 0 ? '' : path.slice(0, cut))).getDirectoryHandle(path.slice(cut + 1), { create: true }); dirs.set(path, d); return d; };
  let n = 0;
  for await (const [path, bytes, of] of repo.whole()) {
    if (stopped()) throw new Error(`Stopped. What was written so far is in the folder "${name}".`);
    if (of > COPY_MAX) throw new Error('This repository has more files than are written into a folder here.');
    if (!nameFits(path)) { left.push(path); continue; }
    const cut = path.lastIndexOf('/'), w = await (await (await dir(cut < 0 ? '' : path.slice(0, cut))).getFileHandle(path.slice(cut + 1), { create: true })).createWritable();
    await w.write(bytes as Uint8Array<ArrayBuffer>); await w.close();
    if (++n % 10 === 0) say(`Writing into "${name}"…`, n / of);
  }
  return { name, left };
}
/** The same as one ZIP file. */
export async function toZip(repo: Repo, say: Say, stopped: () => boolean): Promise<{ name: string; left: string[] }> {
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate'), parts: Uint8Array<ArrayBuffer>[] = [], left: string[] = [];
  let bad: Error | null = null;
  const zip = new Zip((e, b) => { if (e) bad = e; else parts.push(b as Uint8Array<ArrayBuffer>); });
  let n = 0;
  for await (const [path, bytes, of] of repo.whole()) {
    if (stopped()) throw new Error('Stopped.');
    if (!nameFits(path)) { left.push(path); continue; }
    const f = path.endsWith('.pack') ? new ZipPassThrough(`${repo.title}/${path}`) : new ZipDeflate(`${repo.title}/${path}`, { level: 6 });
    zip.add(f); f.push(bytes, true);
    if (bad) throw bad;
    if (++n % 20 === 0) { say('Packing…', n / of); await new Promise((ok) => setTimeout(ok)); }
  }
  zip.end();
  await saveFile(`${repo.title}.zip`, new Blob(parts, { type: 'application/zip' }));
  return { name: `${repo.title}.zip`, left };
}
