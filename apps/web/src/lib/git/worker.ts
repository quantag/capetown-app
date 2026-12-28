// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import './buffer';
import * as git from 'isomorphic-git';
import diff3Merge from 'diff3';
import { DIFF, diff, isBinary, type Diff } from './diff';
import { MemFs } from './memfs';
import { TooLarge, checkPack } from './packCheck';
import type { Ask, Author, BranchInfo, Change, CommitInfo, Merged, Reply, StateFiles, TreeChange } from './types';

/**
 * Git itself, for one open repository: isomorphic-git beside the page, with its files in memory. This worker reads
 * what strangers wrote (packs, trees, names), so it is given nothing it could lose: no token, no key of the Disk, and
 * no network. Its requests go to the page, which allows only the open repository's own three (remote.ts), and what it
 * says is checked there again.
 *
 * It never writes working files. It says what they should be; the page puts them where the repository lies.
 */
const W = '/w', G = `${W}/.git`, ORIGIN = 'refs/remotes/origin/';
const CAPS = { depth: 50, path: 1000, entries: 200_000, commits: 20_000 };
const fs = new MemFs((path, data) => {
  // In front of everything that reads a pack. Nothing else is written that a stranger decides about.
  if (path.endsWith('.pack')) checkPack(data);
  if ((held += data.length) > 1.5 * 1024 ** 3) throw new TooLarge('This repository is larger than can be opened here.');
});
let held = 0;
let cache = {}, url = '';
const base = { fs, dir: W, gitdir: G };
const enc = new TextEncoder();

// ---------- the page: requests to the server, and steps to show ----------
let n = 0;
const waiting = new Map<number, { ok: (r: Reply) => void; bad: (e: Error) => void }>();
const say = (text: string, part?: number) => self.postMessage({ say: text, part });
const http = {
  async request(q: { url: string; method?: string; headers?: Record<string, string>; body?: AsyncIterable<Uint8Array> | Iterable<Uint8Array> }) {
    const parts: Uint8Array[] = [];
    let size = 0;
    if (q.body) for await (const p of q.body) { parts.push(p); size += p.length; }
    const body = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { body.set(p, at); at += p.length; }
    const ask: Ask = { url: q.url, method: q.method ?? 'GET', headers: q.headers ?? {}, body };
    const r = await new Promise<Reply>((ok, bad) => { waiting.set(++n, { ok, bad }); self.postMessage({ ask, n }, { transfer: [body.buffer] }); });
    return { url: q.url, method: ask.method, headers: r.headers, body: [r.body] as unknown as AsyncIterableIterator<Uint8Array>, statusCode: r.status, statusMessage: r.reason };
  },
};
const progress = (e: { phase: string; loaded: number; total?: number }) => say(e.phase, e.total ? e.loaded / e.total : undefined);

