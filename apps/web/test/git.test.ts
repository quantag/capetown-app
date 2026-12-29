// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
//
// Git in Apps, Development: the worker that reads repositories against the real git of this computer, and the rules
// about what may be asked, what may lie on the Disk and what a stranger's repository must not do.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { allowed, pageOf, readRemote, remoteText, repoName, workUrl } from '../src/lib/git/remote';
import { checkPack } from '../src/lib/git/packCheck';
import { diff } from '../src/lib/git/diff';
import { judged, mayAccept, placeOf } from '../src/lib/git/certs';
import type { Work } from '../src/lib/git/worker';

const git = (dir: string, ...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'Ada', GIT_AUTHOR_EMAIL: 'ada\x40example.org', GIT_COMMITTER_NAME: 'Ada', GIT_COMMITTER_EMAIL: 'ada\x40example.org' } }).trim();
const put = (dir: string, path: string, text: string | Uint8Array) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
const str = (b: Uint8Array) => new TextDecoder().decode(b), bytes = (t: string) => new TextEncoder().encode(t);

/** A worker of its own, with its requests answered by git itself as a web server would call it. */
async function begin(bare: string) {
  let n = 0;
  const waiting = new Map<number, { ok: (r: any) => void; bad: (e: Error) => void }>(), asked: string[] = [];
  const self: any = {
    postMessage(m: any) {
      if (m.done !== undefined) { const w = waiting.get(m.done)!; if (m.bad) w.bad(Object.assign(new Error(m.bad.text), { code: m.bad.code })); else w.ok(m.r); return; }
      if (!m.ask) return;
      const u = new URL(m.ask.url), first = m.ask.method === 'GET', service = first ? u.searchParams.get('service')! : u.pathname.split('/').pop()!;
      asked.push(`${m.ask.method} ${u.pathname}${u.search}`);
      const r = spawnSync('git', [service.slice(4), '--stateless-rpc', ...(first ? ['--advertise-refs'] : []), bare], { input: Buffer.from(m.ask.body), maxBuffer: 1 << 28 });
      const head = `# service=${service}\n`, body = first ? Buffer.concat([Buffer.from((head.length + 4).toString(16).padStart(4, '0') + head + '0000'), r.stdout]) : r.stdout;
      setTimeout(() => self.onmessage({ data: { answer: m.n, reply: { status: 200, reason: '', headers: { 'content-type': `application/x-${service}-${first ? 'advertisement' : 'result'}` }, body: new Uint8Array(body) } } }));
    },
  };
  vi.stubGlobal('self', self); vi.resetModules();
  await import('../src/lib/git/worker');
  const w = new Proxy({}, { get: (_t, what: string) => (...args: unknown[]) => new Promise((ok, bad) => { const id = ++n; waiting.set(id, { ok, bad }); self.onmessage({ data: { id, what, args } }); }) }) as { [K in keyof Work]: (...a: Parameters<Work[K]>) => Promise<Awaited<ReturnType<Work[K]>>> };
  await w.start('https://git.example/a/b.git');
  return { w, asked };
}

let top: string, bare: string, own: string;
beforeAll(() => {
  top = mkdtempSync(join(tmpdir(), 'gitt-')); bare = join(top, 'b.git'); own = join(top, 'own');
  git(top, 'init', '-q', '--bare', '-b', 'main', bare); git(top, 'clone', '-q', bare, own);
  put(own, 'README.md', 'one\ntwo\nthree\n'); put(own, 'src/deep/a.txt', 'a\n'); put(own, 'bin.dat', new Uint8Array([0, 1, 2, 3])); put(own, '.gitignore', '*.log\nout/\n');
  git(own, 'add', '-A'); git(own, 'commit', '-qm', 'First');
  for (let i = 0; i < 5; i++) { put(own, 'count.txt', `${i}\n`); git(own, 'add', '-A'); git(own, 'commit', '-qm', `Count ${i}`); }
  git(own, 'push', '-q', 'origin', 'HEAD:main'); git(own, 'branch', 'other', 'HEAD~2'); git(own, 'push', '-q', 'origin', 'other');
});

