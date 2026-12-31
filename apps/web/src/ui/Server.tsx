// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { level, PARTS, size, span, type BackendNode, type Level } from '../lib/backend';
import { doingText, doneText, howText, press, question, rename, servers, SERVICES, wishText, type Named, type Waiting, type Action, type Door, type DoorNode, type Facts, type Runs, type Servers } from '../lib/server/server';
import { clock, dateTime } from '../lib/time';
import { Dot, Line, Meter } from './Backend';
import { Full } from './Full';
import { I, Icon } from './icons';
import './admin.css';
import './server.css';

/**
 * The app "Server", in the folder Admin, for the admin only: every server as one card with its name, what runs on it and
 * what it does for another server (cards()), its drives, the nodes, the services and what the monitor saw, right now, with buttons for the few things that can be done (lib/server/server.ts). Each press says first what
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

/** One node, as a short row: the machine's own numbers stand once, above. */
function NodeRow({ r, now, busy, onAsk }: { r: Row; now: number; busy: boolean; onAsk: (a: Action) => void }) {
  const { door: d, said: n } = r, good = answers(r), lv: Level = !good ? 'bad' : d?.out ? 'warn' : 'ok';
  const since = n?.alive ? n.since : d?.run === 'running' ? d.since : 0;
  const facts = [
    good ? `running${since ? ` for ${span(now - since)}` : ''}` : d && d.run !== 'running' && d.run !== 'away' ? `Does not run: ${RUN[d.run]}` : 'Does not answer',
    n?.version ? `version ${n.version}` : '', n?.alive ? `${n.sockets} ${n.sockets === 1 ? 'connection' : 'connections'}` : '', d?.mem || n?.alive ? size(d?.mem || n!.rss) : '',
    d?.restarts ? `crashed and started again ${d.restarts} ${d.restarts === 1 ? 'time' : 'times'}` : '',
  ].filter(Boolean);
  return (
    <div className="svnode" data-node={r.name} data-ready={good ? '1' : '0'} data-out={d?.out ? '1' : '0'}>
      <Dot lv={lv} />
      <div className="grow">
        <span className="svname"><b>{r.name}</b>{d?.out && <span className="betag">taken out</span>}{d?.away && <span className="betag">another server</span>}</span>
        <div className={good ? 'muted small' : 'error small'}>{facts.join(' · ')}</div>
      </div>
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
    name === 'db' && s.db.ok ? `${s.db.connections} of ${s.db.maxConnections} connections · ${size(s.db.size ?? 0)} · PostgreSQL ${s.db.version ?? ''} · ${many(s.db.accounts ?? 0, 'account', 'accounts')} · ${many(s.db.devices ?? 0, 'approved device', 'approved devices')}` : ''].filter(Boolean).join(' · ');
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

/** A mirror answers at least every 10 minutes, a copy of the database comes every 5: later than this is late. */
const COPY_SILENT_MS = 30 * 60_000;
/**
 * What the servers beside the main one do for it. From the rows the programs on the server write (services); from a
 * server that has none yet, the one mirror as it was told before, under the id 'mirror'.
 */
export function others(s: Servers): Runs[] {
  if (s.services?.length) return s.services.filter((x) => x.server !== 'main');
  const m = s.mirror;
  return m ? [{ server: 'mirror', kind: 'mirror', of: 'main', state: m.note ? 'failed' : 'ok', at: m.at, note: m.note, facts: { files: m.files, bytes: m.bytes, free: m.free, total: m.total ?? 0, room: m.room ?? 0 }, trial: '' }] : [];
}
const lateAt = (r: Runs) => (r.kind === 'dbcopy' ? COPY_SILENT_MS : MIRROR_SILENT_MS);
const runLevel = (r: Runs, now: number): Level => (r.state === 'failed' || r.trial === 'bad' ? 'bad' : r.state === 'off' || r.state === 'emptying' ? 'warn' : !r.at || now - r.at > lateAt(r) ? 'bad' : 'ok');
const RUNS: Record<string, string> = { mirror: 'Mirror of the files', room: 'More room for files', dbcopy: 'Copies of the database' };

/**
 * One thing a server does for another, as a row with its state and its numbers. `onAsk`: the server takes wishes for its
 * data nodes, so the row has its switch (and a mirror its limit); each press asks first and then for the passkey.
 */
function RunRow({ r, now, busy, onAsk }: { r: Runs; now: number; busy: boolean; onAsk?: (a: Action) => void }) {
  const lv = runLevel(r, now), f = r.facts, off = r.state === 'off';
  const [limit, setLimit] = useState<string | null>(null);
  const state = r.note || (off ? 'switched off: takes nothing new' : r.state === 'emptying' ? `is being emptied${f.left ? `: ${many(f.left, 'file', 'files')} still to move` : ''}` : !r.at ? 'nothing yet' : now - r.at > lateAt(r) ? `silent for ${span(now - r.at)}` : r.kind === 'dbcopy' ? `newest ${span(now - r.at)} ago` : `heard ${span(now - r.at)} ago`);
  const more = r.kind === 'dbcopy' ? [f.bytes ? size(f.bytes) : '', r.trial === 'ok' ? `tried out${f.trialAt ? ` ${dateTime(f.trialAt)}` : ''}: it can be read back` : r.trial === 'bad' ? 'the last trial FAILED' : ''].filter(Boolean)
    : [f.files !== undefined ? many(f.files, 'file', 'files') : '', f.bytes !== undefined ? size(f.bytes) : '', f.free !== undefined ? `${size(f.free)} free there` : '', r.kind === 'mirror' && f.room ? `at most ${size(f.room)}` : ''].filter(Boolean);
  const gb = Number(limit), fits = /^[1-9][0-9]{0,4}$/.test(limit ?? '');
  const sw = r.kind === 'mirror' ? (off ? 'data-on' : 'data-off') : r.kind === 'dbcopy' ? (off ? 'copies-on' : 'copies-off') : null;
  return (
    <div className="svservice" data-run={r.kind} data-mirror={r.kind === 'mirror' ? (lv === 'ok' ? 'ok' : 'bad') : undefined} data-state={lv}>
      <Dot lv={lv} />
      <div className="grow"><span className="svname"><b>{RUNS[r.kind] ?? r.kind}</b><span className={lv === 'bad' ? 'error small' : 'muted small'}>{state}</span></span>
        {more.length > 0 && <div className="muted small">{more.join(' · ')}</div>}
        {onAsk && limit !== null && (
          <form className="svlimit" onSubmit={(e) => { e.preventDefault(); if (fits) { onAsk({ do: 'data-limit', to: `${r.server} ${gb}` }); setLimit(null); } }}>
            <label className="small muted">At most, in GB<input name="data-limit-gb" inputMode="numeric" autoFocus maxLength={5} value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))} /></label>
            <button name="data-limit-set" disabled={busy || !fits}>Set</button>
            <button type="button" className="secondary" name="data-limit-no" onClick={() => setLimit(null)}>Cancel</button>
          </form>
        )}
      </div>
      {onAsk && sw && (
        <div className="svbtns">
          {r.kind === 'mirror' && !off && limit === null && <button className="secondary" name="data-limit" disabled={busy} onClick={() => setLimit(f.room ? String(Math.round(f.room / 2 ** 30)) : '')}>Limit</button>}
          <button className="secondary" name={sw} disabled={busy} onClick={() => onAsk({ do: sw, to: r.server })}>{off ? 'Switch on' : 'Switch off'}</button>
        </div>
      )}
    </div>
  );
}
/** What was asked of this server and is done later: each with its hour, and one button that calls all of it back. */
function WaitingFor({ id, list, name, busy, onAsk }: { id: string; list: Waiting[]; name: Named; busy: boolean; onAsk: (a: Action) => void }) {
  if (!list.length) return null;
  return (
    <div className="group pad svwaiting" data-waiting={list.length}>
      <div className="grow">
        <b>Asked, not done yet</b>
        {list.map((w) => <div key={w.id} className="small" data-wait={w.do}>{name(id)} {wishText(w)}. It takes effect {dateTime(w.due)}.</div>)}
      </div>
      <button className="secondary" name="data-undo" disabled={busy} onClick={() => onAsk({ do: 'data-undo', to: id })}>Call back</button>
    </div>
  );
}

