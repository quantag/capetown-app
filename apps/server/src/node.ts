// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { cpus, freemem, hostname, loadavg, totalmem } from 'node:os';
import { config } from './config.js';
import { tableAll, tableDrop, tablePut } from './shared.js';

/**
 * This API process as one node among several. Every node says every BEAT_MS that it is there and how it is doing;
 * the list is in the shared store (shared.ts), so any node can show all of them. A node that falls silent is no
 * longer "alive" after ALIVE_MS and leaves the list after GONE_MS. Nothing here decides anything: it is for people
 * (the admin's Backend page) and for the scripts that add and remove nodes.
 *
 * What a node tells: its name, version, when it started, load and memory of its machine, free space where the files
 * are, and how many sockets it holds. No address, no account, nothing about what passes through it.
 */
export interface NodeInfo {
  id: string; host: string; pid: number; version: string;
  since: number; at: number;
  load1: number; cores: number; memUsed: number; memTotal: number; rss: number;
  diskFree: number; diskTotal: number;
  sockets: number;
}
export const BEAT_MS = 10_000, ALIVE_MS = 30_000, GONE_MS = 10 * 60_000;
/** NODE_ID names the node (deploy scripts set it to the server's name); without it, the container's host name. */
export const nodeId = (process.env.NODE_ID || hostname()).slice(0, 64);
/** What /health shows of the name: enough to tell two nodes apart from outside, and it names no machine. */
export const nodeTag = createHash('sha256').update(`capetown node ${nodeId}`).digest('hex').slice(0, 8);
/** The version of the code this node runs: the image carries it in a file (Dockerfile); APP_VERSION says otherwise. */
const version = (() => {
  if (process.env.APP_VERSION) return process.env.APP_VERSION.slice(0, 32);
  try { return readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim().slice(0, 32); } catch { return ''; }
})();
const since = Date.now();
let sockets = () => 0;
/** ws.ts tells how many sockets are open here. */
export function countSockets(fn: () => number): void { sockets = fn; }

async function me(): Promise<NodeInfo> {
  const disk = await statfs(config.attachmentsDir).catch(() => null);
  return {
    id: nodeId, host: hostname(), pid: process.pid, version, since, at: Date.now(),
    load1: Math.round(loadavg()[0]! * 100) / 100, cores: cpus().length, memUsed: totalmem() - freemem(), memTotal: totalmem(), rss: process.memoryUsage.rss(),
    diskFree: disk ? disk.bavail * disk.bsize : 0, diskTotal: disk ? disk.blocks * disk.bsize : 0,
    sockets: sockets(),
  };
}

/** All nodes heard of lately, this one first, each with `alive`. */
export async function nodes(now = Date.now()): Promise<(NodeInfo & { alive: boolean; me: boolean })[]> {
  // While the shared store does not answer, a node knows only of itself.
  const all = await tableAll<NodeInfo>('nodes').catch(() => [] as NodeInfo[]);
  if (!all.some((n) => n.id === nodeId)) all.push(await me());
  return all.filter((n) => now - n.at < GONE_MS)
    .map((n) => ({ ...n, alive: now - n.at < ALIVE_MS, me: n.id === nodeId }))
    .sort((a, b) => Number(b.me) - Number(a.me) || a.id.localeCompare(b.id));
}

export function startNode(): void {
  const beat = async () => {
    await tablePut('nodes', nodeId, await me(), GONE_MS);
    for (const n of await tableAll<NodeInfo>('nodes')) if (Date.now() - n.at > GONE_MS) await tableDrop('nodes', n.id);
  };
  const safe = () => { beat().catch(() => {}); };
  safe();
  setInterval(safe, BEAT_MS).unref();
}
/** A node that is stopped in order says so, and is off the list at once. */
export async function leaveNodes(): Promise<void> { await tableDrop('nodes', nodeId).catch(() => {}); }
