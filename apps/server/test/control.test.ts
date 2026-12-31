// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The app Server: what may be asked for, when it is refused, and deploy/control.py against a hostile folder (with a
// made-up nodes.sh and docker, so nothing is restarted here).
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.env.DATABASE_URL ??= 'postgres://nobody@127.0.0.1:1/none';
const dir = mkdtempSync(join(tmpdir(), 'control-'));
process.env.CONTROL_DIR = join(dir, 'home');
const home = process.env.CONTROL_DIR, ask = join(home, 'ask'), state = join(home, 'state', 'state.json');
const { door, refusal } = await import('../src/control.js');
type Door = NonNullable<Awaited<ReturnType<typeof door>>>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms = 15_000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) return false; await wait(100); } return true; };

const node = (name: string, more = {}) => ({ name, id: name, away: false, ready: true, out: false, run: 'running' as const, since: 1, restarts: 0, mem: 1, health: '' as const, ...more });
const picture = (nodes: ReturnType<typeof node>[]): Door => ({ at: Date.now(), docker: true, most: 9, nodes, services: [], disk: { free: 1, total: 2 }, doing: null, done: [] });

describe('what is refused before the passkey is asked for', () => {
  it('keeps one node of this server that answers', () => {
    const two = picture([node('api-1'), node('api-2'), node('far', { away: true })]);
    expect(refusal(two, { do: 'out', to: 'api-1' })).toBeNull();
    expect(refusal(two, { do: 'count', to: '1' })).toBeNull();
    const oneOut = picture([node('api-1', { out: true }), node('api-2'), node('far', { away: true })]);
    expect(refusal(oneOut, { do: 'out', to: 'api-2' })).toMatch(/last node/);
    expect(refusal(oneOut, { do: 'restart', to: 'api-2' })).toMatch(/last node/);
    expect(refusal(oneOut, { do: 'restart', to: 'api-1' })).toBeNull();
    expect(refusal(oneOut, { do: 'count', to: '1' })).toMatch(/Put one back/);
    expect(refusal(oneOut, { do: 'in', to: 'api-1' })).toBeNull();
    expect(refusal(picture([node('api-1'), node('api-2', { ready: false })]), { do: 'out', to: 'api-1' })).toMatch(/last node/);
  });
  it('lets the only node be restarted, and nothing beside another action', () => {
    const one = picture([node('api-1')]);
    expect(refusal(one, { do: 'restart', to: 'api-1' })).toBeNull();
    expect(refusal(one, { do: 'out', to: 'api-1' })).not.toBeNull();
    expect(refusal(one, { do: 'restart', to: 'api-2' })).toMatch(/no such node/);
    expect(refusal({ ...one, doing: { id: 'x', do: 'restart', to: 'calls', at: 1 } }, { do: 'restart', to: 'calls' })).toMatch(/already/);
  });
});