function Machine({ s }: { s: Servers }) {
  // The nodes of this server all say the same of the machine; one elsewhere speaks of its own.
  const known = new Map((s.door?.nodes ?? []).map((n) => [n.id, n.away]));
  const n = s.nodes.find((x) => x.alive && known.get(x.id) === false) ?? s.nodes.find((x) => x.alive && !known.has(x.id));
  if (!n) return null;
  const load = n.cores ? n.load1 / n.cores : 0, mem = n.memTotal ? n.memUsed / n.memTotal : 0;
  return (
    <>
      <div className="group pad" data-machine>
        <Meter label="Load" used={load} text={`${n.load1.toFixed(2)} of ${n.cores} ${n.cores === 1 ? 'core' : 'cores'}`} lv={level(load, 0.7, 1)} />
        <Meter label="Memory" used={mem} text={`${size(n.memUsed)} of ${size(n.memTotal)}`} lv={level(mem, 0.8, 0.92)} />
      </div>
    </>
  );
}

/**
 * One drive of one server. `total` 0: its size is not known, only how much is free. `ours`: what of GateCape lies on it,
 * `counted` how many bytes of the drive that explains; the rest of what is used is told as `rest`.
 */
interface DriveRow { label: string; at?: string; total: number; free: number; used: number; ours: string[]; counted: number; rest: string }
const many = (n: number, one: string, more: string) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const SYSTEM_REST = 'System, Docker and everything else', OTHER_REST = 'Other';

