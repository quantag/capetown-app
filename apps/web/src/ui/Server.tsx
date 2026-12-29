// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { level, PARTS, size, span, type BackendNode, type Level } from '../lib/backend';
import { doingText, doneText, HOW, press, question, servers, SERVICES, type Action, type Door, type DoorNode, type Facts, type Servers } from '../lib/server/server';
import { clock, dateTime } from '../lib/time';
import { Dot, Line, Meter } from './Backend';
import { Full } from './Full';
import { I, Icon } from './icons';
import './admin.css';
import './server.css';

/**
 * The app "Server", in Apps, Tools, for the admin only: the machine, the API nodes, the services and what the monitor
 * saw, right now, with buttons for the few things that can be done (lib/server/server.ts). Each press says first what
 * it will do and then asks for the passkey. Where the server takes no commands it shows the same without buttons.
 */
const EVERY_MS = 10_000, SOON_MS = 2_000;
/** The monitor checks every 30 s; a picture older than this means the monitor itself is silent. */
const MONITOR_SILENT_MS = 3 * 60_000;
const RUN: Record<Facts['run'], string> = { running: 'runs', restarting: 'restarts again and again', exited: 'stopped', paused: 'paused', created: 'never started', dead: 'broken', missing: 'not there', away: 'on another server', other: 'unknown' };

/** One node as both sides see it: what it says of itself (every 10 s, over the shared store) and what the machine says of it. */
interface Row { name: string; said?: BackendNode; door?: DoorNode }
function rows(s: Servers): Row[] {
  const left = [...s.nodes];
  const out: Row[] = (s.door?.nodes ?? []).map((d) => {
    // A node that was made anew stands twice for a while; the one that spoke last is it.
    const mine = left.filter((n) => n.id === d.id).sort((a, b) => b.at - a.at);
    for (const n of mine) left.splice(left.indexOf(n), 1);
    return { name: d.name, door: d, said: mine[0] };
  });
  return [...out, ...left.map((n) => ({ name: n.id, said: n }))];
}
const answers = (r: Row) => (r.door ? r.door.ready : !!r.said?.alive);

function NodeCard({ r, now, busy, onAsk }: { r: Row; now: number; busy: boolean; onAsk: (a: Action) => void }) {
  const { door: d, said: n } = r, good = answers(r), lv: Level = !good ? 'bad' : d?.out ? 'warn' : 'ok';
  const since = n?.alive ? n.since : d?.run === 'running' ? d.since : 0;
  return (
    <div className="group pad" data-node={r.name} data-ready={good ? '1' : '0'} data-out={d?.out ? '1' : '0'}>
      <div className="behead">
        <Dot lv={lv} />
        <b className="grow">{r.name}</b>
        {d?.out && <span className="betag">taken out</span>}
        {d?.away && <span className="betag">another server</span>}
        {n?.me && <span className="betag">answered this page</span>}
      </div>
      <div className="muted small">
        {good ? `Running${since ? ` for ${span(now - since)}` : ''}` : d && d.run !== 'running' && d.run !== 'away' ? `Does not run: ${RUN[d.run]}` : 'Does not answer'}
        {n?.version ? ` · version ${n.version}` : ''}
      </div>
      {n?.alive && <Line label="Open connections" value={String(n.sockets)} />}
      {(d?.mem || n?.alive) && <Line label="Memory" value={size(d?.mem || n!.rss)} />}
      {!!d?.restarts && <Line label="Crashed and started again" value={`${d.restarts} ${d.restarts === 1 ? 'time' : 'times'}`} lv="warn" />}
      {d && (
        <div className="svbtns">
          {!d.away && <button className="secondary" name="sv-restart" disabled={busy} onClick={() => onAsk({ do: 'restart', to: d.name })}>Restart</button>}
          <button className="secondary" name={d.out ? 'sv-in' : 'sv-out'} disabled={busy} onClick={() => onAsk({ do: d.out ? 'in' : 'out', to: d.name })}>{d.out ? 'Put back' : 'Take out'}</button>
        </div>
      )}
    </div>
  );
}