// ---------- trees ----------
export interface Leaf { path: string; oid: string; mode: string; type: 'blob' | 'commit' }
/** Everything a commit's tree holds. Counts while it walks: a few KB of trees that hold each other can name billions of paths. */
async function leaves(treeish: string, most: number): Promise<Leaf[]> {
  const out: Leaf[] = [], todo: { oid: string; at: string; depth: number }[] = [{ oid: treeish, at: '', depth: 0 }];
  let seen = 0;
  while (todo.length) {
    const t = todo.pop()!;
    const { tree } = await git.readTree({ ...base, cache, oid: t.oid });
    for (const e of tree) {
      const path = t.at + e.path;
      if (++seen > CAPS.entries || out.length >= most) throw new TooLarge(`This repository has more than ${most.toLocaleString('en')} files, more than fit here.`);
      if (path.length > CAPS.path) throw new TooLarge('This repository has a path that is longer than 1,000 signs, so it is not opened here.');
      if (e.type === 'tree') { if (t.depth >= CAPS.depth) throw new TooLarge('The folders of this repository lie more than 50 deep, so it is not opened here.'); todo.push({ oid: e.oid, at: `${path}/`, depth: t.depth + 1 }); } else out.push({ path, oid: e.oid, mode: e.mode, type: e.type as Leaf['type'] });
    }
  }
  return out;
}
/** What differs between two trees, without going into folders that are the same in both. */
async function between(a: string | null, b: string | null, most = 5000): Promise<TreeChange[]> {
  const out: TreeChange[] = [], todo: { a: string | null; b: string | null; at: string; depth: number }[] = [{ a, b, at: '', depth: 0 }];
  let seen = 0;
  const read = async (oid: string | null) => new Map((oid ? (await git.readTree({ ...base, cache, oid })).tree : []).map((e) => [e.path, e]));
  while (todo.length) {
    const t = todo.pop()!;
    if (t.depth > CAPS.depth) throw new TooLarge('The folders of this repository lie more than 50 deep.');
    const [x, y] = await Promise.all([read(t.a), read(t.b)]);
    for (const name of new Set([...x.keys(), ...y.keys()])) {
      const p = x.get(name), q = y.get(name), path = t.at + name;
      if (++seen > CAPS.entries || out.length >= most) throw new TooLarge('More files differ here than can be shown.');
      if (path.length > CAPS.path) throw new TooLarge('A path here is longer than 1,000 signs.');
      if (p && q && p.oid === q.oid && p.mode === q.mode) continue;
      const pt = p?.type === 'tree', qt = q?.type === 'tree';
      if (pt || qt) todo.push({ a: pt ? p!.oid : null, b: qt ? q!.oid : null, at: `${path}/`, depth: t.depth + 1 });
      const was = p && !pt ? { oid: p.oid, mode: p.mode } : null, now = q && !qt ? { oid: q.oid, mode: q.mode } : null;
      if (was || now) out.push({ path, was, now });
    }
  }
  return out.sort((m, k) => (m.path < k.path ? -1 : 1));
}
/** A tree with some paths changed. Only the folders on the way to them are written anew. */
async function changedTree(oid: string | null, changes: { path: string[]; to: { oid: string; mode: string } | null }[]): Promise<string | null> {
  const now = new Map((oid ? (await git.readTree({ ...base, cache, oid })).tree : []).map((e) => [e.path, e]));
  const deeper = new Map<string, typeof changes>();
  for (const c of changes) {
    const [name, ...rest] = c.path;
    if (rest.length) { const l = deeper.get(name) ?? []; l.push({ path: rest, to: c.to }); deeper.set(name, l); } else if (c.to) now.set(name, { path: name, oid: c.to.oid, mode: c.to.mode, type: c.to.mode === '160000' ? 'commit' : 'blob' }); else if (now.get(name)?.type !== 'tree') now.delete(name);
  }
  for (const [name, list] of deeper) {
    const had = now.get(name), t = await changedTree(had?.type === 'tree' ? had.oid : null, list);
    if (t) now.set(name, { path: name, oid: t, mode: '040000', type: 'tree' }); else if (had?.type === 'tree') now.delete(name);
  }
  return now.size ? git.writeTree({ ...base, tree: [...now.values()] }) : null;
}
/** Git's list of the files it has put out (index, version 2). With no times in it, git looks at each file once and is content. */
async function indexOf(list: Leaf[]): Promise<Uint8Array> {
  const rows = list.map((f) => ({ f, name: enc.encode(f.path) })).sort((a, b) => { for (let i = 0; i < a.name.length && i < b.name.length; i++) if (a.name[i] !== b.name[i]) return a.name[i] - b.name[i]; return a.name.length - b.name.length; });
  const size = (n: number) => Math.floor((62 + n + 8) / 8) * 8;
  const out = new Uint8Array(12 + rows.reduce((s, r) => s + size(r.name.length), 0) + 20), v = new DataView(out.buffer);
  out.set(enc.encode('DIRC')); v.setUint32(4, 2); v.setUint32(8, rows.length);
  let at = 12;
  for (const { f, name } of rows) {
    v.setUint32(at + 24, parseInt(f.mode, 8));
    for (let i = 0; i < 20; i++) out[at + 40 + i] = parseInt(f.oid.slice(i * 2, i * 2 + 2), 16);
    v.setUint16(at + 60, Math.min(name.length, 0xfff));
    out.set(name, at + 62); at += size(name.length);
  }
  out.set(new Uint8Array(await crypto.subtle.digest('SHA-1', out.subarray(0, at))), at);
  return out;
}
const treeOf = async (commit: string) => (await git.readCommit({ ...base, cache, oid: commit })).commit.tree;
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const blob = async (oid: string) => new Uint8Array((await git.readBlob({ ...base, cache, oid })).blob);

