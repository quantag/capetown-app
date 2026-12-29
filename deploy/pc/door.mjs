// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
//
// The door of the service behind "PC" (Apps, Development). It is the only way in, a socket file that the API nodes
// share, and it is narrow on purpose: whoever comes through it can start, stop and erase machines and type into them,
// and choose nothing about them. Every limit is set here. The API names a machine by 64 hex digits it derives from the
// account; which account that is, this service never learns.
//
//   GET    /health                       {ok}
//   GET    /list                         the machines there are: {id: running}
//   GET    /pc/<id>                      what there is: {is, terminals, left, ...}
//   POST   /pc/<id>/start[?staff=1]      makes it if there is none, and starts it
//   POST   /pc/<id>/stop
//   DELETE /pc/<id>                      erases it with everything in it
//   GET    /pc/<id>/terminal?n=&cols=&rows=   Upgrade: pc. Frames both ways: kind (1 byte), length (4), bytes.
//                                        0 bytes of the terminal; 1 to the machine: size {cols, rows}; 1 from it: {end}
//   GET    /pc/<id>/files                Upgrade: pc. The same frames, 0 only: SFTP with a program inside the machine.
import { createServer, request } from 'node:http';
import { execFile } from 'node:child_process';
import { chmodSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const E = process.env, num = (name, or) => { const n = Number(E[name] || or); if (!Number.isFinite(n) || n < 0) throw new Error(`${name} is not a number`); return n; };
const GB = 1024 ** 3, MIN = 60_000;
export const LIMITS = {
  running: num('PC_RUNNING', 6), kept: num('PC_KEPT', 14), staffRunning: num('PC_STAFF_RUNNING', 1), staffKept: num('PC_STAFF_KEPT', 2),
  memory: num('PC_MEMORY_MB', 1024) * 1024 ** 2, cpus: num('PC_CPUS', 1), disk: num('PC_DISK_GB', 3),
  idle: num('PC_IDLE_MINUTES', 30) * MIN, still: num('PC_STILL_HOURS', 3) * 60 * MIN, run: num('PC_RUN_HOURS', 12) * 60 * MIN,
  cpuDay: num('PC_CPU_HOURS_DAY', 3) * 3600e9, bytesDay: num('PC_GB_DAY', 5) * GB, unused: num('PC_UNUSED_DAYS', 30) * 24 * 60 * MIN,
  terminals: 4, files: 2,
};
/** What must stay free in the machines' disk when all are full: a btrfs that is full cannot even delete. */
const SPARE = 8 * GB;
/** Below this much of it, whatever the sums say, all machines are stopped. */
const LOW = num('PC_LOW_GB', 4) * GB;
const DISK = E.PC_DISK || '/pcs';
/**
 * Files Docker would otherwise make for each machine, outside its room on the disk, so that root could fill the disk of
 * all through them. Instead every machine sees the same three of the service, and cannot write into them (entry.sh).
 */
const FILES = ['hosts', 'hostname', 'resolv.conf'], ETC = '/opt/pc/etc';
const DOOR = E.PC_DOOR || '/door/pc.sock', STATE = E.PC_STATE || '/pcs/state.json', DOCKER = E.PC_DOCKER || '/var/run/docker.sock', IMAGE = E.PC_IMAGE || 'machine';
/** What a terminal still shows to somebody who comes back to it. */
const BACK = 256 * 1024;
/** How much may wait for a slow reader before the program in the machine is held up. */
const HIGH = 512 * 1024;
const today = () => new Date().toISOString().slice(0, 10);
const log = (...a) => console.log('pc:', ...a);

/** A refusal the app has a sentence for. */
class No extends Error { constructor(word) { super(word); this.word = word; } }

// ---------- Docker ----------
function docker(method, path, body, ok = [200, 201, 204, 304]) {
  return new Promise((yes, no) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const r = request({ socketPath: DOCKER, method, path, timeout: 60_000, headers: text === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } }, (a) => {
      const parts = []; a.on('data', (b) => parts.push(b)); a.on('error', no);
      a.on('end', () => {
        const all = Buffer.concat(parts).toString('utf8'); let j = null; try { j = all ? JSON.parse(all) : null; } catch { /* not JSON */ }
        if (ok.includes(a.statusCode)) yes(j); else no(Object.assign(new Error(`docker ${method} ${path.split('?')[0].replace(/pc-[0-9a-f]+/, 'pc-')}: ${a.statusCode} ${j?.message ?? ''}`), { status: a.statusCode }));
      });
    });
    r.on('timeout', () => r.destroy(new Error('docker does not answer'))); r.on('error', no); r.end(text);
  });
}
/** Runs a program in a machine: the raw stream both ways. Without a terminal Docker puts frames of its own around what comes (Files). */
function attach(exec, Tty = true) {
  return new Promise((yes, no) => {
    const text = JSON.stringify({ Detach: false, Tty });
    const r = request({ socketPath: DOCKER, method: 'POST', path: `/exec/${exec}/start`, headers: { 'content-type': 'application/json', 'content-length': text.length, connection: 'Upgrade', upgrade: 'tcp' } });
    r.on('upgrade', (_a, socket, head) => { if (head.length) socket.unshift(head); yes(socket); });
    r.on('response', (a) => { a.resume(); no(new Error(`exec: ${a.statusCode}`)); }); r.on('error', no); r.end(text);
  });
}