/**
 * The drives of every server: how large, how much is used and free, what GateCape keeps there and how much is something
 * else. This server tells its drives itself (the service on the machine); the server of the mirror tells the drive the
 * mirror lies on; a node on another server tells the one it sees.
 */
export function storage(s: Servers): { name: string; id: string; drives: DriveRow[] }[] {
  const known = new Map((s.door?.nodes ?? []).map((n) => [n.id, n.away]));
  const here = s.nodes.find((x) => x.alive && known.get(x.id) === false) ?? s.nodes.find((x) => x.alive && !known.has(x.id));
  const kept = { text: s.files ? (s.files.count ? `${many(s.files.count, 'uploaded file', 'uploaded files')}, ${size(s.files.bytes)}` : 'no uploaded files yet') : 'uploaded files', bytes: s.files?.bytes ?? 0 };
  const base = { text: s.db.size ? `database ${size(s.db.size)}` : '', bytes: s.db.size ?? 0 };
  const row = (label: string, d: { at?: string; total: number; free: number; used: number }, sys: boolean, parts: { text: string; bytes: number }[]): DriveRow =>
    ({ label, ...d, ours: parts.map((x) => x.text).filter(Boolean), counted: parts.reduce((a, x) => a + x.bytes, 0), rest: sys ? SYSTEM_REST : OTHER_REST });
  const mine: DriveRow[] = [];
  const told = s.door?.drives ?? [];
  if (told.length) {
    for (const d of told) {
      const sys = d.holds.includes('system'), files = d.holds.includes('files');
      const pc = d.pc ? [{ text: `PC: disk reserved ${size(d.pc)}${d.pcUsed ? `, ${size(d.pcUsed)} of it in use` : ''}`, bytes: d.pc }] : [];
      mine.push(row(told.length === 1 ? 'Drive' : sys ? 'System drive' : files ? 'Files drive' : 'Drive', d, sys, [...(d.holds.includes('database') ? [base] : []), ...(files ? [kept] : []), ...pc]));
    }
  } else {
    // An older service, or none: the system drive as it tells it, and the drive of the files as a node sees it.
    const d = s.door?.disk, f = here && here.diskTotal ? { total: here.diskTotal, free: here.diskFree, used: here.diskTotal - here.diskFree } : null, one = !d || !f || d.total === f.total;
    if (d?.total && !one) mine.push(row('System drive', { ...d, used: d.total - d.free }, true, [base]));
    if (f) mine.push(row(one ? 'Drive' : 'Files drive', f, one, one ? [base, kept] : [kept]));
    else if (d?.total) mine.push(row('Drive', { ...d, used: d.total - d.free }, true, [base]));
  }
  const out = [{ name: 'This server', id: 'this', drives: mine }];
  for (const n of s.nodes) if (n.alive && known.get(n.id) === true && n.diskTotal) out.push({ name: `Server of ${n.id}`, id: n.id, drives: [row('Drive', { total: n.diskTotal, free: n.diskFree, used: n.diskTotal - n.diskFree }, false, [])] });
  for (const r of others(s)) {
    if (r.kind !== 'mirror' && r.kind !== 'room') continue;
    const f = r.facts, total = f.total ?? 0, free = f.free ?? 0, what = r.kind === 'mirror' ? 'mirror of' : '';
    out.push({ name: r.server, id: r.server, drives: [row(r.kind === 'mirror' ? 'Mirror drive' : 'Drive', { total, free, used: Math.max(0, total - free) }, false, [{ text: `${what} ${many(f.files ?? 0, 'file', 'files')}, ${size(f.bytes ?? 0)}${f.room ? `, at most ${size(f.room)}` : ''}`.trim(), bytes: f.bytes ?? 0 }])] });
  }
  return out.filter((x) => x.drives.length);
}