describe('the worker against real git', () => {
  it('clones, commits, pushes, and git agrees with what it wrote', async () => {
    const { w, asked } = await begin(bare);
    const b = await w.branches();
    expect(b.first).toBe('main'); expect(b.list.map((x) => x.name).sort()).toEqual(['main', 'other']);
    const head = await w.clone('main');
    expect(head).toBe(git(own, 'rev-parse', 'HEAD'));
    const files = await w.files(head, 100);
    expect(files.map((f) => f.path).sort()).toEqual(['.gitignore', 'README.md', 'bin.dat', 'count.txt', 'src/deep/a.txt']);
    expect(await w.sizes(files.map((f) => f.oid))).toEqual(files.map((f) => readFileSync(join(own, f.path)).length));
    expect(await w.ignored([['.gitignore', bytes('*.log\nout/\n')]], ['x.log', 'x.txt', 'out/y', 'src/z.log'])).toEqual(['x.log', 'out/y', 'src/z.log']);
    await w.commit([{ path: 'src/new/b.txt', to: { mode: '100644', bytes: bytes('b\n') } }, { path: 'src/deep/a.txt', to: null }, { path: 'README.md', to: { mode: '100644', bytes: bytes('one\n2\nthree\n') } }], 'From here\n', { name: 'Ben', email: 'ben\x40example.org' });
    expect((await w.where())).toMatchObject({ branch: 'main', ahead: 1, behind: 0 });
    await w.push('main', false);
    expect(asked.at(-1)).toBe('POST /a/b.git/git-receive-pack');
    expect(git(bare, 'fsck', '--full', '--strict')).not.toMatch(/error/);
    expect(git(bare, 'show', '--name-status', '--format=%an|%s', 'main').split('\n').filter(Boolean)).toEqual(['Ben|From here', 'M\tREADME.md', 'D\tsrc/deep/a.txt', 'A\tsrc/new/b.txt']);
    expect((await w.where()).ahead).toBe(0);
    const log = await w.log(null, 3);
    expect(log.list.map((c) => c.message.trim())).toEqual(['From here', 'Count 4', 'Count 3']); expect(log.more).toBe(true);
    expect((await w.changesOf(log.list[0].oid)).changes.map((c) => c.path)).toEqual(['README.md', 'src/deep/a.txt', 'src/new/b.txt']);
    // Kept and opened again: the same repository.
    const k = await w.keep(), packs = await Promise.all(k.packs.map(async (p) => [`objects/pack/${p}`, await w.pack(p)] as [string, Uint8Array])), two = await begin(bare);
    await two.w.open('https://git.example/a/b.git', [...k.small, ...packs, ['config', bytes('[core]\n\tsshCommand = evil\n')], ['hooks/pre-commit', bytes('evil')]]);
    expect((await two.w.where()).head).toBe(git(bare, 'rev-parse', 'main'));
    // As a folder of a computer, real git takes it for a clean clone, and nothing strange came along.
    const plain = await two.w.plain('https://git.example/a/b.git'), out = join(top, 'plain');
    for (const [p, x] of plain) put(out, `.git/${p}`, x);
    for (const d of ['refs/heads', 'objects']) mkdirSync(join(out, '.git', d), { recursive: true });
    for (const f of await two.w.files((await two.w.where()).head, 100)) put(out, f.path, await two.w.blob(f.oid));
    expect(git(out, 'status', '--porcelain')).toBe(''); expect(git(out, 'log', '--oneline').split('\n')).toHaveLength(7);
    expect(plain.some(([p]) => p.startsWith('hooks'))).toBe(false); expect(readFileSync(join(out, '.git/config'), 'utf8')).not.toContain('evil');
    git(own, 'pull', '-q', '--ff-only', 'origin', 'main');
  });
  it('takes only some commits, and older ones later', async () => {
    const { w } = await begin(bare);
    await w.clone('main', 2);
    expect((await w.log(null, 50)).list).toHaveLength(2); expect((await w.where()).shallow).toBe(true);
    await w.fetch('main', 2, true);
    expect((await w.log(null, 50)).list).toHaveLength(4);
  });
  it('joins what both changed, marks what clashes, and names what cannot be joined', async () => {
    const { w } = await begin(bare);
    const head = await w.clone('main');
    await w.commit([{ path: 'README.md', to: { mode: '100644', bytes: bytes('ONE\n2\nthree\n') } }, { path: 'count.txt', to: { mode: '100644', bytes: bytes('mine\n') } }, { path: 'bin.dat', to: { mode: '100644', bytes: new Uint8Array([0, 9]) } }], 'Mine', { name: 'Ben', email: 'b\x40example.org' });
    put(own, 'README.md', 'one\n2\nthree\nfour\n'); put(own, 'count.txt', 'theirs\n'); put(own, 'bin.dat', new Uint8Array([0, 8])); put(own, 'added.txt', 'x\n');
    git(own, 'add', '-A'); git(own, 'commit', '-qm', 'Theirs'); git(own, 'push', '-q', 'origin', 'HEAD:main');
    await expect(w.push('main', false)).rejects.toMatchObject({ code: 'behind' });
    const theirs = await w.fetch('main'), m = await w.join(theirs);
    expect(await w.where()).toMatchObject({ ahead: 1, behind: 1 });
    if (m.how !== 'both') throw new Error(m.how);
    expect(m.clash).toEqual(['count.txt']); expect(m.odd).toEqual(['bin.dat']);
    const got = Object.fromEntries(m.files.map((f) => [f.path, f.to]));
    expect(str(got['README.md']!.bytes!)).toBe('ONE\n2\nthree\nfour\n'); expect(str(got['count.txt']!.bytes!)).toBe('<<<<<<< yours\nmine\n=======\ntheirs\n>>>>>>> from the server\n'); expect(got['added.txt']!.oid).toBeTruthy();
    await w.commit([...m.files.filter((f) => f.path !== 'count.txt')], 'Joined', { name: 'Ben', email: 'b\x40example.org' }, theirs);
    await w.push('main', false);
    expect(git(bare, 'log', '-1', '--format=%P', 'main').split(' ')).toHaveLength(2); expect(git(bare, 'show', 'main:README.md')).toBe('ONE\n2\nthree\nfour');
    void head;
  });
  it('packs its many single objects, and loses none', async () => {
    const { w } = await begin(bare);
    await w.clone('main');
    await w.commit(Array.from({ length: 250 }, (_, i) => ({ path: `many/${i}.txt`, to: { mode: '100644', bytes: bytes(`${i}\n`) } })), 'Many', { name: 'Ben', email: 'b\x40example.org' });
    expect((await w.keep()).small.filter(([p]) => p.startsWith('objects/')).length).toBeGreaterThan(200);
    await w.tidy();
    expect((await w.keep()).small.filter(([p]) => p.startsWith('objects/'))).toHaveLength(0);
    expect((await w.files((await w.where()).head, 1000)).length).toBeGreaterThan(250);
    await w.turnTo('topic', (await w.where()).head!); await w.push('topic', false);
    expect(git(bare, 'ls-tree', '-r', '--name-only', 'topic').split('\n').length).toBeGreaterThan(250);
  });
});