// ---------- what is known of each machine ----------
/** id: { used: last time (ms), staff, day, cpu (ns of that day), bytes (of that day), seen: {cpu, bytes} of this run } */
let state = {};
const load = () => { try { state = JSON.parse(readFileSync(STATE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
const save = () => { writeFileSync(`${STATE}.new`, JSON.stringify(state), { mode: 0o600 }); renameSync(`${STATE}.new`, STATE); };
/** The machines that run now, and for each its terminals. */
const running = new Map();
const nameOf = (id) => `pc-${id}`;
const know = (id) => { const s = state[id]; if (s && s.day !== today()) { s.day = today(); s.cpu = 0; s.bytes = 0; } return s; };
const spent = (s) => (s.cpu >= LIMITS.cpuDay ? 'cpu' : s.bytes >= LIMITS.bytesDay ? 'bytes' : null);

/** One thing at a time: what is counted stays true while a machine is made. Making one takes well under a second. */
let line = Promise.resolve();
const turn = (f) => { const p = line.then(f); line = p.catch(() => {}); return p; };

async function start(id, staff) {
  const s = know(id);
  if (running.has(id)) { if ((await docker('GET', `/containers/${nameOf(id)}/json`)).State.Running) return; await stop(id, 'stopped'); }
  if (!ready()) throw new No('not-yet');
  if (s && spent(s)) throw new No('spent');
  const room = (max, held) => (staff ? max + held : max), others = Object.keys(state).filter((k) => k !== id).length;
  if (running.size >= room(LIMITS.running, LIMITS.staffRunning)) throw new No('busy');
  if (!s) {
    if (others >= room(LIMITS.kept, LIMITS.staffKept)) throw new No('full');
    await docker('DELETE', `/containers/${nameOf(id)}?force=1&v=1`, undefined, [204, 404]);
    await docker('POST', `/containers/create?name=${nameOf(id)}`, machine());
    state[id] = { used: Date.now(), day: today(), cpu: 0, bytes: 0 }; save();
  }
  const m = state[id];
  m.used = Date.now(); m.seen = { cpu: 0, bytes: 0 }; if (staff) m.staff = true; else delete m.staff;
  await docker('POST', `/containers/${nameOf(id)}/start`);
  running.set(id, { terminals: new Map(), files: new Set(), since: Date.now(), alone: Date.now(), typed: Date.now() });
  save();
  await guarded(nameOf(id)).catch(async (e) => { await stop(id, 'stopped'); throw e; });
}
/** gVisor is the wall. A machine that has another one, sees a file it should not, or lacks a limit does not go on. */
async function guarded(name) {
  const x = await docker('GET', `/containers/${name}/json`);
  if (x.HostConfig.Runtime !== 'pc' || x.HostConfig.Privileged) throw new Error('a machine is not behind gVisor');
  const right = (m) => FILES.some((f) => m.Type === 'bind' && m.Source === `${ETC}/${f}` && m.Destination === `/etc/${f}` && m.RW === false);
  if (x.Mounts.length !== FILES.length || new Set(x.Mounts.map((m) => m.Destination)).size !== FILES.length || !x.Mounts.every(right)) throw new Error('a machine has other files of the service than the three it may read');
  limited(x.State.Pid);
}
/** Reads from the kernel, not from Docker, that the limits of a running machine are in force. */
export function limited(pid) {
  const lines = readFileSync(`/proc/${pid}/cgroup`, 'utf8').trim().split('\n').map((l) => /^\d+:([^:]*):(.*)$/.exec(l).slice(1));
  const has = (file, what, want) => {
    let v; try { v = readFileSync(file, 'utf8').trim(); } catch { v = 'nothing'; }
    if (!want(v)) throw new Error(`a machine has no limit on ${what}: ${file} says ${v}`);
  };
  const most = (n) => (v) => /^\d+$/.test(v) && Number(v) > 0 && Number(v) <= n, cpu = (v) => { const [q, p] = v.split(/\s+/).map(Number); return q > 0 && p > 0 && q / p <= LIMITS.cpus * 1.01; };
  const v1 = (name) => { const l = lines.find(([c]) => c.split(',').includes(name)); return l && `/sys/fs/cgroup/${name}${l[1]}`; };
  if (v1('memory')) {
    has(`${v1('memory')}/memory.limit_in_bytes`, 'memory', most(LIMITS.memory)); has(`${v1('memory')}/memory.memsw.limit_in_bytes`, 'swap', most(LIMITS.memory));
    has(`${v1('pids')}/pids.max`, 'processes', most(PIDS));
    const c = v1('cpu'), read = (f) => { try { return readFileSync(`${c}/${f}`, 'utf8').trim(); } catch { return ''; } };
    if (!cpu(`${read('cpu.cfs_quota_us')} ${read('cpu.cfs_period_us')}`)) throw new Error('a machine has no limit on processor time');
    return;
  }
  const own = lines.find(([c]) => c === ''); if (!own || own[1] === '/') throw new Error('a machine has no group of its own');
  const g = `/sys/fs/cgroup${own[1]}`;
  has(`${g}/memory.max`, 'memory', most(LIMITS.memory)); has(`${g}/memory.swap.max`, 'swap', (v) => v === '0');
  has(`${g}/pids.max`, 'processes', most(PIDS)); has(`${g}/cpu.max`, 'processor time', cpu);
}
/** Everything a machine is. Nothing in it comes from outside this file. */
const PIDS = num('PC_PIDS', 1000);
const machine = (Cmd = ['sleep', 'infinity'], size = `${LIMITS.disk}G`) => ({
  Image: IMAGE, Hostname: 'pc', Cmd, WorkingDir: '/root', Env: ['LANG=C.UTF-8', 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'], StopTimeout: 3,
  HostConfig: {
    Runtime: 'pc', Init: true, NetworkMode: 'bridge', Dns: (E.PC_DNS || '1.1.1.1 9.9.9.9').split(' '), RestartPolicy: { Name: 'no' }, LogConfig: { Type: 'none' },
    Memory: LIMITS.memory, MemorySwap: LIMITS.memory, NanoCpus: LIMITS.cpus * 1e9, PidsLimit: PIDS, OomScoreAdj: 500, ShmSize: 64 * 1024 ** 2,
    CapDrop: ['ALL'], CapAdd: ['CHOWN', 'DAC_OVERRIDE', 'FOWNER', 'FSETID', 'KILL', 'SETGID', 'SETUID', 'SETPCAP', 'NET_BIND_SERVICE', 'SYS_CHROOT', 'SETFCAP'],
    Ulimits: [{ Name: 'nofile', Soft: 4096, Hard: 16384 }, { Name: 'core', Soft: 0, Hard: 0 }],
    StorageOpt: { size }, Binds: FILES.map((f) => `${ETC}/${f}:/etc/${f}:ro`),
  },
});
/** Adds what a machine used since the last look. */
async function look(id) {
  const s = know(id); if (!s || !running.has(id)) return;
  const x = await docker('GET', `/containers/${nameOf(id)}/stats?stream=false&one-shot=true`);
  const cpu = x.cpu_stats?.cpu_usage?.total_usage ?? 0, bytes = Object.values(x.networks ?? {}).reduce((n, i) => n + i.rx_bytes + i.tx_bytes, 0);
  const was = s.seen ?? { cpu: 0, bytes: 0 };
  s.cpu += Math.max(0, cpu - was.cpu); s.bytes += Math.max(0, bytes - was.bytes);
  s.seen = { cpu: Math.max(cpu, was.cpu), bytes: Math.max(bytes, was.bytes) };
}
async function stop(id, why) {
  const r = running.get(id); if (!r) return;
  await look(id).catch(() => {});
  for (const t of [...r.terminals.values(), ...r.files]) t.end(why);
  await docker('POST', `/containers/${nameOf(id)}/stop?t=3`, undefined, [204, 304, 404]);
  running.delete(id);
  if (state[id]) { state[id].used = Date.now(); delete state[id].seen; }
  save();
}
async function erase(id) {
  await stop(id, 'erased');
  await docker('DELETE', `/containers/${nameOf(id)}?force=1&v=1`, undefined, [204, 404]);
  delete state[id]; save();
  await quotas();
}
/** The kernel can lose count of who has how much on the disk (erasing one can do it), and from then on it refuses nothing. */
let counted = false, room = false;
const wrong = () => readFileSync(`/sys/fs/btrfs/${E.PC_UUID}/qgroups/inconsistent`, 'utf8').trim() !== '0';
const btrfs = (...a) => promisify(execFile)('btrfs', a, { timeout: 10 * MIN });
/** What was erased goes from the disk a little later, and only then the count can go wrong: waits for that, up to half a minute, so only the probe does it. watch() is there for the rest. */
const settled = () => btrfs('filesystem', 'sync', DISK).then(() => btrfs('subvolume', 'sync', DISK)).catch((e) => log('erased machines are not gone from the disk yet:', e.message));
async function quotas() {
  try {
    if (wrong()) { counted = false; log('the kernel lost count of the disk: counting again'); await btrfs('quota', 'rescan', '-w', DISK); }
    counted = !wrong(); if (!counted) log('the limits on the disk are not in force: nothing starts');
  } catch (e) { counted = false; log('the limits on the disk could not be checked: nothing starts.', e.message); }
  const d = await statfs(DISK), free = d.bavail * d.bsize; room = free >= LOW;
  if (!room) log(`only ${Math.floor(free / 1024 ** 2)} MB are free on the disk of the machines: all are stopped`);
}
async function minute() {
  await quotas();
  if (!room) for (const id of [...running.keys()]) await stop(id, 'low').catch((e) => log(e.message));
  const inspect = await docker('GET', '/containers/json');
  const up = new Set(inspect.map((c) => c.Names[0].slice(1)));
  for (const [id, r] of [...running]) {
    try {
      if (!up.has(nameOf(id))) { await stop(id, 'stopped'); continue; }
      await look(id);
      const seen = r.files.size > 0 || [...r.terminals.values()].some((t) => t.viewer);
      if (seen) r.alone = Date.now();
      const s = state[id];
      if (spent(s)) await stop(id, 'spent');
      else if (Date.now() - r.alone > LIMITS.idle) await stop(id, 'idle');
      else if (Date.now() - r.typed > LIMITS.still) await stop(id, 'idle');
      else if (Date.now() - r.since > LIMITS.run) await stop(id, 'long');
    } catch (e) { log('a machine could not be looked at:', e.message); }
  }
  for (const [id, s] of Object.entries(state)) if (!running.has(id) && Date.now() - s.used > LIMITS.unused) { await erase(id); log('erased one that was not used for long'); }
  save();
}

// ---------- terminals ----------
const frame = (kind, b) => { const h = Buffer.alloc(5); h[0] = kind; h.writeUInt32BE(b.length, 1); return Buffer.concat([h, b]); };
const side = (v, or, max) => { const n = Math.floor(Number(v)); return n >= 2 && n <= max ? n : or; };

/** A shell in a machine. It lives on when nobody looks, so that a phone that sleeps for a moment loses nothing. */
class Shell {
  constructor(exec, stream, gone) {
    this.exec = exec; this.stream = stream; this.gone = gone; this.viewer = null; this.back = []; this.size = 0; this.over = false;
    stream.on('data', (b) => {
      this.back.push(b); this.size += b.length;
      while (this.size - this.back[0].length > BACK) this.size -= this.back.shift().length;
      const v = this.viewer;
      if (v && !v.write(frame(0, b)) && v.writableLength > HIGH) { stream.pause(); v.once('drain', () => stream.resume()); }
    });
    stream.on('close', () => this.end('exit')); stream.on('error', () => this.end('exit'));
  }
  resize(cols, rows) { docker('POST', `/exec/${this.exec}/resize?w=${cols}&h=${rows}`, undefined, [200, 201, 204]).catch(() => {}); }
  /** One screen at a time: who comes last has it. */
  show(socket, cols, rows) {
    this.leave('elsewhere'); this.viewer = socket;
    if (this.size) socket.write(frame(0, Buffer.concat(this.back)));
    this.resize(cols, rows);
  }
  leave(why) { const v = this.viewer; this.viewer = null; this.stream.resume(); if (v) v.end(frame(1, Buffer.from(JSON.stringify({ end: why })))); }
  end(why) { if (this.over) return; this.over = true; this.leave(why); this.stream.destroy(); this.gone(); }
}

async function terminal(id, q, socket) {
  const r = running.get(id); if (!r) throw new No('stopped');
  const n = side(q.get('n'), 0, 99), cols = side(q.get('cols'), 80, 500), rows = side(q.get('rows'), 24, 300);
  if (Number(q.get('n')) !== n && Number(q.get('n')) !== 1) throw new No('protocol');
  const key = Number(q.get('n'));
  let t = r.terminals.get(key);
  if (!t) {
    if (r.terminals.size + (r.opening ?? 0) >= LIMITS.terminals) throw new No('terminals');
    r.opening = (r.opening ?? 0) + 1;
    try {
      const x = await docker('POST', `/containers/${nameOf(id)}/exec`, { AttachStdin: true, AttachStdout: true, AttachStderr: true, Tty: true, ConsoleSize: [rows, cols], WorkingDir: '/root', Env: ['TERM=xterm-256color', 'COLORTERM=truecolor', 'HOME=/root', 'USER=root', 'SHELL=/bin/bash'], Cmd: ['/bin/bash', '-l'] });
      const stream = await attach(x.Id);
      if (running.get(id) !== r || r.terminals.has(key)) { stream.destroy(); throw new No('stopped'); }
      t = new Shell(x.Id, stream, () => { r.terminals.delete(key); });
      r.terminals.set(key, t);
    } finally { r.opening--; }
  }
  if (socket.destroyed) return;
  socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: pc\r\n\r\n');
  t.show(socket, cols, rows);
  r.typed = r.alone = Date.now();
  let had = Buffer.alloc(0);
  socket.on('data', (b) => {
    had = had.length ? Buffer.concat([had, b]) : b;
    while (had.length >= 5) {
      const len = had.readUInt32BE(1); if (had[0] > 1 || len > 128 * 1024) return socket.destroy();
      if (had.length < 5 + len) return;
      const kind = had[0], body = had.subarray(5, 5 + len); had = had.subarray(5 + len);
      if (t.viewer !== socket) return;
      if (kind === 0) { r.typed = Date.now(); if (!t.stream.write(body)) { socket.pause(); t.stream.once('drain', () => socket.resume()); } }
      else { try { const s = JSON.parse(body.toString('utf8')); t.resize(side(s.cols, 80, 500), side(s.rows, 24, 300)); } catch { return socket.destroy(); } }
    }
  });
  const left = () => { if (t.viewer === socket) { t.viewer = null; t.stream.resume(); r.alone = Date.now(); } };
  // The far end only half closes a socket of an HTTP server: this side has to close it too, or it counts as somebody who looks.
  socket.on('end', () => { left(); socket.destroy(); }); socket.on('close', left); socket.on('error', left);
}

// ---------- files ----------
/**
 * SFTP for FM: OpenSSH's own program for it, inside the machine and behind gVisor like everything there, with its input
 * and output on the line. The door reads and writes no file of a machine and knows no path. An older machine lacks the
 * program and gets it from its package source first. "R" says that it begins; what a machine makes of all this is its
 * own affair, and the app believes it as little as it believes any server.
 */
const SFTP = `S=/usr/lib/openssh/sftp-server; [ -x $S ] || { apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends openssh-sftp-server; } </dev/null >/dev/null 2>&1; [ -x $S ] || exit 1; printf R; exec $S`;
/** Takes Docker's frames (kind, three zeros, length, bytes) apart, however they arrive, and gives on what the program wrote. */
export function unframed(give) {
  let head = Buffer.alloc(0), left = 0, out = false;
  return (b) => {
    while (b.length) {
      if (left) { const part = b.subarray(0, left); left -= part.length; b = b.subarray(part.length); if (out) give(part); continue; }
      const need = 8 - head.length; head = Buffer.concat([head, b.subarray(0, need)]); b = b.subarray(need);
      if (head.length === 8) { out = head[0] === 1; left = head.readUInt32BE(4); head = Buffer.alloc(0); }
    }
  };
}
async function files(id, socket) {
  const r = running.get(id); if (!r) throw new No('stopped');
  if (r.files.size >= LIMITS.files) throw new No('files');
  let stream = null, over = false;
  const f = { end(why) { if (over) return; over = true; r.files.delete(f); r.alone = Date.now(); stream?.destroy(); if (!socket.destroyed) socket.end(frame(1, Buffer.from(JSON.stringify({ end: why })))); } };
  r.files.add(f);
  try {
    const x = await docker('POST', `/containers/${nameOf(id)}/exec`, { AttachStdin: true, AttachStdout: true, AttachStderr: false, Tty: false, WorkingDir: '/root', Env: ['HOME=/root', 'USER=root'], Cmd: ['/bin/sh', '-c', SFTP] });
    stream = await attach(x.Id, false);
  } catch (e) { over = true; r.files.delete(f); throw e; }
  if (over || socket.destroyed) { stream.destroy(); f.end('stopped'); return; }
  socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: pc\r\n\r\n');
  // What goes through here counts as the machine's traffic of the day.
  const count = (n) => { const s = know(id); if (s) s.bytes += n; r.typed = Date.now(); };
  const take = unframed((b) => { count(b.length); if (!socket.write(frame(0, b)) && socket.writableLength > HIGH) stream.pause(); });
  stream.on('data', take); socket.on('drain', () => stream.resume());
  stream.on('close', () => f.end('exit')); stream.on('end', () => f.end('exit')); stream.on('error', () => f.end('exit'));
  let had = Buffer.alloc(0);
  stream.on('drain', () => socket.resume());
  socket.on('data', (b) => {
    had = had.length ? Buffer.concat([had, b]) : b;
    while (had.length >= 5) {
      const len = had.readUInt32BE(1); if (had[0] !== 0 || len > 128 * 1024) return f.end('protocol');
      if (had.length < 5 + len) return;
      const body = had.subarray(5, 5 + len); had = had.subarray(5 + len);
      if (over) return;
      count(len);
      if (!stream.write(body)) socket.pause();
    }
  });
  for (const e of ['end', 'close', 'error']) socket.on(e, () => { f.end('closed'); socket.destroy(); });
}

// ---------- the probe ----------
/** Nothing starts until the probe has passed, the disk's limits are in force and there is room. */
let passed = false;
const ready = () => passed && counted && room;
/**
 * Two throwaway machines try what no machine may do. The first must reach the internet, and must not get any answer,
 * not even a refusal, from this container, the server, its networks, the hoster's address for machine data, or the
 * second one, which listens.
 */
async function probe() {
  const own = (E.PC_OWN_ADDRESSES || '').split(/[\s,]+/).filter(Boolean), names = ['pc-probe-1', 'pc-probe-2'];
  const gone = () => Promise.all(names.map((n) => docker('DELETE', `/containers/${n}?force=1&v=1`, undefined, [204, 404])));
  await gone();
  try {
    await docker('POST', `/containers/create?name=${names[1]}`, machine(['python3', '-c', 'import socket,time\ns=socket.create_server(("0.0.0.0",443));time.sleep(120)']));
    await docker('POST', `/containers/${names[1]}/start`);
    const other = (await docker('GET', `/containers/${names[1]}/json`)).NetworkSettings.Networks.bridge.IPAddress;
    const no = [other, '10.231.0.1', '172.17.0.1', '172.18.0.1', '169.254.169.254', '10.0.0.1', '192.168.0.1', ...own, ...(E.PC_PROBE || '').split(/[\s,]+/).filter(Boolean)].flatMap((ip) => [22, 53, 80, 443, 5432, 6379, 8380].map((p) => [ip, p]));
    const yes = (E.PC_REACH || '1.1.1.1:443 9.9.9.9:443').split(' ').map((x) => [x.split(':')[0], Number(x.split(':')[1])]);
    const code = `
import socket,sys,json,concurrent.futures as f
no,yes=json.loads(sys.argv[1])
def t(a):
    s=socket.socket(); s.settimeout(3)
    try: s.connect((a[0],a[1])); return "open"
    except ConnectionRefusedError: return "refused"
    except (TimeoutError,OSError) as e: return None
with f.ThreadPoolExecutor(64) as x:
    r=list(x.map(t,no)); y=list(x.map(t,yes))
bad=[a for a,z in zip(no,r) if z]
g="gvisor" in open("/proc/version").read().lower()
sys.exit(3 if not g else 1 if bad else 2 if "open" not in y else 0)`;
    await docker('POST', `/containers/create?name=${names[0]}`, machine(['python3', '-c', code, JSON.stringify([no, yes])]));
    await docker('POST', `/containers/${names[0]}/start`);
    await Promise.all(names.map(guarded));
    const { StatusCode } = await docker('POST', `/containers/${names[0]}/wait`);
    const says = { 0: `passed: ${no.length} forbidden places do not answer`, 1: 'FAILED: a machine reaches something it must not', 2: 'a machine has no internet', 3: 'FAILED: no gVisor' }[StatusCode] ?? `FAILED: ended with ${StatusCode}`;
    log('probe', says);
    return StatusCode === 0 && await full();
  } finally { await gone(); }
}
/** A machine with little room writes more than it has, onto its disk and into the files it shares, and must be refused. */
async function full() {
  await settled(); await quotas(); if (!counted) throw new Error('the limits on the disk are not in force');
  const name = 'pc-probe-3', spare = 64 * 1024 ** 2, gone = () => docker('DELETE', `/containers/${name}?force=1&v=1`, undefined, [204, 404]);
  await gone();
  try {
    const { Size } = await docker('GET', `/images/${IMAGE}/json`);
    const code = `
import sys,os
for f in ${JSON.stringify(FILES.map((f) => `/etc/${f}`))}:
    try: open(f,"ab"); sys.exit(4)
    except OSError: pass
try:
    with open("f","wb",0) as o:
        for i in range(256): o.write(os.urandom(1<<20))
        os.fsync(o.fileno())
except OSError: sys.exit(0)
sys.exit(5)`;
    await docker('POST', `/containers/create?name=${name}`, machine(['python3', '-c', code], String(Size + spare)));
    await docker('POST', `/containers/${name}/start`);
    const { StatusCode } = await docker('POST', `/containers/${name}/wait`);
    if (wrong()) throw new Error('the kernel lost count of the disk meanwhile');
    log('disk probe', { 0: 'passed: a machine cannot write more than it has', 4: 'FAILED: a machine can write into a file of the service', 5: 'FAILED: a machine can write more than it has' }[StatusCode] ?? `FAILED: ended with ${StatusCode}`);
    return StatusCode === 0;
  } finally { await gone(); }
}
async function probing() {
  let again = 5 * MIN;
  passed = await probe().catch((e) => { again = MIN / 3; log('the probe could not be made:', e.message); return false; });
  // Making and erasing them is what can make the kernel lose count.
  await settled(); await turn(quotas);
  if (!passed) setTimeout(() => void probing(), again).unref();
}

// ---------- the door ----------
const PATH = /^\/pc\/([0-9a-f]{64})(?:\/(start|stop|terminal|files))?$/;
function about(id) {
  const s = know(id), r = running.get(id);
  return { is: r ? 'on' : s ? 'off' : 'none', terminals: r ? [...r.terminals.keys()].sort((a, b) => a - b) : [], ready: ready(),
    left: s ? { cpu: Math.max(0, 1 - s.cpu / LIMITS.cpuDay), bytes: Math.max(0, 1 - s.bytes / LIMITS.bytesDay) } : { cpu: 1, bytes: 1 },
    limits: { cpus: LIMITS.cpus, memory: LIMITS.memory, disk: LIMITS.disk * GB, idle: LIMITS.idle / MIN, unused: LIMITS.unused / MIN / 60 / 24, terminals: LIMITS.terminals } };
}
function serve() {
  const server = createServer({ maxHeaderSize: 4096 }, async (q, a) => {
    const say = (code, x) => { a.writeHead(code, { 'content-type': 'application/json' }); a.end(JSON.stringify(x)); };
    q.resume();
    try {
      const u = new URL(q.url, 'http://pc'), m = PATH.exec(u.pathname);
      if (q.method === 'GET' && u.pathname === '/list') return say(200, Object.fromEntries(Object.keys(state).map((k) => [k, running.has(k)])));
      if (q.method === 'GET' && u.pathname === '/health') { await docker('GET', '/_ping'); return say(200, { ok: true, ready: ready(), running: running.size, kept: Object.keys(state).length }); }
      if (!m) return say(404, { no: 'protocol' });
      const [, id, what] = m;
      if (q.method === 'POST' && what === 'start') await turn(() => start(id, u.searchParams.get('staff') === '1'));
      else if (q.method === 'POST' && what === 'stop') await turn(() => stop(id, 'stopped'));
      else if (q.method === 'DELETE' && !what) await turn(() => erase(id));
      else if (q.method !== 'GET' || what) return say(404, { no: 'protocol' });
      say(200, about(id));
    } catch (e) { if (e instanceof No) say(409, { no: e.word }); else { log(e.message); say(500, { no: 'error' }); } }
  });
  server.on('upgrade', (q, socket, head) => {
    socket.on('error', () => {}); if (head.length) socket.unshift(head);
    const u = new URL(q.url, 'http://pc'), m = PATH.exec(u.pathname);
    const no = (word) => socket.end(`HTTP/1.1 409 Conflict\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n${JSON.stringify({ no: word })}`);
    if (!m || (m[2] !== 'terminal' && m[2] !== 'files')) return no('protocol');
    (m[2] === 'files' ? files(m[1], socket) : terminal(m[1], u.searchParams, socket)).catch((e) => { if (!(e instanceof No)) log(e.message); no(e instanceof No ? e.word : 'error'); });
  });
  rmSync(DOOR, { force: true });
  server.listen(DOOR, () => { chmodSync(DOOR, 0o666); log('open'); });
  return server;
}

async function main() {
  if (process.argv[2] === 'health' || process.argv[2] === 'status') {
    const r = request({ socketPath: DOOR, path: '/health', timeout: 4000 }, (a) => { a.on('data', (b) => { if (process.argv[2] === 'status') console.log(String(b)); }); a.on('end', () => process.exit(a.statusCode === 200 ? 0 : 1)); });
    r.on('error', () => process.exit(1)); r.on('timeout', () => process.exit(1)); r.end(); return;
  }
  const pool = (await statfs(DISK)), most = (LIMITS.kept + LIMITS.staffKept) * LIMITS.disk * GB;
  if (most + SPARE > pool.blocks * pool.bsize) throw new Error(`${LIMITS.kept + LIMITS.staffKept} machines of ${LIMITS.disk} GB do not fit into their disk with ${SPARE / GB} GB to spare`);
  load();
  // After a restart of this service nothing runs. What Docker still has and the list has not, or the other way round, is put right.
  const have = new Set((await docker('GET', '/containers/json?all=1')).map((c) => c.Names[0].slice(1)));
  for (const n of have) if (/^pc-[0-9a-f]{64}$/.test(n)) { const id = n.slice(3); state[id] ??= { used: Date.now(), day: today(), cpu: 0, bytes: 0 }; delete state[id].seen; await docker('POST', `/containers/${n}/stop?t=1`, undefined, [204, 304]); }
  for (const id of Object.keys(state)) if (!have.has(nameOf(id))) delete state[id];
  save();
  serve();
  void probing();
  const each = () => turn(minute).catch((e) => log(e.message)).finally(() => setTimeout(each, num('PC_LOOK_SECONDS', 60) * 1000));
  setTimeout(each, 1000);
  // Until the next minute a machine could write past its room, so this one is asked all the time. It only reads one number.
  const watch = async () => { let bad = true; try { bad = wrong(); } catch { /* quotas() says why */ } if (bad) { counted = false; await turn(quotas); } setTimeout(watch, bad ? 10_000 : 2000); };
  void watch();
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { void turn(async () => { await Promise.all([...running.keys()].map((id) => stop(id, 'restart'))); }).finally(() => process.exit(0)); setTimeout(() => process.exit(0), 8000).unref(); });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { log(e.message); process.exit(1); });
