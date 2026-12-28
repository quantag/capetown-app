// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A look inside a Linux server: how long it has been up, its load, memory and disks, services that failed, and
 * whether it waits for a restart. The Monitor signs in through the SSH client (lib/ssh) and runs the one command below,
 * which only reads; nothing of the person's choosing is in it. What comes back is read here, and every number is
 * checked: it is the answer of a server, not something to trust.
 */
export const COMMAND = [
  'export LC_ALL=C',
  'echo @up; cat /proc/uptime',
  'echo @load; cat /proc/loadavg',
  'echo @cpu; grep -c ^processor /proc/cpuinfo',
  "echo @mem; grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo",
  'echo @disk; df -P -k -x tmpfs -x devtmpfs -x squashfs -x overlay -x efivarfs 2>/dev/null',
  'echo @os; uname -sr; (. /etc/os-release 2>/dev/null; echo "$PRETTY_NAME")',
  'echo @failed; systemctl --failed --no-legend --plain 2>/dev/null | head -n 20',
  'echo @restart; [ -f /var/run/reboot-required ] && echo yes',
  'echo @end',
].join('; ');

export interface Disk { at: string; /** Bytes. */ size: number; used: number }
export interface Inside {
  /** Seconds since it started. */ up?: number;
  /** Load of the last 1, 5 and 15 minutes, and how many processors share it. */ load?: [number, number, number]; cpus?: number;
  /** Bytes. `free` is what programs can still get (MemAvailable). */ mem?: { all: number; free: number }; swap?: { all: number; free: number };
  disks: Disk[];
  kernel?: string; os?: string;
  /** Services that systemd counts as failed. */ failed: string[];
  /** It waits for a restart after updates. */ restart: boolean;
}

const num = (s: string | undefined, max = 1e15): number | undefined => { const n = Number(s); return s !== undefined && /^\d+(\.\d+)?$/.test(s) && n <= max ? n : undefined; };
const words = (s: string, max: number): string => s.replace(/[^\x20-\x7e]/g, '').trim().slice(0, max);

/** Reads the answer. Null: it is not the answer of the command (another shell, a server that is no Linux). */
export function parse(out: string): Inside | null {
  if (out.length > 100_000 || !out.includes('@up') || !out.includes('@end')) return null;
  const part: Record<string, string[]> = {};
  let at = '';
  for (const l of out.split(/\r?\n/)) { const m = /^@([a-z]+)$/.exec(l.trim()); if (m) { at = m[1]; part[at] = []; } else if (at && l.trim()) part[at].push(l.trim()); }
  const got: Inside = { disks: [], failed: [], restart: part.restart?.[0] === 'yes' };
  const up = num(part.up?.[0]?.split(' ')[0]);
  if (up !== undefined) got.up = Math.floor(up);
  const l = (part.load?.[0] ?? '').split(' ').slice(0, 3).map((x) => num(x, 1e6));
  if (l.length === 3 && l.every((x) => x !== undefined)) got.load = l as [number, number, number];
  const cpus = num(part.cpu?.[0], 4096);
  if (cpus && Number.isInteger(cpus)) got.cpus = cpus;
  const kb: Record<string, number> = {};
  for (const x of part.mem ?? []) { const m = /^(\w+):\s+(\d+) kB$/.exec(x); if (m) kb[m[1]] = Number(m[2]) * 1024; }
  if (kb.MemTotal > 0 && kb.MemAvailable !== undefined && kb.MemAvailable <= kb.MemTotal) got.mem = { all: kb.MemTotal, free: kb.MemAvailable };
  if (kb.SwapTotal > 0 && kb.SwapFree !== undefined && kb.SwapFree <= kb.SwapTotal) got.swap = { all: kb.SwapTotal, free: kb.SwapFree };
  const seen = new Set<string>();
  for (const x of (part.disk ?? []).slice(1, 60)) {
    // Filesystem, 1024-blocks, Used, Available, Capacity, Mounted on (which may have spaces).
    const m = /^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+\d+%\s+(\/.*)$/.exec(x);
    if (!m) continue;
    const used = Number(m[3]) * 1024, size = used + Number(m[4]) * 1024, where = words(m[5], 80);
    // One device mounted at several places is one disk: the first place stands for it.
    if (!size || !where || seen.has(m[1]) || got.disks.length >= 12) continue;
    seen.add(m[1]);
    got.disks.push({ at: where, size, used });
  }
  if (part.os?.[0]) got.kernel = words(part.os[0], 80);
  if (part.os?.[1]) got.os = words(part.os[1], 80);
  for (const x of part.failed ?? []) { const name = words(x.replace(/^[^\w@.-]+/, '').split(/\s+/)[0] ?? '', 80); if (/^[\w@.:\\-]+$/.test(name) && got.failed.length < 20) got.failed.push(name); }
  return got.up === undefined && !got.load && !got.mem ? null : got;
}

export type Level = 'ok' | 'warn' | 'bad';
export const DISK_WARN = 0.85, DISK_BAD = 0.95, MEM_WARN = 0.1, MEM_BAD = 0.04;
export const diskLevel = (d: Disk): Level => { const u = d.used / d.size; return u >= DISK_BAD ? 'bad' : u >= DISK_WARN ? 'warn' : 'ok'; };
export const memLevel = (m: { all: number; free: number }): Level => { const f = m.free / m.all; return f <= MEM_BAD ? 'bad' : f <= MEM_WARN ? 'warn' : 'ok'; };
/** Load against the processors: more work waiting than they can do, for five minutes, is worth a look. */
export const loadLevel = (i: Inside): Level => { if (!i.load) return 'ok'; const per = i.load[1] / (i.cpus ?? 1); return per >= 4 ? 'bad' : per >= 1.5 ? 'warn' : 'ok'; };
/** What is to be looked at, worst first; empty when all is well. */
export function findings(i: Inside): { level: Level; text: string }[] {
  const out: { level: Level; text: string }[] = [];
  for (const d of i.disks) { const l = diskLevel(d); if (l !== 'ok') out.push({ level: l, text: `The disk at ${d.at} is ${Math.floor((d.used / d.size) * 100)}% full.` }); }
  if (i.mem && memLevel(i.mem) !== 'ok') out.push({ level: memLevel(i.mem), text: `Only ${Math.round((i.mem.free / i.mem.all) * 100)}% of the memory is free.` });
  if (loadLevel(i) !== 'ok') out.push({ level: loadLevel(i), text: `The load is high: ${i.load![1].toFixed(2)} on ${i.cpus ?? 1} ${i.cpus === 1 || !i.cpus ? 'processor' : 'processors'}.` });
  if (i.failed.length) out.push({ level: 'warn', text: `${i.failed.length === 1 ? 'A service has' : `${i.failed.length} services have`} failed: ${i.failed.slice(0, 5).join(', ')}${i.failed.length > 5 ? ' …' : ''}.` });
  if (i.restart) out.push({ level: 'warn', text: 'It waits for a restart after updates.' });
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'bad' ? -1 : 1));
}
export const worst = (i: Inside): Level => findings(i)[0]?.level ?? 'ok';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
export function bytes(n: number): string { let u = 0; while (n >= 1024 && u < UNITS.length - 1) { n /= 1024; u++; } return `${n >= 100 || u === 0 ? Math.round(n) : n.toFixed(1)} ${UNITS[u]}`; }
export function since(seconds: number): string {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} ${d === 1 ? 'day' : 'days'}${h ? ` ${h} h` : ''}` : h ? `${h} h ${m} min` : `${m} min`;
}
