// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Kind } from './store';

/** What a project shows of a thing that belongs to another tool, as it is there now. */
export interface Thing { id: string; name: string; sub: string; /** A server: its user and address. */ at?: string; /** A server: the VPN profile it goes through. */ via?: string; /** A check: how it went last. */ level?: 'ok' | 'warn' | 'bad' }
/** By kind. Repositories are not among them: their list is on the Disk, which only Git opens. */
export type Known = Partial<Record<Kind, Thing[]>>;

/** Reads the lists of the tools on this device. Only names and addresses; nothing is asked of the Vault, nothing connects. */
export async function known(): Promise<Known> {
  const [ssh, vpn, db, tester, monitor] = await Promise.all([import('../ssh/store'), import('../vpn/store'), import('../db/store'), import('../tester/store'), import('../monitor/store')]);
  const [s, v, d, t, m] = await Promise.all([ssh.loadBook(), vpn.loadBook(), db.loadBook(), tester.read(), monitor.read()]);
  const by = (l: Thing[]) => l.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const vpnName = (id: string) => v.profiles.find((p) => p.id === id)?.name ?? 'a VPN';
  return {
    ssh: by(s.servers.map((x) => ({ id: x.id, name: ssh.title(x), sub: `${x.user}@${x.host}${x.port !== 22 ? `:${x.port}` : ''}${x.via ? ` \u00b7 through ${vpnName(x.via)}` : ''}`, at: `${x.user}@${x.host}:${x.port}`, ...(x.via ? { via: x.via } : {}) }))),
    vpn: by(v.profiles.map((x) => { const r = vpn.remotesOf(x)[0]; return { id: x.id, name: x.name, sub: r ? `${r.host}:${r.port}` : 'no server' }; })),
    db: by(d.conns.map((x) => ({ id: x.id, name: db.title(x), sub: `${x.user}@${x.host}:${x.port}/${x.database || x.user}${x.ssh ? ` \u00b7 through ${s.servers.find((y) => y.id === x.ssh)?.name || 'an SSH server'}` : ''}` }))),
    suite: by(t.suites.map((x) => ({ id: x.id, name: x.name, sub: x.steps.length === 1 ? '1 request' : `${x.steps.length} requests` }))),
    check: by(m.list.map((x) => ({ id: x.id, name: monitor.titleOf(x), sub: monitor.whereOf(x), ...(m.marks[x.id]?.length ? { level: m.marks[x.id].at(-1)!.level } : {}) }))),
  };
}
