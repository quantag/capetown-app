// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { backendState, level, PARTS, size, span, type Backend as State, type BackendNode, type Level } from '../lib/backend';
import { clock } from '../lib/time';

const EVERY_MS = 10_000;
/** The monitor checks every 30 s; a picture older than this means the monitor itself is silent. */
const MONITOR_SILENT_MS = 3 * 60_000;

export function Meter({ label, used, text, lv }: { label: string; used: number; text: string; lv: Level }) {
  return (
    <div className="bemeter">
      <span className="belabel">{label}</span>
      <span className={`bebar lv-${lv}`} aria-hidden="true"><i style={{ width: `${Math.round(100 * Math.min(1, Math.max(0, used)))}%` }} /></span>
      <span className="beval">{text}</span>
    </div>
  );
}

export const Dot = ({ lv }: { lv: Level | 'off' }) => <i className={`bedot lv-${lv}`} aria-hidden="true" />;
export const Line = ({ label, value, lv, name }: { label: string; value: string; lv?: Level | 'off'; name?: string }) => (
  <div className="beline" data-line={name}><span>{lv && <Dot lv={lv} />}{label}</span><b>{value}</b></div>
);

function Node({ n, now }: { n: BackendNode; now: number }) {
  const mem = n.memTotal ? n.memUsed / n.memTotal : 0;
  const disk = n.diskTotal ? 1 - n.diskFree / n.diskTotal : 0;
  const load = n.cores ? n.load1 / n.cores : 0;
  return (
    <div className={`group pad benode${n.alive ? '' : ' gone'}`} data-node={n.id} data-alive={n.alive ? '1' : '0'}>
      <div className="behead">
        <Dot lv={n.alive ? 'ok' : 'bad'} />
        <b className="grow">{n.id}</b>
        {n.me && <span className="betag">answered this page</span>}
      </div>
      <div className="muted small">
        {n.alive ? `Running for ${span(now - n.since)}` : `No word for ${span(now - n.at)}`}
        {n.version ? ` · version ${n.version}` : ''}
        {n.host && n.host !== n.id ? ` · ${n.host}` : ''}
      </div>
      {n.alive && (
        <>
          <Meter label="Load" used={load} text={`${n.load1.toFixed(2)} of ${n.cores} ${n.cores === 1 ? 'core' : 'cores'}`} lv={level(load, 0.7, 1)} />
          <Meter label="Memory" used={mem} text={`${size(n.memUsed)} of ${size(n.memTotal)}`} lv={level(mem, 0.8, 0.92)} />
          <Meter label="Disk" used={disk} text={`${size(n.diskFree)} free of ${size(n.diskTotal)}`} lv={level(disk, 0.8, 0.92)} />
          <Line label="Open connections" value={String(n.sockets)} />
          <Line label="The API's own memory" value={size(n.rss)} />
        </>
      )}
    </div>
  );
}