describe('deploy/control.py', () => {
  let service: ChildProcess, output = '';
  const deploy = join(dir, 'deploy'), said = join(dir, 'said'), script = new URL('../../../deploy/control.py', import.meta.url).pathname;
  const me = `${process.getuid!()} ${process.getuid!()}`;
  const start = () => {
    service = spawn('python3', ['-I', script], { env: { ...process.env, CONTROL_HOME: home, CONTROL_DEPLOY: deploy, CONTROL_OWNERS: me, NODES_STATE: join(dir, 'nodes'), CONTROL_MIRROR: join(dir, 'mirror'), CONTROL_WAIT_MS: '2500' } });
    service.stdout!.on('data', (b) => { output += b; }); service.stderr!.on('data', (b) => { output += b; });
  };
  const calls = () => (existsSync(said) ? readFileSync(said, 'utf8').trim().split('\n').filter(Boolean) : []);
  let n = 0;
  const id = () => (++n).toString(16).padStart(32, '0');
  const put = (what: unknown, name = `${id()}.json`) => { writeFileSync(join(ask, `${name}.new`), typeof what === 'string' ? what : JSON.stringify(what)); renameSync(join(ask, `${name}.new`), join(ask, name)); return name.slice(0, 32); };
  const how = (x: string) => JSON.parse(readFileSync(state, 'utf8')).done.find((d: { id: string }) => d.id === x)?.how;
  const ended = async (x: string) => { await until(() => how(x)); return how(x); };
  const gone = (name: string) => until(() => !existsSync(join(ask, name)));

  beforeAll(async () => {
    for (const d of [home, ask, join(home, 'state'), deploy, join(dir, 'nodes')]) mkdirSync(d, { recursive: true });
    chmodSync(home, 0o700); chmodSync(join(home, 'state'), 0o755);
    writeFileSync(join(dir, 'nodes', 'local'), '2\n');
    writeFileSync(join(deploy, '.env'), 'NODE_ID=api-1\nAPI_PORT=1\nPOSTGRES_PASSWORD=very-secret\n');
    writeFileSync(join(deploy, 'nodes.sh'), `echo "$*" >> ${said}\ncase "$2" in api-3) exit 3;; api-4) exit 4;; esac\n`);
    // Two data nodes as mirror.py keeps them: the first takes copies of the database, "data2" does not.
    mkdirSync(join(dir, 'mirror', 'nodes', 'data2'), { recursive: true }); mkdirSync(join(deploy, 'mirror'));
    writeFileSync(join(dir, 'mirror', 'conf.json'), JSON.stringify({ host: 'node-a.invalid', port: 22, db: { pub: 'age1x' } }));
    writeFileSync(join(dir, 'mirror', 'nodes', 'data2', 'conf.json'), JSON.stringify({ host: 'node-b.invalid', port: 22, name: 'data2' }));
    writeFileSync(join(deploy, 'mirror', 'mirror.py'), `import sys\nopen(${JSON.stringify(said)}, 'a').write('mirror ' + ' '.join(sys.argv[1:]) + '\\n')\n`);
    start();
    expect(await until(() => existsSync(state))).toBe(true);
  }, 30_000);
  afterAll(() => { service?.kill('SIGKILL'); });

  it('believes only a 200 of the node itself, and goes nowhere it is sent to', async () => {
    const look = async (port: number) => {
      const d = mkdtempSync(join(tmpdir(), 'control-look-')); writeFileSync(join(d, '.env'), `API_PORT=${port}\n`);
      const { stdout } = await promisify(execFile)('python3', ['-I', script, 'look'], { env: { ...process.env, CONTROL_HOME: d, CONTROL_DEPLOY: d, CONTROL_OWNERS: me, NODES_STATE: d } });
      return JSON.parse(stdout).nodes[0].ready;
    };
    let other = 0;
    const listen = (f: (q: IncomingMessage, a: ServerResponse) => void) => new Promise<Server>((yes) => { const s = createServer(f).listen(0, '127.0.0.1', () => yes(s)); });
    const port = (s: Server) => (s.address() as AddressInfo).port;
    const inside = await listen((_q, a) => { other++; a.end('ok'); });
    const good = await listen((q, a) => { a.statusCode = q.url === '/ready' ? 200 : 404; a.end(); });
    const sends = await listen((_q, a) => { a.writeHead(302, { location: `http://127.0.0.1:${port(inside)}/ready` }).end(); });
    const drops = await listen((q) => { const t = setInterval(() => q.socket.write('H'), 500); q.socket.on('close', () => clearInterval(t)); q.socket.on('error', () => {}); });
    const t = Date.now();
    expect(await Promise.all([good, sends, drops].map((s) => look(port(s))))).toEqual([true, false, false]);
    expect(Date.now() - t).toBeLessThan(8000);
    expect(other).toBe(0);
    for (const s of [inside, good, sends, drops]) { s.closeAllConnections(); s.close(); }
  }, 20_000);
  it('writes a picture the API understands, with no setting in it', async () => {
    const d = await door();
    expect(d?.nodes.map((x) => x.name)).toEqual(['api-1', 'api-2', 'api-3']);
    expect(readFileSync(state, 'utf8')).not.toContain('secret');
    // The drives of the machine: the one of the system at least, with its size; nothing but the named fields.
    expect(d?.drives[0]).toMatchObject({ at: '/', holds: ['system'] });
    expect(d!.drives.every((x) => x.total > 0 && x.free <= x.total && x.used <= x.total && x.pc >= 0 && x.pcUsed >= 0 && Object.keys(x).length === 7)).toBe(true);
    expect(await door(Date.now() + 60_000)).toBeNull();
  });
  it('does what is in the list, and says how it ended', async () => {
    expect(await ended(put({ do: 'out', to: 'api-2', at: Date.now() }))).toBe('ok');
    expect(await ended(put({ do: 'in', to: 'api-2', at: Date.now() }))).toBe('ok');
    expect(await ended(put({ do: 'restart', to: 'api-3', at: Date.now() }))).toBe('last');
    expect(await ended(put({ do: 'restart', to: 'api-4', at: Date.now() }))).toBe('gone');
    expect(await ended(put({ do: 'count', to: '4', at: Date.now() }))).toBe('ok');
    expect(calls()).toEqual(['hold api-2', 'unhold api-2', 'restart api-3', 'restart api-4', 'local 3']);
  }, 40_000);
  it('data nodes: what is safe at once, what is less safe a day later, and it can be called back', async () => {
    const waiting = () => JSON.parse(readFileSync(state, 'utf8')).waiting as { do: string; to: string; due: number }[];
    const before = calls().length;
    expect(await ended(put({ do: 'data-on', to: 'data2', at: Date.now() }))).toBe('ok');
    expect(await ended(put({ do: 'data-off', to: 'data2', at: Date.now() }))).toBe('waits');
    expect(await ended(put({ do: 'data-limit', to: 'data1 40', at: Date.now() }))).toBe('waits');
    expect(waiting().map((w) => `${w.do} ${w.to}`).sort()).toEqual(['data-limit data1 40', 'data-off data2']);
    expect(calls().slice(before)).toEqual(['mirror set --node data2 role mirror']);
    // Called back: it is never done. The other one is, when its time has come.
    expect(await ended(put({ do: 'data-undo', to: 'data2', at: Date.now() }))).toBe('ok');
    expect(await until(() => calls().includes('mirror set --node data1 limit 40'))).toBe(true);
    expect(await until(() => waiting().length === 0)).toBe(true);
    await wait(1500);
    expect(calls().some((c) => c.includes('role off'))).toBe(false);
    // The last data node that takes copies of the database is not told to stop; names that are no data node are nothing.
    const last = put({ do: 'copies-off', to: 'data1', at: Date.now() });
    expect(await ended(last)).toBe('last');
    // Nor the last one that takes files: with data1 off already, data2 stays.
    writeFileSync(join(dir, 'mirror', 'conf.json'), JSON.stringify({ host: 'node-a.invalid', port: 22, db: { pub: 'age1x' }, role: 'off' }));
    expect(await ended(put({ do: 'data-off', to: 'data2', at: Date.now() }))).toBe('last');
    writeFileSync(join(dir, 'mirror', 'conf.json'), JSON.stringify({ host: 'node-a.invalid', port: 22, db: { pub: 'age1x' } }));
    for (const bad of [{ do: 'data-off', to: 'data3' }, { do: 'data-off', to: '../data2' }, { do: 'data-limit', to: 'data2 0' }, { do: 'data-limit', to: 'data2 40 --x' }, { do: 'data-on', to: 'data2 1' }, { do: 'data-off', to: 'node-b.invalid' }]) {
      expect(await gone(put({ ...bad, at: Date.now() }))).toBe(true);
    }
    await wait(1200);
    expect(calls().filter((c) => c.startsWith('mirror')).length).toBe(2);
    expect(readFileSync(state, 'utf8')).not.toContain('.invalid');
  }, 40_000);
  it('throws away everything else', async () => {
    const before = calls().length, at = Date.now();
    const bad: unknown[] = [
      { do: 'stop', to: 'api-1', at }, { do: 'restart', to: 'db', at }, { do: 'restart', to: 'api-1; reboot', at }, { do: 'restart', to: 'api-1\n', at }, { do: 'out', to: '../x', at }, { do: 'out', to: 'calls', at },
      { do: 'restart', to: 'api-1', at, more: 1 }, { do: 'restart', to: 'api-1' }, { do: 'restart', to: 'api-1', at: String(at) }, { do: 'count', to: 3, at }, { do: 'count', to: '0', at }, { do: 'count', to: '10', at },
      { do: 'restart', to: 'api-1', at: at - 61_000 }, { do: 'restart', to: 'api-1', at: at + 60_000 }, { do: ['restart'], to: 'api-1', at }, [], null, 'not json', '['.repeat(299), 'x'.repeat(10 * 1024 * 1024),
    ];
    for (const b of bad) put(b);
    const secret = join(dir, 'secret.json'); writeFileSync(secret, JSON.stringify({ do: 'restart', to: 'api-1', at }));
    symlinkSync(secret, join(ask, `${id()}.json`));
    execFileSync('mkfifo', [join(ask, `${id()}.json`)]);
    mkdirSync(join(ask, `${id()}.json`));
    expect(await until(() => readdirSync(ask).length <= 1)).toBe(true);
    await wait(1500);
    expect(calls().length).toBe(before);
    expect(existsSync(secret)).toBe(true);
  }, 40_000);
  it('works itself through a folder that somebody filled up', async () => {
    for (let i = 0; i < 1500; i++) writeFileSync(join(ask, `junk${i}`), '');
    const x = put({ do: 'in', to: 'api-2', at: Date.now() });
    expect(await gone(`${x}.json`)).toBe(true);
    expect(await until(() => readdirSync(ask).length < 100, 30_000)).toBe(true);
  }, 60_000);
  it('refuses while the server is being updated, and does not do it later', async () => {
    const holder = spawn('flock', [join(home, 'lock'), 'sleep', '30']);
    await wait(400);
    const before = calls().length;
    expect(await ended(put({ do: 'restart', to: 'api-1', at: Date.now() }))).toBe('busy');
    try { execFileSync('pkill', ['-P', String(holder.pid)]); } catch { /* gone already */ }
    await wait(1500);
    expect(calls().length).toBe(before);
  }, 30_000);
  it('has a small number per hour for each, also after it was started again', async () => {
    expect(await ended(put({ do: 'restart', to: 'monitor', at: Date.now() }))).toBe('gone');
    expect(await ended(put({ do: 'restart', to: 'monitor', at: Date.now() }))).toBe('gone');
    expect(await ended(put({ do: 'restart', to: 'monitor', at: Date.now() }))).toBe('limit');
    service.kill('SIGTERM');
    await new Promise((r) => service.once('exit', r));
    start();
    await wait(1500);
    expect(await ended(put({ do: 'restart', to: 'monitor', at: Date.now() }))).toBe('limit');
  }, 40_000);
  it('does nothing in a folder that others can reach', async () => {
    service.kill('SIGTERM');
    await new Promise((r) => service.once('exit', r));
    chmodSync(home, 0o755); output = '';
    start();
    const code = await new Promise((r) => service.once('exit', r));
    chmodSync(home, 0o700);
    expect(code).toBe(1);
    expect(output).toMatch(/not as server-setup.sh made it/);
  });
});
