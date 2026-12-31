// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from './api';
import { staffCall } from './moderation';

/** Settings, Backend (admin): what the server says about its nodes and services (its backend.ts). Reading only. */
export interface BackendNode { id: string; host: string; pid: number; version: string; since: number; at: number; load1: number; cores: number; memUsed: number; memTotal: number; rss: number; diskFree: number; diskTotal: number; sockets: number; alive: boolean; me: boolean }
export interface BackendDb { ok: boolean; ms: number; version?: string; size?: number; connections?: number; maxConnections?: number; accounts?: number; devices?: number }
export interface BackendMonitor { at: number; parts: { code: string; down: boolean; since: number; note?: string }[]; /** When parts went down and came back, the newest first (older servers don't send this). */ log?: { at: number; code: string; down: boolean }[] }
export interface Backend { at: number; nodes: BackendNode[]; db: BackendDb; redis: 'ok' | 'down' | 'none'; monitor: BackendMonitor | null; /** The copy of the uploaded files on another server; null or missing when there is none. */ mirror?: { at: number; files: number; bytes: number; free: number; total?: number; room?: number; note: string } | null; /** The uploaded files that are kept: how many, how large together. */ files?: { count: number; bytes: number } | null; cleanup: 'ok' | 'late' }

/** The first call may ask for the passkey; `quiet` never does (the page refreshing itself must not open a prompt). */
export const backendState = (quiet = false) => (quiet ? api<Backend>('GET', '/mod/backend') : staffCall(() => api<Backend>('GET', '/mod/backend')));

/** "3 d 4 h", "5 h 12 min", "12 min", "under 1 min". */
export function span(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return 'under 1 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return `${Math.floor(h / 24)} d${h % 24 ? ` ${h % 24} h` : ''}`;
}

/** "512 MB", "3.4 GB", "1.2 TB". */
export function size(n: number): string {
  const gb = n / 1024 ** 3;
  if (gb >= 1024) return `${(gb / 1024).toFixed(1)} TB`;
  if (gb >= 10) return `${Math.round(gb)} GB`;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
}

export type Level = 'ok' | 'warn' | 'bad';
/** Share in use (0..1) to a colour: calm below `warn`, red from `bad`. */
export const level = (used: number, warn: number, bad: number): Level => (used >= bad ? 'bad' : used >= warn ? 'warn' : 'ok');

/** Words for the monitor's part codes (the server's monitor-core.ts CODES). */
export const PARTS: Record<string, string> = {
  api: 'API', loop: 'API restarts', gate: 'API through the web server', site: 'Site', db: 'Database', redis: 'Redis', calls: 'Calls', disk: 'Disk', cert: 'Certificates', mirror: 'Mirror of the files',
};