type Drives = ReturnType<typeof storage>[number];
function DrivesOf({ x }: { x: Drives }) {
  return (
    <div className="group pad" data-drives={x.id}>
      {x.drives.map((d, i) => {
        const used = d.total ? d.used / d.total : 0;
        return (
          <div key={i} className="svdrive" data-drive={d.label}>
            {d.total ? <Meter label={d.label} used={used} text={`${size(d.used)} used of ${size(d.total)} · ${size(d.free)} free`} lv={level(used, 0.8, 0.92)} />
              : <div className="bemeter"><span className="belabel">{d.label}</span><span /><span className="beval">{size(d.free)} free</span></div>}
            <div className="svnote muted small">
              {d.at && d.at !== '/' ? <span className="svat">{d.at}</span> : null}
              {d.ours.length > 0 && <span data-ours>GateCape: {d.ours.join(', ')}</span>}
              {/* What is used and is none of the things counted above. Where nothing of ours is counted (an older server), it would only repeat the line above. */}
              {d.total > 0 && d.ours.length > 0 && d.used > d.counted && <span data-rest>{d.rest}: {size(d.used - d.counted)}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * One server: a machine with a name, what runs on it, and what it does for another one. `id` is never an address: 'main'
 * is the machine the API and the database run on, 'mirror' the server that keeps the copy of the files, anything else a
 * node that runs elsewhere. `runs`: its services, in a few words each. `does`: sentences about the other servers.
 * When data nodes come (more mirrors, more room for files), they are more cards of this shape and only this function changes.
 */
export interface Card { id: string; kind: 'main' | 'other'; name: string; given: boolean; runs: string[]; does: string[] }
export function cards(s: Servers): Card[] {
  const away = (s.door?.nodes ?? []).filter((n) => n.away), here = s.door ? s.door.nodes.filter((n) => !n.away).length : s.nodes.length, run = others(s);
  const ids = ['main', ...new Set([...away.map((n) => n.id), ...run.map((r) => r.server)])];
  const name = (id: string) => s.names?.[id] || `Server ${ids.indexOf(id) + 1}`;
  const pc = (s.door?.drives ?? []).some((d) => d.pc), list = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
  const on = (kind: string) => list(run.filter((r) => r.kind === kind && (r.of || 'main') === 'main').map((r) => name(r.server)));
  return ids.map((id) => {
    if (id === 'main') {
      return {
        id, kind: 'main' as const, name: name(id), given: !!s.names?.[id],
        runs: [here === 1 ? 'GateCape service' : `GateCape service × ${here}`, 'Database', ...(s.redis === 'none' ? [] : ['Redis']), 'Calls', 'Monitor', 'File store', ...(pc ? ['PC'] : [])],
        does: [
          'The main server: everybody connects here, and the database and the uploaded files are kept here.',
          ...(on('mirror') ? [`Its uploaded files are mirrored on ${on('mirror')}.`] : []),
          ...(on('room') ? [`${on('room')} ${run.filter((r) => r.kind === 'room').length === 1 ? 'adds' : 'add'} room for its files.`] : []),
          ...(on('dbcopy') ? [`Encrypted copies of its database go to ${on('dbcopy')}.`] : []),
          ...(away.length ? [`${list(away.map((n) => name(n.id)))} ${away.length === 1 ? 'takes' : 'take'} a part of its work.`] : []),
          ...(s.copies && s.copies > 1 ? [`Each uploaded file is kept on ${s.copies} servers.`] : []),
        ],
      };
    }
    const mine = run.filter((r) => r.server === id), node = away.some((n) => n.id === id), of = (r: Runs) => name(r.of || 'main');
    return {
      id, kind: 'other' as const, name: name(id), given: !!s.names?.[id],
      runs: [...(node ? ['GateCape service'] : []), ...mine.map((r) => RUNS[r.kind] ?? r.kind)],
      does: [
        ...(node ? [`Runs one more copy of the GateCape service and takes a part of the work of ${name('main')}. It uses the database of ${name('main')}.`] : []),
        ...mine.map((r) => (r.kind === 'mirror' ? `Mirrors the uploaded files of ${of(r)}: a second copy, in case the drive there fails.`
          : r.kind === 'room' ? `Adds room for the uploaded files of ${of(r)}: a part of the files lies here.`
          : r.kind === 'dbcopy' ? `Keeps encrypted copies of the database of ${of(r)}. It cannot read them.` : `Runs ${r.kind} for ${of(r)}.`)),
        ...(!node ? ['It holds only encrypted files: no readable database and no passwords.'] : []),
      ],
    };
  });
}

function CardHead({ c, onNamed }: { c: Card; onNamed: (names: Record<string, string>) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = () => {
    setBusy(true); setError('');
    rename(c.id, (text ?? '').trim()).then((n) => { onNamed(n); setText(null); }).catch((e) => setError(e instanceof Error ? e.message : 'It did not work.')).finally(() => setBusy(false));
  };
  return (
    <div className="svcardhead" data-card-head={c.id}>
      {text === null ? (
        <>
          <Icon d={I.server} /><b data-card-name>{c.name}</b>
          <button className="round flat" name="name-server" aria-label={`Name ${c.name}`} title={c.given ? 'Change the name' : 'Give this server a name'} onClick={() => { setError(''); setText(c.given ? c.name : ''); }}><Icon d={I.edit} /></button>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input name="name-server-text" autoFocus maxLength={40} placeholder="Name of this server" value={text} onChange={(e) => setText(e.target.value)} />
          <button name="name-server-save" disabled={busy}>Save</button>
          <button type="button" className="secondary" name="name-server-no" disabled={busy} onClick={() => setText(null)}>Cancel</button>
        </form>
      )}
      {error && <p className="error small" role="alert">{error}</p>}
    </div>
  );
}
function CardTop({ c }: { c: Card }) {
  return (
    <div className="group pad svcardtop" data-card-top>
      <div className="svruns" data-runs>{c.runs.map((r) => <span key={r} className="betag">{r}</span>)}</div>
      {c.does.map((d) => <p key={d} className="muted small" data-does>{d}</p>)}
    </div>
  );
}

function Ask({ a, door, name, busy, error, onYes, onNo }: { a: Action; door: Door; name: Named; busy: boolean; error: string; onYes: () => void; onNo: () => void }) {
  const q = question(a, door, name);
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
  const cardList = s ? cards(s) : [], stores = s ? storage(s) : [], drivesAll = stores.flatMap((x) => x.drives), sized = drivesAll.filter((d) => d.total);
  // The nodes of the main server; one that runs elsewhere stands in the card of its own server
  const mine = list.filter((r) => !r.door?.away || !cardList.some((c) => c.id === r.door?.id));
  // For a press and what follows from it: the name with the id beside it, since two servers can carry one name and the
  // service goes by the id. What the passkey confirms must be the server that is meant.
  const nameOf: Named = (id) => { const n = cardList.find((c) => c.id === id)?.name; return n && n !== id ? `${n} (${id})` : id; };
  // Wishes are for the rows the storage side wrote: the one mirror of before has no id to ask with
  const wishes = !!door && !!s?.services?.length && door.waiting !== undefined;
  const sum = sized.length > 1 ? `${size(sized.reduce((a, d) => a + d.free, 0))} free of ${size(sized.reduce((a, d) => a + d.total, 0))} on ${many(sized.length, 'drive', 'drives')}${stores.length > 1 ? ` of ${stores.length} servers` : ''}${sized.length < drivesAll.length ? '; one more drive tells only what is free' : ''}` : '';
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
            <div className="backend servers" data-storage={drivesAll.length} data-cards={cardList.length}>
              <div className="group pad besum" data-good={good ? '1' : '0'}>
                <Dot lv={good ? (out.length ? 'warn' : 'ok') : 'bad'} />
                <div className="grow">
                  <b>{good ? 'Everything works' : wrong.join(' · ')}</b>
                  <div className="muted small">{list.length - bad.length} of {list.length} {list.length === 1 ? 'node answers' : 'nodes answer'}{out.length ? ` · ${out.length} taken out` : ''} · {conns} open {conns === 1 ? 'connection' : 'connections'} · as of {clock(s.at)}</div>
                </div>
                {paused && <button name="server-refresh" className="secondary" onClick={() => load(false)}>Refresh</button>}
              </div>
              {error && <p className="error pad" role="alert">{error}</p>}
              {doing && <div className="group pad svdoing" role="status" data-doing={`${doing.do} ${doing.to}`}><i aria-hidden="true" /><span>{doingText(doing, nameOf)} …</span></div>}
              {!door && <p className="groupnote" data-no-door>The server takes no commands from the app, so there are no buttons. It is switched on at the server: server-setup.sh control on.</p>}
              {door && !door.docker && <p className="groupnote error">Docker does not answer on the server, so what runs there is not known.</p>}

              {sum && <p className="groupnote" data-storage-sum>{sum}</p>}

              {cardList.map((c) => {
                const drives = stores.find((x) => x.id === (c.kind === 'main' ? 'this' : c.id));
                const named = (names: Record<string, string>) => setS((v) => (v ? { ...v, names } : v));
                if (c.kind !== 'main') {
                  const node = list.find((r) => r.door?.id === c.id), run = others(s).filter((r) => r.server === c.id);
                  return (
                    <section key={c.id} className="svcard" data-card={c.id} data-kind={c.kind}>
                      <CardHead c={c} onNamed={named} />
                      <CardTop c={c} />
                      {(node || run.length > 0) && <div className="group pad">{node && <NodeRow r={node} now={now} busy={busy} onAsk={open} />}{run.map((r) => <RunRow key={r.kind} r={r} now={now} busy={busy} onAsk={wishes ? open : undefined} />)}
                        {wishes && run.some((r) => r.kind === 'mirror') && !run.some((r) => r.kind === 'dbcopy') && <RunRow r={{ server: c.id, kind: 'dbcopy', of: 'main', state: 'off', at: 0, note: '', facts: {}, trial: '' }} now={now} busy={busy} onAsk={open} />}</div>}
                      {wishes && <WaitingFor id={c.id} list={(door?.waiting ?? []).filter((w) => w.to.split(' ')[0] === c.id)} name={nameOf} busy={busy} onAsk={open} />}
                      {drives && <DrivesOf x={drives} />}
                    </section>
                  );
                }
                return (
                  <section key={c.id} className="svcard" data-card={c.id} data-kind={c.kind}>
                    <CardHead c={c} onNamed={named} />
                    <CardTop c={c} />
                    <Machine s={s} />
                    {drives && <DrivesOf x={drives} />}

                    <h5 className="grouptitle">GateCape service</h5>
                    <div className="group pad" data-nodes={mine.length}>
                      <p className="muted small svwhat" data-what>{here > 1
                        ? `${here} copies of the GateCape service ("nodes") run on this server and share the work. They are updated and restarted one after another, so GateCape does not stop.`
                        : 'One copy of the GateCape service (a "node") runs on this server. With two or more, an update or a restart does not stop GateCape.'}</p>
                      {mine.map((r) => <NodeRow key={r.name} r={r} now={now} busy={busy} onAsk={open} />)}
                      {door && (
                        <div className="svcount svnode" data-count={here}>
                          <span className="grow">Nodes on this server</span>
                          <button className="round flat" name="sv-less" aria-label="One node less" title="One node less" disabled={busy || here <= 1} onClick={() => open({ do: 'count', to: String(here - 1) })}><Icon d={<path d="M5 12h14" />} /></button>
                          <b>{here}</b>
                          <button className="round flat" name="sv-more" aria-label="One node more" title="One node more" disabled={busy || here >= door.most} onClick={() => open({ do: 'count', to: String(here + 1) })}><Icon d={<path d="M12 5v14M5 12h14" />} /></button>
                        </div>
                      )}
                    </div>

                    <h5 className="grouptitle">Services</h5>
                    <div className="group pad">
                      {(['db', 'redis', 'calls', 'monitor'] as const).map((n) => <Service key={n} name={n} s={s} now={now} busy={busy} onAsk={open} />)}
                      <div className="svservice" data-service="cleanup" data-works={s.cleanup === 'ok' ? '1' : '0'}>
                        <Dot lv={s.cleanup === 'ok' ? 'ok' : 'warn'} />
                        <div className="grow"><span className="svname"><b>Housekeeping</b><span className="muted">{s.cleanup === 'ok' ? 'on time' : 'late'}</span></span></div>
                      </div>
                    </div>
                  </section>
                );
              })}

              <h5 className="grouptitle">Alerts</h5>
              <div className="group pad" data-alerts={s.monitor?.log?.length ?? 0}>
                {down.map((p) => <div key={p.code} className="svrow" data-down={p.code}><span><Dot lv="bad" />{PARTS[p.code] ?? p.code}: down{p.note ? <span className="muted small"> ({p.note})</span> : null}</span><span className="muted small">for {span(now - p.since)}</span></div>)}
                {(s.monitor?.log ?? []).slice(0, 10).map((l) => <div key={`${l.at} ${l.code}`} className="svrow"><span><Dot lv={l.down ? 'warn' : 'ok'} />{PARTS[l.code] ?? l.code} {l.down ? 'stopped working' : 'works again'}</span><span className="muted small">{dateTime(l.at)}</span></div>)}
                {!down.length && !s.monitor?.log?.length && <span className="muted">None noted so far.</span>}
                {s.monitor && !silent && <div className="muted small svchecks" data-checks={s.monitor.parts.length}>The monitor looked at {clock(s.monitor.at)}: {s.monitor.parts.filter((p) => !p.down).map((p) => PARTS[p.code] ?? p.code).join(', ') || 'nothing'} {s.monitor.parts.filter((p) => !p.down).length === 1 ? 'works' : 'work'}. It tells the support account when a part stops.</div>}
              </div>

              {door && (
                <>
                  <h5 className="grouptitle">Done from this app</h5>
                  <div className="group pad" data-done={door.done.length}>
                    {door.done.slice(0, 10).map((d) => <div key={d.id} className="svrow" data-how={d.how}><span><Dot lv={d.how === 'ok' ? 'ok' : d.how === 'waits' ? 'warn' : 'bad'} />{d.how === 'ok' ? doneText(d, nameOf) : `${doingText(d, nameOf)}: ${howText(d)}`}</span><span className="muted small">{dateTime(d.at)}</span></div>)}
                    {!door.done.length && <span className="muted">Nothing yet.</span>}
                  </div>
                  <p className="groupnote">Every press asks for your passkey and is written into the staff log.</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {ask && door && <Ask a={ask} door={door} name={nameOf} busy={pressing} error={askError} onYes={yes} onNo={() => setAsk(null)} />}
    </div>
  );
}