function Service({ name, s, now, busy, onAsk }: { name: 'db' | 'redis' | 'calls' | 'monitor'; s: Servers; now: number; busy: boolean; onAsk: (a: Action) => void }) {
  const f = s.door?.services.find((x) => x.name === name), part = s.monitor?.parts.find((p) => p.code === name);
  const silent = !s.monitor || now - s.monitor.at > MONITOR_SILENT_MS;
  // What was asked just now comes first, then what the monitor counts, then whether the program runs at all.
  const works = name === 'db' ? s.db.ok : name === 'redis' ? s.redis !== 'down' : name === 'monitor' ? !silent : !(part?.down || (f && f.run !== 'running'));
  const text = !works ? (f && f.run !== 'running' ? RUN[f.run] : part?.down ? `down for ${span(now - part.since)}` : name === 'monitor' ? 'silent' : 'does not answer')
    : name === 'db' ? `answers in ${s.db.ms} ms` : name === 'redis' && s.redis === 'none' ? 'not used on this server' : 'works';
  const more = [f?.run === 'running' && f.since ? `for ${span(now - f.since)}` : '', f?.mem ? size(f.mem) : '', f?.restarts ? `crashed ${f.restarts} ${f.restarts === 1 ? 'time' : 'times'}` : '',
    name === 'db' && s.db.ok ? `${s.db.connections} of ${s.db.maxConnections} connections · ${size(s.db.size ?? 0)}` : ''].filter(Boolean).join(' · ');
  return (
    <div className="svservice" data-service={name} data-works={works ? '1' : '0'}>
      <Dot lv={works ? 'ok' : 'bad'} />
      <div className="grow"><span className="svname"><b>{SERVICES[name]}</b><span className={works ? 'muted' : 'error'}>{text}</span></span>{more && <div className="muted small">{more}</div>}</div>
      {f && (name === 'calls' || name === 'monitor') && <button className="secondary" name={`sv-restart-${name}`} disabled={busy || f.run === 'missing'} onClick={() => onAsk({ do: 'restart', to: name })}>Restart</button>}
    </div>
  );
}

/** As long as the monitor waits before it calls the mirror silent (its monitor.ts). */
const MIRROR_SILENT_MS = 30 * 60_000;

function Machine({ s }: { s: Servers }) {
  // The nodes of this server all say the same of the machine; one elsewhere speaks of its own.
  const known = new Map((s.door?.nodes ?? []).map((n) => [n.id, n.away]));
  const n = s.nodes.find((x) => x.alive && known.get(x.id) === false) ?? s.nodes.find((x) => x.alive && !known.has(x.id));
  if (!n) return null;
  const load = n.cores ? n.load1 / n.cores : 0, mem = n.memTotal ? n.memUsed / n.memTotal : 0, files = n.diskTotal ? 1 - n.diskFree / n.diskTotal : 0;
  const d = s.door?.disk, sys = d?.total ? 1 - d.free / d.total : 0, one = !d || !n.diskTotal || d.total === n.diskTotal;
  return (
    <>
      <h5 className="grouptitle">This server</h5>
      <div className="group pad" data-machine>
        <Meter label="Load" used={load} text={`${n.load1.toFixed(2)} of ${n.cores} ${n.cores === 1 ? 'core' : 'cores'}`} lv={level(load, 0.7, 1)} />
        <Meter label="Memory" used={mem} text={`${size(n.memUsed)} of ${size(n.memTotal)}`} lv={level(mem, 0.8, 0.92)} />
        {!one && <Meter label="System disk" used={sys} text={`${size(d!.free)} free of ${size(d!.total)}`} lv={level(sys, 0.8, 0.92)} />}
        {one && !n.diskTotal && d && <Meter label="Disk" used={sys} text={`${size(d.free)} free of ${size(d.total)}`} lv={level(sys, 0.8, 0.92)} />}
        {n.diskTotal > 0 && <Meter label={one ? 'Disk' : 'Files disk'} used={files} text={`${size(n.diskFree)} free of ${size(n.diskTotal)}`} lv={level(files, 0.8, 0.92)} />}
      </div>
    </>
  );
}

function Ask({ a, door, busy, error, onYes, onNo }: { a: Action; door: Door; busy: boolean; error: string; onYes: () => void; onNo: () => void }) {
  const q = question(a, door);
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) onNo(); }}>
      <div className="modal confirm svask" role="alertdialog" aria-label={q.title} onClick={(e) => e.stopPropagation()}>
        <b>{q.title}</b>
        <p>{q.text}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="secondary" name="sv-no" disabled={busy} onClick={onNo}>Cancel</button>
          <button name="sv-yes" disabled={busy} onClick={onYes}>{q.yes}</button>
        </div>
      </div>
    </div>
  );
}