describe('a stranger’s repository', () => {
  const obj = (type: string, body: Buffer) => createHash('sha1').update(`${type} ${body.length}\0`).update(body).digest();
  const pack = (objects: [number, number, Buffer][]) => {
    const parts = [Buffer.from('PACK'), Buffer.from([0, 0, 0, 2]), Buffer.alloc(4)]; parts[2].writeUInt32BE(objects.length);
    for (const [type, size, body] of objects) { let s = size, c = (type << 4) | (s & 15); s = Math.floor(s / 16); const h: number[] = []; while (s) { h.push(c | 128); c = s & 127; s = Math.floor(s / 128); } h.push(c); parts.push(Buffer.from(h), deflateSync(body)); }
    const all = Buffer.concat(parts); return new Uint8Array(Buffer.concat([all, createHash('sha1').update(all).digest()]));
  };
  it('is refused when an object says it is huge, or there are too many', () => {
    expect(() => checkPack(pack([[3, 60 * 1024 * 1024, Buffer.from('x')]]))).toThrow();
    const many = pack([[3, 1, Buffer.from('x')]]); new DataView(many.buffer).setUint32(8, 5_000_000);
    expect(() => checkPack(many)).toThrow();
    expect(() => checkPack(pack([[3, 1, Buffer.from('x')]]))).not.toThrow();
  });
  it('is refused with names that lead out of its folder', async () => {
    const evil = join(top, 'evil.git'); git(top, 'init', '-q', '--bare', '-b', 'main', evil);
    const write = (type: string, body: Buffer) => execFileSync('git', ['hash-object', '-t', type, '-w', '--stdin', '--literally'], { cwd: evil, input: body, encoding: 'utf8' }).trim();
    const blob = write('blob', Buffer.from('x'));
    for (const name of ['..', '.git', '.GIT', 'a/../../x']) {
      const tree = write('tree', Buffer.concat([Buffer.from(`100644 ${name}\0`), Buffer.from(blob, 'hex')])), commit = write('commit', Buffer.from(`tree ${tree}\nauthor A <a> 1 +0000\ncommitter A <a> 1 +0000\n\nx\n`));
      git(evil, 'update-ref', 'refs/heads/main', commit);
      const { w } = await begin(evil);
      await expect(w.clone('main').then((h) => w.files(h, 100)), name).rejects.toThrow();
    }
    void obj;
  });
  it('is refused when a few trees name millions of paths', async () => {
    const bomb = join(top, 'bomb.git'); git(top, 'init', '-q', '--bare', '-b', 'main', bomb);
    const write = (type: string, body: Buffer) => execFileSync('git', ['hash-object', '-t', type, '-w', '--stdin'], { cwd: bomb, input: body, encoding: 'utf8' }).trim();
    let id = write('blob', Buffer.from('x')), mode = '100644';
    for (let d = 0; d < 9; d++) { id = write('tree', Buffer.concat(Array.from({ length: 10 }, (_, i) => Buffer.concat([Buffer.from(`${mode} f${i}\0`), Buffer.from(id, 'hex')])))); mode = '40000'; }
    git(bomb, 'update-ref', 'refs/heads/main', write('commit', Buffer.from(`tree ${id}\nauthor A <a> 1 +0000\ncommitter A <a> 1 +0000\n\nx\n`)));
    const { w } = await begin(bomb), h = await w.clone('main'), t = Date.now();
    await expect(w.files(h, 20_000)).rejects.toMatchObject({ code: 'large' });
    expect(Date.now() - t).toBeLessThan(20_000);
  });
});