/** Settings, Backend (admin): the servers right now. Refreshes itself while it is open. */
export function Backend() {
  const [s, setS] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(Date.now());
  const on = useRef(true);
  const load = (quiet: boolean) => backendState(quiet)
    .then((v) => { if (on.current) { setS(v); setNow(Date.now()); setError(''); setPaused(false); } })
    .catch((e) => {
      if (!on.current) return;
      // The passkey was used too long ago: the page stops refreshing by itself and offers a button instead of a prompt out of nowhere.
      if (quiet && e instanceof ApiError && e.body?.code === 'passkey_required') setPaused(true);
      else setError(e instanceof ApiError && e.status === 404 ? 'This is for the admin, with a passkey on the account.' : e.message);
    });
  useEffect(() => {
    on.current = true;
    load(false);
    return () => { on.current = false; };
  }, []);
  useEffect(() => {
    if (paused || !s) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, EVERY_MS);
    return () => clearInterval(t);
  }, [paused, s === null]);

  if (!s) return <p className={error ? 'error pad' : 'muted pad'}>{error || 'Loading…'}</p>;
  const alive = s.nodes.filter((n) => n.alive);
  const sockets = alive.reduce((a, n) => a + n.sockets, 0);
  const down = s.monitor?.parts.filter((p) => p.down) ?? [];
  const monitorSilent = !!s.monitor && now - s.monitor.at > MONITOR_SILENT_MS;
  const allGood = alive.length > 0 && s.db.ok && s.redis !== 'down' && s.cleanup === 'ok' && alive.length === s.nodes.length && !down.length && !monitorSilent;
  const db = s.db;
  const conn = db.maxConnections ? (db.connections ?? 0) / db.maxConnections : 0;
  return (
    <div className="backend" data-nodes={s.nodes.length} data-alive={alive.length}>
      <div className="group pad besum" data-good={allGood ? '1' : '0'}>
        <Dot lv={allGood ? 'ok' : 'bad'} />
        <div className="grow">
          <b>{allGood ? 'Everything works' : 'Something needs a look'}</b>
          <div className="muted small">{alive.length} of {s.nodes.length} {s.nodes.length === 1 ? 'node' : 'nodes'} running · {sockets} open {sockets === 1 ? 'connection' : 'connections'} · as of {clock(s.at)}</div>
        </div>
        {paused && <button name="backend-refresh" className="secondary" onClick={() => load(false)}>Refresh</button>}
      </div>
      {error && <p className="error pad">{error}</p>}

      <h5 className="grouptitle">Nodes</h5>
      {s.nodes.length === 0 && <p className="groupnote error">No node reported itself.</p>}
      {s.nodes.map((n) => <Node key={n.id} n={n} now={now} />)}

      <h5 className="grouptitle">Database</h5>
      <div className="group pad" data-db={db.ok ? '1' : '0'}>
        <Line label="PostgreSQL" value={db.ok ? `answers in ${db.ms} ms` : 'does not answer'} lv={db.ok ? (db.ms > 500 ? 'warn' : 'ok') : 'bad'} />
        {db.ok && (
          <>
            <Meter label="Connections" used={conn} text={`${db.connections} of ${db.maxConnections}`} lv={level(conn, 0.7, 0.9)} />
            <Line label="Size" value={size(db.size ?? 0)} />
            <Line label="Version" value={db.version ?? ''} />
            <Line label="Accounts" value={String(db.accounts)} name="accounts" />
            <Line label="Approved devices" value={String(db.devices)} />
          </>
        )}
      </div>

      <h5 className="grouptitle">Services</h5>
      <div className="group pad">
        <Line name="redis" label="Redis" value={s.redis === 'ok' ? 'answers' : s.redis === 'down' ? 'does not answer' : 'not used on this server'} lv={s.redis === 'ok' ? 'ok' : s.redis === 'down' ? 'bad' : 'off'} />
        <Line name="cleanup" label="Housekeeping" value={s.cleanup === 'ok' ? 'on time' : 'late'} lv={s.cleanup === 'ok' ? 'ok' : 'warn'} />
      </div>

      <h5 className="grouptitle">Monitor</h5>
      {!s.monitor ? <p className="groupnote">The monitor's picture cannot be read from the node that answered.</p> : (
        <>
          <div className="group pad" data-monitor={s.monitor.parts.length}>
            {s.monitor.parts.map((p) => (
              <div key={p.code} data-part={p.code}>
                <Line label={PARTS[p.code] ?? p.code} value={p.down ? `down for ${span(now - p.since)}` : 'works'} lv={p.down ? 'bad' : 'ok'} />
                {p.down && p.note && <div className="muted small benote">{p.note}</div>}
              </div>
            ))}
          </div>
          <p className={`groupnote${monitorSilent ? ' error' : ''}`}>{monitorSilent ? `The monitor has been silent for ${span(now - s.monitor.at)}: it may not be running.` : `Last check ${clock(s.monitor.at)}. It alerts the support account when a part stops working.`}</p>
        </>
      )}
      <p className="groupnote">This page only shows. Nothing here starts, stops or changes a server.</p>
    </div>
  );
}
