// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The files of git itself (.git) while a repository is open: a small file system in memory, as isomorphic-git wants
 * one. Nothing of it reaches a disk from here; what is to be kept is taken out with `all`. `watch` sees every file
 * before it is there, and may refuse it (worker.ts looks at a pack so, before anything reads it).
 */
type Node = { dir: true } | { dir?: undefined; data: Uint8Array; at: number };
const fault = (code: string, path: string) => Object.assign(new Error(`${code}: ${path}`), { code });
const norm = (p: string) => `/${p.split('/').filter((x) => x && x !== '.').join('/')}`;
const up = (p: string) => p.slice(0, Math.max(1, p.lastIndexOf('/')));

export class MemFs {
  private nodes = new Map<string, Node>([['/', { dir: true }]]);
  constructor(private watch: (path: string, data: Uint8Array) => void = () => {}) {}

  /** Every file under a folder, by its path in it. */
  all(under: string): [string, Uint8Array][] {
    const start = `${norm(under)}/`, out: [string, Uint8Array][] = [];
    for (const [p, n] of this.nodes) if (!n.dir && p.startsWith(start)) out.push([p.slice(start.length), n.data]);
    return out;
  }
  /** Writes a file with the folders it needs. */
  put(path: string, data: Uint8Array): void {
    const p = norm(path);
    for (let d = up(p); !this.nodes.has(d); d = up(d)) this.nodes.set(d, { dir: true });
    this.watch(p, data);
    this.nodes.set(p, { data, at: Date.now() });
  }
  drop(path: string): void { this.nodes.delete(norm(path)); }

  readonly promises = {
    readFile: async (path: string, o?: string | { encoding?: string }) => {
      const n = this.nodes.get(norm(path));
      if (!n) throw fault('ENOENT', path);
      if (n.dir) throw fault('EISDIR', path);
      return (typeof o === 'string' ? o : o?.encoding) ? new TextDecoder().decode(n.data) : n.data;
    },
    writeFile: async (path: string, data: Uint8Array | string) => {
      const p = norm(path);
      if (!this.nodes.get(up(p))?.dir) throw fault('ENOENT', path);
      if (this.nodes.get(p)?.dir) throw fault('EISDIR', path);
      // A view into a larger buffer would hold all of it, and a Buffer is not what the others expect.
      const b = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
      this.watch(p, b);
      this.nodes.set(p, { data: b, at: Date.now() });
    },
    unlink: async (path: string) => { const p = norm(path), n = this.nodes.get(p); if (!n || n.dir) throw fault('ENOENT', path); this.nodes.delete(p); },
    readdir: async (path: string) => {
      const p = norm(path), n = this.nodes.get(p);
      if (!n) throw fault('ENOENT', path);
      if (!n.dir) throw fault('ENOTDIR', path);
      const start = p === '/' ? '/' : `${p}/`, out: string[] = [];
      for (const k of this.nodes.keys()) if (k !== p && k.startsWith(start) && !k.includes('/', start.length)) out.push(k.slice(start.length));
      return out.sort();
    },
    mkdir: async (path: string) => {
      const p = norm(path);
      if (this.nodes.has(p)) throw fault('EEXIST', path);
      if (!this.nodes.get(up(p))?.dir) throw fault('ENOENT', path);
      this.nodes.set(p, { dir: true });
    },
    rmdir: async (path: string) => { const p = norm(path); if (!this.nodes.get(p)?.dir) throw fault('ENOENT', path); for (const k of this.nodes.keys()) if (k.startsWith(`${p}/`)) throw fault('ENOTEMPTY', path); this.nodes.delete(p); },
    stat: async (path: string) => this.stat(path),
    lstat: async (path: string) => this.stat(path),
    readlink: async (path: string): Promise<string> => { throw fault('EINVAL', path); },
    symlink: async (_to: string, path: string): Promise<void> => { throw fault('EPERM', path); },
    chmod: async () => {},
  };
  private stat(path: string) {
    const n = this.nodes.get(norm(path));
    if (!n) throw fault('ENOENT', path);
    const at = n.dir ? 0 : n.at;
    return { type: n.dir ? 'dir' : 'file', mode: n.dir ? 0o040755 : 0o100644, size: n.dir ? 0 : n.data.length, ino: 0, dev: 0, uid: 0, gid: 0, mtimeMs: at, ctimeMs: at, isFile: () => !n.dir, isDirectory: () => !!n.dir, isSymbolicLink: () => false };
  }
}