// ---------- branches and commits ----------
const branch = async () => (await git.currentBranch({ ...base })) || 'main';
const resolve = (ref: string) => git.resolveRef({ ...base, ref }).catch(() => null);
const head = async () => resolve(`refs/heads/${await branch()}`);
/** Commits that `from` has and `not` has not. */
async function reach(from: string | null, not: string[]): Promise<number> {
  if (!from || not.includes(from)) return 0;
  const walk = async (start: string[], stop: Set<string>) => {
    const seen = new Set<string>(), todo = [...start];
    while (todo.length && seen.size < CAPS.commits) {
      const o = todo.pop()!;
      if (seen.has(o) || stop.has(o)) continue;
      const c = await git.readCommit({ ...base, cache, oid: o }).catch(() => null);
      if (!c) continue; // Older than what was fetched.
      seen.add(o); todo.push(...c.commit.parent);
    }
    return seen;
  };
  return (await walk([from], await walk(not, new Set()))).size;
}
const inChain = async (older: string, newer: string) => older === newer || (await git.isDescendent({ ...base, cache, oid: newer, ancestor: older, depth: -1 }).catch(() => false));

const config = () => {
  // Written here each time, and never read from a repository or a file that came from anywhere: no setting of a stranger counts.
  fs.put(`${G}/config`, enc.encode(`[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = false\n\tsymlinks = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`));
};
const refOk = (name: string) => { if (!name || name.length > 200 || /[\s~^:?*[\\\x00-\x1f\x7f]|\.\.|@\{|^[-/.]|[/.]$|\/\/|\/\.|\.lock(\/|$)/.test(name)) throw new Error('This cannot be the name of a branch.'); return name; };

async function fetchRef(name: string, depth: number | undefined, deeper = false): Promise<string> {
  const had = await resolve(ORIGIN + name);
  await git.fetch({ ...base, cache, http, url, remote: 'origin', ref: had ? ORIGIN + name : name, remoteRef: `refs/heads/${name}`, singleBranch: true, tags: false, ...(depth ? { depth } : {}), ...(deeper ? { relative: true } : {}), onProgress: progress, onMessage: (m: string) => say(m.slice(0, 200)) });
  const now = await resolve(ORIGIN + name);
  if (!now) throw new Error('The server did not send this branch.');
  return now;
}
async function remoteBranches(): Promise<{ list: BranchInfo[]; first: string | null }> {
  const refs = await git.listServerRefs({ http, url, protocolVersion: 1, symrefs: true });
  const list = refs.filter((r) => r.ref.startsWith('refs/heads/')).slice(0, 2000).map((r) => ({ name: r.ref.slice(11), oid: r.oid }));
  const h = refs.find((r) => r.ref === 'HEAD');
  const first = h?.target?.startsWith('refs/heads/') ? h.target.slice(11) : list.find((b) => b.oid === h?.oid)?.name ?? list.find((b) => b.name === 'main' || b.name === 'master')?.name ?? list[0]?.name ?? null;
  return { list, first };
}

const work = {
  /** Begins with nothing: a repository that is about to be fetched. */
  async start(remote: string) { url = remote; config(); fs.put(`${G}/HEAD`, enc.encode('ref: refs/heads/main\n')); for (const d of ['objects/pack', 'objects/info', 'refs/heads', 'refs/tags']) { fs.put(`${G}/${d}/.x`, new Uint8Array(0)); fs.drop(`${G}/${d}/.x`); } },
  /** Opens one that was kept: its small files, and its packs. */
  async open(remote: string, files: StateFiles) {
    await work.start(remote);
    for (const [p, b] of files) if (KEPT.test(p) && !p.includes('..')) fs.put(`${G}/${p}`, b);
  },
  branches: remoteBranches,
  /** Fetches one branch and makes it the one that is worked on. Gives its commit, or null for an empty repository. */
  async clone(name: string, depth?: number): Promise<string> {
    refOk(name);
    const oid = await fetchRef(name, depth);
    await git.writeRef({ ...base, ref: `refs/heads/${name}`, value: oid, force: true });
    await git.writeRef({ ...base, ref: 'HEAD', value: `refs/heads/${name}`, symbolic: true, force: true });
    return oid;
  },
  async empty(name: string) { await git.writeRef({ ...base, ref: 'HEAD', value: `refs/heads/${refOk(name)}`, symbolic: true, force: true }); },
  /** `depth`: so many commits of it. `more`: so many older ones than are here. */
  async fetch(name: string, depth?: number, more?: boolean) { return fetchRef(refOk(name), depth, more); },
  async where(): Promise<{ branch: string; head: string | null; remote: string | null; ahead: number; behind: number; locals: string[]; shallow: boolean }> {
    const b = await branch(), h = await head(), r = await resolve(ORIGIN + b);
    // A branch that the server does not have yet: what none of the server's branches holds is new.
    const known: string[] = r ? [r] : [];
    if (!r) for (const n of await git.listBranches({ ...base, remote: 'origin' }).catch(() => [] as string[])) { const o = await resolve(ORIGIN + n); if (o) known.push(o); }
    return { branch: b, head: h, remote: r, ahead: await reach(h, known), behind: r ? await reach(r, h ? [h] : []) : 0, locals: await git.listBranches({ ...base }), shallow: fs.all(G).some(([p]) => p === 'shallow') };
  },
  /** The files of a commit. */
  async files(commit: string | null, most: number): Promise<Leaf[]> { return commit ? leaves(await treeOf(commit), most) : []; },
  async between(a: string | null, b: string | null): Promise<TreeChange[]> { return between(a ? await treeOf(a) : null, b ? await treeOf(b) : null, 50_000); },
  /** What a commit changed against the one before it (the first of them, for one that joins two). */
  async changesOf(commit: string): Promise<{ changes: TreeChange[]; edge?: true }> {
    const c = (await git.readCommit({ ...base, cache, oid: commit })).commit;
    if (c.parent.length && !(await git.readCommit({ ...base, cache, oid: c.parent[0] }).catch(() => null))) return { changes: [], edge: true };
    return { changes: await between(c.parent.length ? await treeOf(c.parent[0]) : null, c.tree) };
  },
  blob,
  /** How large files are, before any is put anywhere. */
  async sizes(oids: string[]): Promise<number[]> { const out = []; for (const o of oids) out.push((await blob(o)).length); return out; },
  async blobs(oids: string[]): Promise<Uint8Array[]> { const out = []; for (const o of oids) out.push(await blob(o)); return out; },
  async hash(b: Uint8Array): Promise<string> { return (await git.hashBlob({ object: b })).oid; },
  /** The difference of two contents, each an object of the repository or bytes. */
  async diff(a: string | Uint8Array | null, b: string | Uint8Array | null): Promise<Diff> {
    const get = async (x: string | Uint8Array | null) => (typeof x === 'string' ? blob(x) : x);
    return diff(await get(a), await get(b));
  },
  /** Which of these new files the repository's .gitignore files leave out. */
  async ignored(rules: [string, Uint8Array][], paths: string[]): Promise<string[]> {
    for (const [p] of fs.all(W)) if (!p.startsWith('.git/')) fs.drop(`${W}/${p}`);
    for (const [p, b] of rules) if (b.length < 200_000) fs.put(`${W}/${p}`, b);
    const out: string[] = [];
    for (const p of paths) if (await git.isIgnored({ ...base, filepath: p }).catch(() => false)) out.push(p);
    return out;
  },
  async commit(changes: Change[], message: string, author: Author, second?: string): Promise<string> {
    const h = await head(), list: { path: string[]; to: { oid: string; mode: string } | null }[] = [];
    for (const c of changes) list.push({ path: c.path.split('/'), to: c.to === null ? null : { mode: c.to.mode, oid: c.to.oid ?? await git.writeBlob({ ...base, blob: c.to.bytes! }) } });
    let tree = await changedTree(h ? await treeOf(h) : null, list);
    if (!tree) { tree = await git.writeTree({ ...base, tree: [] }); if (tree !== EMPTY_TREE) throw new Error('The commit could not be written.'); }
    const who = { name: author.name, email: author.email };
    return git.commit({ ...base, cache, message, tree, parent: [...(h ? [h] : []), ...(second ? [second] : [])], author: who, committer: who, ref: `refs/heads/${await branch()}` });
  },
  async log(ref: string | null, most: number): Promise<{ list: CommitInfo[]; more: boolean }> {
    const from = ref ?? await head();
    if (!from) return { list: [], more: false };
    const l = await git.log({ ...base, cache, ref: from, depth: most + 1 });
    return { more: l.length > most, list: l.slice(0, most).map(({ oid, commit: c }) => ({ oid, message: c.message.slice(0, 5000), name: c.author.name.slice(0, 200), email: c.author.email.slice(0, 200), at: c.author.timestamp * 1000, parents: c.parent })) };
  },
  /** The branch goes to a commit it can reach (a pull with nothing of one's own). */
  async forward(to: string) { await git.writeRef({ ...base, ref: `refs/heads/${await branch()}`, value: to, force: true }); },
  /** Another branch becomes the one that is worked on. The page has put its files there already. */
  async turnTo(name: string, at?: string) {
    refOk(name);
    if (at) await git.writeRef({ ...base, ref: `refs/heads/${name}`, value: at, force: false });
    await git.writeRef({ ...base, ref: 'HEAD', value: `refs/heads/${name}`, symbolic: true, force: true });
  },
  async commitOf(name: string, remote = false) { return resolve(`${remote ? ORIGIN : 'refs/heads/'}${refOk(name)}`); },
  /** How this branch and the server's go together, and if both have something new, the files of both joined. */
  async join(theirs: string): Promise<Merged> {
    const ours = await head();
    if (!ours) return { how: 'forward' };
    if (await inChain(theirs, ours)) return { how: 'none' };
    if (await inChain(ours, theirs)) return { how: 'forward' };
    const bases = await git.findMergeBase({ ...base, cache, oids: [ours, theirs] });
    if (!bases.length) return { how: 'apart' };
    const start = await treeOf(bases[0]), [mine, other] = await Promise.all([between(start, await treeOf(ours), 50_000), between(start, await treeOf(theirs), 50_000)]);
    const own = new Map(mine.map((c) => [c.path, c.now])), files: Change[] = [], clash: string[] = [], odd: string[] = [];
    for (const c of other) {
      if (!own.has(c.path)) {
        // A file where the other side now has a folder, or the other way round.
        if (c.now && mine.some((m) => m.now && (m.path.startsWith(`${c.path}/`) || c.path.startsWith(`${m.path}/`)))) odd.push(c.path); else files.push({ path: c.path, to: c.now });
        continue;
      }
      const m = own.get(c.path)!;
      if (m?.oid === c.now?.oid && m?.mode === c.now?.mode) continue;
      if (!m || !c.now || m.mode === '160000' || c.now.mode === '160000') { odd.push(c.path); continue; }
      const [o, a, b] = await Promise.all([c.was ? blob(c.was.oid) : new Uint8Array(0), blob(m.oid), blob(c.now.oid)]);
      if ([o, a, b].some((x) => isBinary(x) || x.length > DIFF.bytes)) { odd.push(c.path); continue; }
      const dec = new TextDecoder(), cut = (x: Uint8Array) => dec.decode(x).split('\n');
      let bad = false;
      const text = diff3Merge(cut(a), cut(o), cut(b)).flatMap((r) => {
        if (r.ok) return r.ok;
        bad = true;
        return ['<<<<<<< yours', ...r.conflict!.a, '=======', ...r.conflict!.b, '>>>>>>> from the server'];
      }).join('\n');
      if (bad) clash.push(c.path);
      files.push({ path: c.path, to: { mode: m.mode === c.was?.mode ? c.now.mode : m.mode, bytes: enc.encode(text) } });
    }
    return { how: 'both', files, clash, odd };
  },
  async push(name: string, force: boolean): Promise<string> {
    refOk(name);
    const r = await git.push({ ...base, cache, http, url, remote: 'origin', ref: `refs/heads/${name}`, remoteRef: `refs/heads/${name}`, force, onProgress: progress, onMessage: (m: string) => say(m.slice(0, 200)) });
    const e = r.error ?? Object.values(r.refs ?? {}).find((x) => !x.ok)?.error;
    if (!r.ok || e) throw Object.assign(new Error(e ? String(e).slice(0, 500) : 'The server did not take the commits.'), { code: 'Refused' });
    const oid = await resolve(`refs/heads/${name}`);
    await git.writeRef({ ...base, ref: ORIGIN + name, value: oid!, force: true });
    return oid!;
  },
  /** What has to be kept of the repository besides its packs, and which packs there are. */
  async keep(): Promise<{ small: StateFiles; packs: string[] }> {
    const all = fs.all(G);
    return { small: all.filter(([p]) => KEPT.test(p) && !p.startsWith('objects/pack/')), packs: all.filter(([p]) => PACKS.test(p)).map(([p]) => p.slice(13)) };
  },
  /** Many single objects become one pack, so that what is kept at each commit stays small. */
  async tidy(): Promise<void> {
    const loose = fs.all(G).map(([p, b]) => ({ m: /^objects\/([0-9a-f]{2})\/([0-9a-f]{38})$/.exec(p), p, n: b.length })).filter((x) => x.m);
    if (loose.length < 200 && loose.reduce((s, x) => s + x.n, 0) < 2_000_000) return;
    const { filename } = await git.packObjects({ ...base, cache, oids: loose.map((x) => x.m![1] + x.m![2]), write: true });
    await git.indexPack({ ...base, cache, filepath: `.git/objects/pack/${filename}` });
    if (!fs.all(G).some(([p]) => p === `objects/pack/${filename.replace(/pack$/, 'idx')}`)) return;
    for (const x of loose) fs.drop(`${G}/${x.p}`);
    cache = {};
  },
  async pack(name: string): Promise<Uint8Array> { return fs.promises.readFile(`${G}/objects/pack/${name}`) as Promise<Uint8Array>; },
  /** All files of .git for a folder of a computer, with an index that says that the files there are those of the commit. */
  async plain(remote: string): Promise<StateFiles> {
    const h = await head(), b = await branch(), q = b.replace(/"/g, '\\"');
    const own = enc.encode(`[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = false\n\tsymlinks = false\n[remote "origin"]\n\turl = ${remote}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch "${q}"]\n\tremote = origin\n\tmerge = refs/heads/${b}\n`);
    const index = await indexOf(h ? await leaves(await treeOf(h), 60_000) : []);
    return [...fs.all(G).filter(([p]) => KEPT.test(p)), ['config', own], ['index', index]];
  },
};
/** What of .git is ever kept or taken in: no config, no hooks, nothing else. */
const PACKS = /^objects\/pack\/pack-[0-9a-f]{40}\.(pack|idx)$/;
const KEPT = /^(HEAD|shallow|packed-refs|refs\/(heads|remotes\/origin|tags)\/[^\s]+|objects\/[0-9a-f]{2}\/[0-9a-f]{38}|objects\/pack\/pack-[0-9a-f]{40}\.(pack|idx))$/;
export type Work = typeof work;

/** The library's words for what people meet, said plainly. */
function words(e: any): { text: string; code?: string } {
  const code = String(e?.code ?? ''), m = String(e?.message ?? e).slice(0, 1000);
  if (e?.code === 'Stopped') return { text: m, code: 'stopped' };
  if (e instanceof TooLarge) return { text: m, code: 'large' };
  if (code === 'HttpError') { const s = e.data?.statusCode; return { text: s === 401 || s === 403 ? 'The server did not let us in. Either there is no such repository, or this account may not do this there.' : s === 404 ? 'There is no such repository, or this account cannot see it.' : `The server answered ${s}.`, code: s === 401 || s === 403 || s === 404 ? 'denied' : 'http' }; }
  if (code === 'SmartHttpError') return { text: 'What answers at this address is not a git server.' };
  if (code === 'PushRejectedError') return { text: 'The server has commits that are not here yet. Pull first, then push.', code: 'behind' };
  if (code === 'UnsafeFilepathError') return { text: `This repository has a file name that could do harm on a computer, so it is not opened here. (${m})`, code: 'unsafe' };
  if (code === 'NotFoundError' && /shallow|object/i.test(m)) return { text: 'This needs older commits than were fetched.', code: 'older' };
  return { text: m, code: code || undefined };
}
let last: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<any>) => {
  const d = e.data;
  if (d.answer !== undefined) { const w = waiting.get(d.answer); waiting.delete(d.answer); if (w) { if (d.reply) w.ok(d.reply); else w.bad(new Error(d.bad)); } return; }
  // One after the other: two that write refs must not meet.
  last = last.then(async () => {
    try { const r = await (work as any)[d.what](...d.args); self.postMessage({ done: d.id, r }); } catch (x) { self.postMessage({ done: d.id, bad: words(x) }); }
    cache = Object.keys(cache).length > 50 ? {} : cache;
  });
};