describe('addresses', () => {
  it('reads what people paste', () => {
    for (const t of ['owner/name', 'https://github.com/owner/name', 'https://www.github.com/owner/name/tree/main/src', 'git clone https://github.com/owner/name.git']) expect(remoteText(readRemote(t))).toBe('https://github.com/owner/name.git');
    const s = readRemote('git\x40github.com:owner/name.git');
    expect(s).toEqual({ kind: 'ssh', host: 'github.com', user: 'git', path: 'owner/name.git' }); expect(readRemote(remoteText(s))).toEqual(s);
    const p = readRemote('ssh://git\x40code.example:2222/srv/x.git'); expect(p).toMatchObject({ port: 2222, path: '/srv/x.git' }); expect(readRemote(remoteText(p))).toEqual(p);
    expect(repoName(s)).toBe('name'); expect(pageOf(s)).toBe('https://github.com/owner/name');
    for (const t of ['', 'http://github.com/a/b', 'https://u:p\x40github.com/a/b', 'https://github.com/a', 'ssh://-oProxy=x\x40h/a', "git\x40h:a'b", 'git\x40h:../x', 'file:///etc', 'https://h/a/../../b\nX: y']) expect(() => { const r = readRemote(t); if (/[\n']/.test(remoteText(r))) return r; throw new Error('read as ' + remoteText(r)); }, t).toThrow();
  });
  it('lets the worker ask only for its own repository', () => {
    const r = readRemote('owner/name'), u = workUrl(r);
    expect(allowed(r, 'GET', `${u}/info/refs?service=git-upload-pack`, false)).toEqual({ service: 'git-upload-pack', first: true });
    expect(allowed(r, 'POST', `${u}/git-upload-pack`, false)).toEqual({ service: 'git-upload-pack', first: false });
    expect(allowed(r, 'POST', `${u}/git-receive-pack`, true)).toBeTruthy();
    for (const [m, x] of [['POST', `${u}/git-receive-pack`], ['GET', `${u}/info/refs?service=git-receive-pack`], ['GET', `${u}/info/refs?service=git-upload-pack&x=1`], ['GET', u], ['PUT', `${u}/git-upload-pack`], ['POST', 'https://github.com/owner/other.git/git-upload-pack'], ['POST', 'https://evil.example/owner/name.git/git-upload-pack'], ['POST', `${u}/../name.git/x/git-upload-pack`], ['GET', 'https://api.github.com/user']]) expect(allowed(r, m, x, false), `${m} ${x}`).toBeNull();
  });
});

describe('differences', () => {
  it('shows lines that came and went, and does not hang on large ones', () => {
    const d: any = diff(bytes('a\nb\nc\n'), bytes('a\nB\nc\n'));
    expect(JSON.stringify(d)).toContain('B');
    const t = Date.now(); diff(bytes(Array.from({ length: 30_000 }, (_, i) => `a${i}`).join('\n')), bytes(Array.from({ length: 30_000 }, (_, i) => `b${i}`).join('\n')));
    expect(Date.now() - t).toBeLessThan(5000);
  });
});

/** What the door to a server asks for, with the server's answers played here. */
const asked: { method: string; host: string; path: string; headers: [string, string][] }[] = [];
let answers: { status: number; reason: string; headers: Record<string, string>; body: Uint8Array }[] = [];
const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../src/lib/storage', () => ({ secureGet: async (k: string) => structuredClone(store.get(k)), secureSet: async (k: string, v: unknown) => { store.set(k, structuredClone(v)); } }));
vi.mock('../src/lib/git/http', () => ({ ask: async (q: any) => { asked.push(q); return answers.shift(); } }));

describe('a server that sends on', () => {
  const r = { kind: 'https' as const, host: 'git.example.org', path: 'owner/old.git' }, tail = '/info/refs?service=git-upload-pack', none = new Uint8Array();
  const answer = (status: number, location?: string, reason = '') => ({ status, reason, headers: location === undefined ? {} : { location } as Record<string, string>, body: none });
  const door = async (list: typeof answers, moved = (_: string) => {}) => { const { httpsDoor } = await import('../src/lib/git/https'); asked.length = 0; answers = list; return httpsDoor(r, false, { user: 'amy', token: 'secret-token-1' }, new AbortController().signal, () => {}, moved, { known: async () => undefined, ask: async () => false, keep: async () => {} }); };

  it('is followed to another path of the same host, once, and the rest of this action goes there', async () => {
    let to = '';
    const d = await door([answer(301, `https://git.example.org/owner/new.git${tail}`), answer(200), answer(200)], (p) => { to = p; });
    expect((await d.go('git-upload-pack', true, [], none)).status).toBe(200);
    await d.go('git-upload-pack', false, [], none);
    expect(to).toBe('owner/new.git');
    expect(asked.map((a) => `${a.method} ${a.host}${a.path}`)).toEqual([`GET git.example.org/owner/old.git${tail}`, `GET git.example.org/owner/new.git${tail}`, 'POST git.example.org/owner/new.git/git-upload-pack']);
  });
  it('is not followed anywhere else, and nothing is sent there', async () => {
    for (const to of [`https://evil.example/owner/new.git${tail}`, `https://git.example.org:8443/owner/new.git${tail}`, `http://git.example.org/owner/new.git${tail}`, `https://a:b\x40git.example.org/owner/new.git${tail}`, `//evil.example/o/n.git${tail}`, 'https://git.example.org/login', `https://git.example.org/~root/x.git${tail}`, 'javascript:alert(1)', '']) {
      const d = await door([answer(302, to), answer(200)]);
      await expect(d.go('git-upload-pack', true, [], none), to).rejects.toThrow(/another place/);
      expect(asked.length, to).toBe(1);
    }
  });
  it('is not followed twice, and never with what is sent', async () => {
    const twice = await door([answer(301, `/owner/new.git${tail}`), answer(301, `/owner/third.git${tail}`), answer(200)]);
    await expect(twice.go('git-upload-pack', true, [], none)).rejects.toThrow(/not followed/);
    expect(asked.length).toBe(2);
    const post = await door([answer(307, '/owner/new.git/git-upload-pack'), answer(200)]);
    await expect(post.go('git-upload-pack', false, [], none)).rejects.toThrow(/not followed/);
    expect(asked.length).toBe(1);
  });
  it('does not show the token in what the server says', async () => {
    const d = await door([answer(403, undefined, `no secret-token-1 ${btoa('amy:secret-token-1')}`)]);
    expect((await d.go('git-upload-pack', true, [], none)).reason).not.toMatch(/secret-token-1|YW15/);
  });
});

describe('a certificate that browsers would not take', () => {
  const A = 'a'.repeat(64), B = 'b'.repeat(64), r = { host: 'git.example.org', port: 8443 };
  const shown = (print: string, faults: string[] = ['expired']) => ({ print, trusted: !faults.length, faults, der: new Uint8Array() });
  /** Plays connections that show `certs` one after the other. `sent` counts those that were gone on with. */
  const play = (certs: ReturnType<typeof shown>[], known?: string, yes = true) => {
    const p = { sent: 0, tried: 0, asked: [] as string[][], kept: [] as string[], go: () => judged(r, { known: async () => p.kept.at(-1) ?? known, ask: async (q) => { p.asked.push(q.faults); return yes; }, keep: async (x) => { p.kept.push(x); } }, new AbortController().signal, async (cert) => { const c = certs[Math.min(p.tried++, certs.length - 1)], no = cert(c); if (no) throw new Error(no); p.sent++; return 'done'; }) };
    return p;
  };
  it('is asked about once, kept, and then the only one', async () => {
    const p = play([shown(A, ['expired', 'name'])]);
    expect(await p.go()).toBe('done'); expect(await p.go()).toBe('done');
    expect(p).toMatchObject({ asked: [['expired', 'name']], kept: [A], sent: 2, tried: 3 });
  });
  it('gets nothing after a no', async () => {
    const p = play([shown(A)], undefined, false);
    await expect(p.go()).rejects.toThrow(/has expired/); expect(p).toMatchObject({ sent: 0, kept: [], tried: 1 });
  });
  it('ends the connection when it is another one than was accepted, with no question', async () => {
    const p = play([shown(B)], A);
    await expect(p.go()).rejects.toThrow(/another certificate than the one you accepted/); expect(p).toMatchObject({ sent: 0, asked: [], kept: [] });
  });
  it('is not taken when the server shows a third one right after the yes', async () => {
    const p = play([shown(A), shown(B)]);
    await expect(p.go()).rejects.toThrow(/another certificate/); expect(p).toMatchObject({ sent: 0, kept: [A] }); expect(p.asked.length).toBe(1);
  });
  it('needs no question once it is in order, and that one counts from then on', async () => {
    const p = play([shown(B, [])], A); await p.go(); expect(p).toMatchObject({ sent: 1, asked: [], kept: [B] });
    const q = play([shown(B, [])]); await q.go(); expect(q).toMatchObject({ sent: 1, asked: [], kept: [] });
  });
  it('is never taken for a large public service', async () => {
    for (const h of ['github.com', 'api.github.com', 'gitlab.com']) expect(mayAccept(h)).toBe(false);
    expect(mayAccept('notgithub.com')).toBe(true); expect(placeOf({ host: 'h' })).toBe('h:443');
    let asked = false;
    await expect(judged({ host: 'github.com' }, { known: async () => A, ask: async () => (asked = true), keep: async () => {} }, new AbortController().signal, async (cert) => { const no = cert(shown(A)); if (no) throw new Error(no); })).rejects.toThrow(/Somebody may stand in between/);
    expect(asked).toBe(false);
  });
  it('goes to the other devices, but never replaces one that is known there', async () => {
    const { certOf, forgetCert, gitItems, keepCert, loadBook, takeGit } = await import('../src/lib/git/store');
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, now = Date.now(), item = (n: number, place: string, print: string) => ({ k: 'git.cert', id: id(n), v: now, d: { place, print } });
    await keepCert('git.example.org:443', A);
    expect((await gitItems()).filter((i) => i.k === 'git.cert')).toMatchObject([{ d: { place: 'git.example.org:443', print: A } }]);
    await takeGit([item(1, 'git.example.org:443', B), item(2, 'other.example.org:443', B), item(3, 'x y:1', B), item(4, 'third.example.org:443', 'zz')]);
    const b = await loadBook();
    expect(certOf(b, 'git.example.org:443')).toBe(A); expect(certOf(b, 'other.example.org:443')).toBe(B); expect(b.certs.length).toBe(2);
    await takeGit([{ k: 'git.cert', id: b.certs.find((c) => c.print === A)!.id, v: now + 5000, gone: true }]);
    expect(certOf(await loadBook(), 'git.example.org:443')).toBeUndefined();
    await forgetCert('other.example.org:443'); expect((await loadBook()).certs).toEqual([]);
  });
});

describe('a user name and a password', () => {
  it('may be what people really have', async () => {
    const { secretOk, userOk } = await import('../src/lib/git/store');
    for (const p of ['p\u00e4ss w\u00f6rd 1!', ' x ', '\u043f\u0430\u0440\u043e\u043b\u044c']) expect(secretOk(p), p).toBe(true);
    for (const p of ['', '   ', 'a\nb', 'a\0', 'x'.repeat(1001)]) expect(secretOk(p), p).toBe(false);
    for (const u of ['admin', 'HOUSE\\amy', 'amy smith', 'amy\x40example.org']) expect(userOk(u), u).toBe(true);
    for (const u of ['', 'a:b', 'a\nb']) expect(userOk(u), u).toBe(false);
  });
});