export default function Server({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<Servers | null>(null);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [ask, setAsk] = useState<Action | null>(null);
  const [pressing, setPressing] = useState(false);
  const [askError, setAskError] = useState('');
  /** Handed over, and not yet in the machine's own list: `until` is when to stop waiting for it. */
  const [sent, setSent] = useState<{ id: string; a: Action; until: number } | null>(null);
  const on = useRef(true);
  const load = (quiet: boolean) => servers(quiet)
    .then((v) => {
      if (!on.current) return;
      setS(v); setNow(Date.now()); setError(''); setPaused(false);
      setSent((x) => (x && (v.door?.done.some((d) => d.id === x.id) || Date.now() > x.until) ? null : x));
    })
    .catch((e) => {
      if (!on.current) return;
      if (quiet && e instanceof ApiError && e.body?.code === 'passkey_required') setPaused(true);
      else if (e instanceof ApiError && e.status === 404) setError('This is for the admin, with a passkey on the account.');
      // The node that this page spoke to may be the one that restarts: the next try reaches it or another.
      else setError(sent || s?.door?.doing ? '' : e.message);
    });
  const latest = useRef(load); latest.current = load;
  useEffect(() => { on.current = true; load(false); return () => { on.current = false; }; }, []);
  const soon = !!sent || !!s?.door?.doing;
  useEffect(() => {
    if (paused || !s) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void latest.current(true); }, soon ? SOON_MS : EVERY_MS);
    return () => clearInterval(t);
  }, [paused, s === null, soon]);

  const yes = async () => {
    if (!ask) return;
    setPressing(true); setAskError('');
    try {
      const id = await press(ask);
      if (!on.current) return;
      setSent({ id, a: ask, until: Date.now() + 60_000 }); setAsk(null);
      void load(true);
    } catch (e) {
      if (on.current) setAskError(e instanceof Error ? e.message : 'It did not work.');
    } finally {
      if (on.current) setPressing(false);
    }
  };
  const open = (a: Action) => { setAskError(''); setAsk(a); };

  const list = s ? rows(s) : [], door = s?.door ?? null;
  const here = door?.nodes.filter((n) => !n.away).length ?? 0;
  const doing = door?.doing ?? sent?.a ?? null, busy = !!doing || paused;
  const silent = !s?.monitor || now - s.monitor.at > MONITOR_SILENT_MS;
  const down = s?.monitor?.parts.filter((p) => p.down) ?? [], bad = list.filter((r) => !answers(r)), out = list.filter((r) => r.door?.out);
  // What the first line names when something is wrong.
  const wrong = !s ? [] : [
    ...bad.map((r) => `${r.name} does not answer`), ...(list.length ? [] : ['no node reported itself']), ...(s.db.ok ? [] : ['the database does not answer']), ...(s.redis === 'down' ? ['Redis does not answer'] : []),
    ...down.filter((p) => p.code !== 'db' && p.code !== 'redis').map((p) => `${PARTS[p.code] ?? p.code} down`), ...(silent ? ['the monitor is silent'] : []), ...(s.cleanup === 'ok' ? [] : ['housekeeping is late']),
  ].map((x) => (/^api-\d/.test(x) ? x : x.charAt(0).toUpperCase() + x.slice(1)));  // a node's name stays as it is
  const good = !!s && !wrong.length;
  const conns = list.reduce((a, r) => a + (r.said?.alive ? r.said.sockets : 0), 0);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal admin" role="dialog" aria-label="Server" data-server={s ? (door ? 'door' : 'view') : 'wait'} onClick={(e) => e.stopPropagation()}>
        <header><b>Server</b><Full app="server" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {!s ? <p className={error ? 'error' : 'muted'} role={error ? 'alert' : undefined}>{error || 'Loading…'}</p> : (
            <div className="backend servers">
              <div className="group pad besum" data-good={good ? '1' : '0'}>
                <Dot lv={good ? (out.length ? 'warn' : 'ok') : 'bad'} />
                <div className="grow">
                  <b>{good ? 'Everything works' : wrong.join(' · ')}</b>
                  <div className="muted small">{list.length - bad.length} of {list.length} {list.length === 1 ? 'node answers' : 'nodes answer'}{out.length ? ` · ${out.length} taken out` : ''} · {conns} open {conns === 1 ? 'connection' : 'connections'} · as of {clock(s.at)}</div>
                </div>
                {paused && <button name="server-refresh" className="secondary" onClick={() => load(false)}>Refresh</button>}
              </div>
              {error && <p className="error pad" role="alert">{error}</p>}
              {doing && <div className="group pad svdoing" role="status" data-doing={`${doing.do} ${doing.to}`}><i aria-hidden="true" /><span>{doingText(doing)} …</span></div>}
              {!door && <p className="groupnote" data-no-door>The server takes no commands from the app, so there are no buttons. It is switched on at the server: server-setup.sh control on.</p>}
              {door && !door.docker && <p className="groupnote error">Docker does not answer on the server, so what runs there is not known.</p>}

              <Machine s={s} />

              <h5 className="grouptitle">API nodes</h5>
              {list.map((r) => <NodeCard key={r.name} r={r} now={now} busy={busy} onAsk={open} />)}
              {door && (
                <div className="group pad" data-count={here}>
                  <div className="svcount">
                    <span className="grow">Nodes on this server</span>
                    <button className="round flat" name="sv-less" aria-label="One node less" title="One node less" disabled={busy || here <= 1} onClick={() => open({ do: 'count', to: String(here - 1) })}><Icon d={<path d="M5 12h14" />} /></button>
                    <b>{here}</b>
                    <button className="round flat" name="sv-more" aria-label="One node more" title="One node more" disabled={busy || here >= door.most} onClick={() => open({ do: 'count', to: String(here + 1) })}><Icon d={<path d="M12 5v14M5 12h14" />} /></button>
                  </div>
                </div>
              )}

              <h5 className="grouptitle">Services</h5>
              <div className="group pad">
                {(['db', 'redis', 'calls', 'monitor'] as const).map((n) => <Service key={n} name={n} s={s} now={now} busy={busy} onAsk={open} />)}
                {s.mirror && <div className="svservice" data-mirror={s.mirror.note || now - s.mirror.at > MIRROR_SILENT_MS ? 'bad' : 'ok'}>
                  <Dot lv={s.mirror.note || now - s.mirror.at > MIRROR_SILENT_MS ? 'bad' : 'ok'} />
                  <div className="grow"><span className="svname"><b>Mirror of the files</b><span className="muted small">{s.mirror.note || `heard ${span(now - s.mirror.at)} ago`}</span></span>
                    <div className="muted small">{s.mirror.files.toLocaleString('en')} {s.mirror.files === 1 ? 'file' : 'files'} · {size(s.mirror.bytes)} · {size(s.mirror.free)} free there</div></div>
                </div>}
              </div>

              <h5 className="grouptitle">Alerts</h5>
              <div className="group pad" data-alerts={s.monitor?.log?.length ?? 0}>
                {down.map((p) => <div key={p.code} className="svrow" data-down={p.code}><span><Dot lv="bad" />{PARTS[p.code] ?? p.code}: down{p.note ? <span className="muted small"> ({p.note})</span> : null}</span><span className="muted small">for {span(now - p.since)}</span></div>)}
                {(s.monitor?.log ?? []).slice(0, 10).map((l) => <div key={`${l.at} ${l.code}`} className="svrow"><span><Dot lv={l.down ? 'warn' : 'ok'} />{PARTS[l.code] ?? l.code} {l.down ? 'stopped working' : 'works again'}</span><span className="muted small">{dateTime(l.at)}</span></div>)}
                {!down.length && !s.monitor?.log?.length && <span className="muted">None noted so far.</span>}
              </div>

              {door && (
                <>
                  <h5 className="grouptitle">Done from this app</h5>
                  <div className="group pad" data-done={door.done.length}>
                    {door.done.slice(0, 10).map((d) => <div key={d.id} className="svrow" data-how={d.how}><span><Dot lv={d.how === 'ok' ? 'ok' : 'bad'} />{d.how === 'ok' ? doneText(d) : `${doingText(d)}: ${HOW[d.how]}`}</span><span className="muted small">{dateTime(d.at)}</span></div>)}
                    {!door.done.length && <span className="muted">Nothing yet.</span>}
                  </div>
                  <p className="groupnote">Every press asks for your passkey and is written into the staff log.</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {ask && door && <Ask a={ask} door={door} busy={pressing} error={askError} onYes={yes} onNo={() => setAsk(null)} />}
    </div>
  );
}
