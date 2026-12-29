// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ApiError } from '../lib/api';
import { engine } from '../lib/host';
import { check } from '../lib/monitor/check';
import { bytes, diskLevel, findings, loadLevel, memLevel, since, worst, type Inside } from '../lib/monitor/inside';
import { look } from '../lib/monitor/look';
import { EVERY, PATH, WATCHED_MAX, change, mark, read, shareUp, titleOf, wantOf, webAddress, whereOf, type Kept, type Machine, type Mark, type Want, type Watched } from '../lib/monitor/store';
import { watchOff, watchOn, watches, type Watch, type Watches } from '../lib/monitor/watch';
import { checkThrough } from '../lib/monitor/through';
import { loadBook as loadVpn, type Profile } from '../lib/vpn/store';
import { isIPv4 } from '../lib/vpn/line';
import { beatOff, beatOn, beats, cronLine, type Beat, type Beats } from '../lib/monitor/beat';
import { loadBook, title as serverTitle, type Server } from '../lib/ssh/store';
import { clock, dateTime } from '../lib/time';
import { isGuest, needAccount } from '../lib/guest';
import { onToolsArrived } from '../lib/tools/changed';
import type { Opened } from '../lib/projects/start';
import { EnvTag } from './EnvTag';
import { Full } from './Full';
import { I, Icon } from './icons';
import './monitor.css';

/**
 * The Monitor, a tool in Apps: do my web sites answer, and my servers. A web site is asked for its page (status, time,
 * certificate); a server is asked at its SSH port, and one that is in the SSH client can be looked into: load, memory,
 * disks. The checks run while this window is open, every few minutes, and on a press. GateCape's server asks each
 * address for the device (lib/monitor/check.ts) and keeps no list; the list and the results are on the device.
 *
 * Opening the window asks only what a stranger could ask too. A look inside signs in to the server, so it happens on
 * a press only.
 */
const TICK_MS = 15_000, AT_ONCE = 3, PRESS_MS = 10_000;
const S = {
  globe: <><circle cx="12" cy="12" r="8.500" /><path d="M3.500 12h17M12 3.500c2.500 2.500 3.700 5.300 3.700 8.500S14.500 18 12 20.500C9.500 18 8.300 15.200 8.300 12S9.500 6 12 3.500z" /></>,
  box: <><rect x="3.500" y="4.500" width="17" height="6" rx="2" /><rect x="3.500" y="13.500" width="17" height="6" rx="2" /><path d="M7 7.500h.01M7 16.500h.01M11 7.500h6M11 16.500h6" /></>,
  again: <path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4.500v4h-4" />,
  out: <path d="M8 16 16.500 7.500M9.500 7.500h7v7" />,
  api: <path d="M8.500 7 4 12l4.500 5M15.500 7 20 12l-4.500 5M13.500 5l-3 14" />,
  bell: <path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0" />,
};
const WORD = { ok: 'Answers', warn: 'Look at it', bad: 'Does not answer', none: 'Not checked yet' } as const;
const lastOf = (k: Kept, id: string): Mark | undefined => k.marks[id]?.at(-1);
const levelOf = (k: Kept, id: string) => lastOf(k, id)?.level ?? 'none';
const ms = (n: number) => (n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`);

type Kind = Watched['kind'];
/** `how`: what of an API's answer is looked at besides its status: nothing, a text in it, or a value in its JSON. */
type Form = { id?: string; kind: Kind; name: string; url: string; host: string; port: string; ssh: string; via: string; status: string; ms: string; how: 'none' | 'text' | 'json'; text: string; path: string; equals: string };
const blank = (kind: Kind): Form => ({ kind, name: '', url: '', host: '', port: '22', ssh: '', via: '', status: '', ms: '', how: 'none', text: '', path: 'status', equals: '' });
const formOf = (w: Watched, servers: Server[]): Form => (w.kind === 'web' ? { ...blank('web'), id: w.id, name: w.name, url: w.url }
  : w.kind === 'api' ? { ...blank('api'), id: w.id, name: w.name, url: w.url, status: w.want.status ? String(w.want.status) : '', ms: w.want.ms ? String(w.want.ms) : '', how: w.want.text !== undefined ? 'text' : w.want.path !== undefined ? 'json' : 'none', text: w.want.text ?? '', path: w.want.path ?? 'status', equals: w.want.equals ?? '' }
  : { ...blank('ssh'), id: w.id, name: w.name, host: w.host, port: String(w.port), ssh: w.ssh && servers.some((s) => s.id === w.ssh) ? w.ssh : '', via: w.via ?? '' });

export default function Monitor({ onClose, start }: Opened) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [at, setAt] = useState<string | null>(start?.is === 'open' ? start.id : null);
  const [form, setForm] = useState<Form | null>(() => (start?.is === 'add' ? blank('web') : null));
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [servers, setServers] = useState<Server[]>([]);
  /** What GateCape's server watches around the clock for this account; null until it has said so. */
  const [watched, setWatched] = useState<Watches | null>(null);
  const [reports, setReports] = useState<Beats | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [vpnSay, setVpnSay] = useState<string | null>(null);
  const here = useRef(true), latest = useRef<Kept | null>(null), running = useRef(new Set<string>()), quietUntil = useRef(0), pressed = useRef(0);
  // On the public page the list can be made and looked at; a check is GateCape's server asking, so it needs the account.
  const guest = isGuest(), may = engine.config.checks === 'all' || (engine.config.checks === 'admin' && engine.role === 'admin');

  const take = useCallback((k: Kept) => { if (here.current) { latest.current = k; setKept(k); } }, []);
  /** Checks these, a few at a time. A refusal by GateCape's own server (too many, no connection) stops the round and is said once. */
  const run = useCallback(async (list: Watched[], press = false) => {
    const todo = list.filter((w) => !running.current.has(w.id));
    if (!todo.length || !may) return;
    if (guest) { void needAccount('GateCape\u2019s server asks each address for you, and that works with a free GateCape account.'); return; }
    for (const w of todo) running.current.add(w.id);
    setBusy(new Set(running.current));
    let stop = false;
    const one = async () => {
      for (let w = todo.shift(); w; w = todo.shift()) {
        try {
          if (w.kind === 'ssh' && w.via) {
            // Through the person's VPN, from this device. A failing VPN says nothing about GateCape's server: the round goes on.
            try { const m = await checkThrough(w as Machine & { via: string }, press, (what) => { if (here.current) setVpnSay(what); }); if (m) take(await mark(w.id, m)); if (press && here.current) setErr(null); }
            catch (e: any) { if (press && here.current) setErr(e.message); }
            finally { if (here.current) setVpnSay(null); }
          } else if (!stop) { take(await mark(w.id, await check(w))); setErr(null); }
        } catch (e: any) {
          stop = true;
          // Asked again by itself after a pause; a press may try at once.
          quietUntil.current = Date.now() + (e instanceof ApiError && e.status === 429 ? 60_000 : 30_000);
          if (here.current) setErr(e.message);
        } finally { running.current.delete(w.id); }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
    if (here.current) setBusy(new Set(running.current));
  }, [may, take]);

  useEffect(() => {
    here.current = true;
    void read().then((k) => { take(k); if (may && !guest) { void watches(k).then((w) => { if (here.current) setWatched(w); }).catch(() => {}); void beats(k).then((b) => { if (here.current) setReports(b); }).catch(() => {}); } });
    void loadBook().then((b) => { if (here.current) setServers(b.servers); }).catch(() => {});
    void loadVpn().then((b) => { if (here.current) setProfiles(b.profiles); }).catch(() => {});
    const tick = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, TICK_MS), awake = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', awake);
    const off = onToolsArrived(() => { void read().then(take); void loadBook().then((b) => { if (here.current) setServers(b.servers); }).catch(() => {}); });
    return () => { here.current = false; off(); clearInterval(tick); document.removeEventListener('visibilitychange', awake); };
  }, [take, may]);

  // What is due: never checked, or longer ago than the person chose. Looked at when the list is read and with every tick.
  useEffect(() => {
    const k = latest.current;
    if (!k || guest || document.hidden || now < quietUntil.current) return;
    const due = k.list.filter((w) => { const m = lastOf(k, w.id); return !m || Math.abs(now / 1000 - m.t) >= k.every * 60; });
    if (due.length) void run(due);
  }, [now, kept?.list, kept?.every, run]);

  const all = () => { if (Date.now() - pressed.current < PRESS_MS || !latest.current) return; pressed.current = Date.now(); quietUntil.current = 0; void run(latest.current.list, true); };
  const save = async (f: Form): Promise<string | null> => {
    const k = latest.current!;
    let w: Watched;
    const id = f.id ?? crypto.randomUUID(), name = f.name.trim().slice(0, 60);
    if (f.kind === 'web') {
      const url = webAddress(f.url);
      if (!url) return 'This is not a web address. Write it like example.org or https://example.org/page.';
      w = { id, kind: 'web', name, url };
    } else if (f.kind === 'api') {
      const url = webAddress(f.url);
      if (!url) return 'This is not an address of an API. Write it like api.example.org/health.';
      const want: Want = {};
      if (f.status.trim()) { const n = Number(f.status); if (!Number.isInteger(n) || n < 100 || n > 599) return 'A status is a number from 100 to 599, such as 200. Leave it empty for any from 200 to 299.'; want.status = n; }
      if (f.ms.trim()) { const n = Number(f.ms); if (!Number.isInteger(n) || n < 50 || n > 10_000) return 'The longest time is a number of milliseconds from 50 to 10000. Leave it empty for no limit.'; want.ms = n; }
      if (f.how === 'text') { if (!f.text || !wantOf({ text: f.text })) return 'Write the text that the answer must hold, 200 characters at most.'; want.text = f.text; }
      if (f.how === 'json') {
        const path = f.path.trim();
        if (!PATH.test(path)) return 'Write the field as its name, or as names with dots between them for a field inside another, such as checks.db.status.';
        if (!wantOf({ path, equals: f.equals })) return 'The value is 200 characters at most.';
        want.path = path; want.equals = f.equals;
      }
      w = { id, kind: 'api', name, url, want };
    } else {
      const s = servers.find((x) => x.id === f.ssh), host = (s ? s.host : f.host.trim().toLowerCase()), port = s ? s.port : Number(f.port);
      if (!/^[a-z0-9_.:-]{1,253}$/i.test(host) || /^[.:-]|\.\./.test(host)) return 'This is not an address of a server. Write its name or its IP address.';
      if (!Number.isInteger(port) || port < 1 || port > 65535) return 'The port is a number from 1 to 65535. SSH usually listens at 22.';
      const via = s ? s.via : f.via || undefined;
      if (via && !profiles.some((p) => p.id === via)) return 'The VPN profile of this server is not on this device. Choose another one, or "Directly".';
      if (via && !isIPv4(host)) return 'A server behind a VPN is reached by its IP address, such as 10.8.0.2: names are not looked up inside the VPN.';
      w = { id, kind: 'ssh', name: name || (s ? serverTitle(s).slice(0, 60) : ''), host, port, ...(s ? { ssh: s.id } : {}), ...(via ? { via } : {}) };
    }
    if (!f.id && k.list.length >= WATCHED_MAX) return `The Monitor watches ${WATCHED_MAX} at most.`;
    const sig = (o: Watched) => JSON.stringify([o.kind, whereOf(o), o.kind === 'api' ? o.want : o.kind === 'ssh' ? o.via ?? 0 : 0]);
    const moved = (o: Watched) => sig(o) !== sig(w);
    take(await change((x) => {
      const i = x.list.findIndex((o) => o.id === id);
      if (i < 0) x.list.push(w); else { if (moved(x.list[i])) { delete x.marks[id]; delete x.inside[id]; } x.list[i] = w; }
    }));
    // The server's watch follows a changed address, and starts again from nothing.
    // What is reached through a VPN the server cannot watch: its watch ends.
    if (watched?.list.has(id)) await (w.kind === 'ssh' && w.via ? watchOff(id) : watchOn(w)).then(() => refresh(), () => {});
    // The label that an alert of a reporting server shows follows a new name.
    if (reports?.list.has(id)) void reload().catch(() => {});
    if (start?.is === 'add' && !f.id) { start.done(id, titleOf(w)); return null; }
    setForm(null); setAt(f.id ? id : null);
    return null;
  };
  const reload = async () => { const k = latest.current; if (k && may && !guest) await beats(k).then((b) => { if (here.current) setReports(b); }); };
  const refresh = async () => { const k = latest.current; if (k && may && !guest) await watches(k).then((w) => { if (here.current) setWatched(w); }); };
  const drop = async (id: string) => {
    // First the server's watch: what is removed here must not go on being asked there.
    if (watched?.list.has(id)) await watchOff(id).catch(() => {});
    if (reports?.list.has(id)) await beatOff(id).catch(() => {});
    take(await change((x) => { x.list = x.list.filter((w) => w.id !== id); })); setAt(null);
    void refresh().catch(() => {}); void reload().catch(() => {});
  };
  const alert = async (w: Watched, on: boolean) => { await (on ? watchOn(w) : watchOff(w.id)); await refresh(); };
  const every = async (n: number) => take(await change((x) => { x.every = n; }));

  const one = kept?.list.find((w) => w.id === at) ?? null;
  const state = !kept ? 'wait' : form ? 'form' : one ? 'one' : kept.list.length ? 'list' : 'empty';
  const back = start && (form ? !form.id : one) ? onClose : form ? () => setForm(null) : one ? () => setAt(null) : null;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal monitor" role="dialog" aria-label="Monitor" data-monitor={state} onClick={(e) => e.stopPropagation()}>
        <header>
          {back && <button className="round flat" name="mon-back" aria-label="Back" title="Back" onClick={back}><Icon d={I.back} /></button>}
          <b>{form ? (form.id ? 'Change' : 'Add to the Monitor') : one ? titleOf(one) : 'Monitor'}</b>
          {state === 'list' && <button className="round flat" name="mon-add" aria-label="Add" title="Add a web site, a server or an API" onClick={() => setForm(blank('web'))}><Icon d={I.plus} /></button>}
          <Full app="monitor" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {!may && kept && <p className="error small" role="alert">{engine.config.checks ? 'On this GateCape server the Monitor is for its administrators.' : 'GateCape\u2019s server cannot check addresses yet: it needs its update. You can add your sites and servers already.'}</p>}
          {err && may && !form && <p className="error small" role="alert" data-monerr>{err}</p>}
          {vpnSay && !form && <p className="small muted" role="status" data-vpnsay>{vpnSay}</p>}
          {state === 'empty' && <Empty onAdd={(kind) => setForm(blank(kind))} />}
          {state === 'list' && kept && <List kept={kept} busy={busy} now={now} may={may} watched={watched} reports={reports} onPick={setAt} onAll={all} onEvery={every} />}
          {state === 'one' && kept && one && <One w={one} kept={kept} busy={busy.has(one.id)} may={may} linked={one.kind === 'ssh' && !!one.ssh && servers.some((s) => s.id === one.ssh)}
            onCheck={() => { quietUntil.current = 0; void run([one], true); }} onEdit={() => setForm(formOf(one, servers))}
            profiles={profiles} watch={watched?.list.get(one.id)} canWatch={may && !!watched} full={!!watched && watched.list.size >= watched.max} onAlert={(on) => alert(one, on)}
            beat={reports?.list.get(one.id)} canBeat={may && !!reports} beatsFull={!!reports && reports.list.size >= reports.max} silentS={reports?.silentS ?? 300} onBeat={reload}
            onDrop={() => void drop(one.id)} onInside={async (got) => take(await change((x) => { if (x.list.some((w) => w.id === one.id)) x.inside[one.id] = { at: Date.now(), got }; }))} />}
          {state === 'form' && form && <Edit form={form} servers={servers} profiles={profiles} onSave={save} />}
        </div>
      </div>
    </div>
  );
}

function Empty({ onAdd }: { onAdd: (kind: Kind) => void }) {
  return <div className="monempty">
    <span className="monsign" aria-hidden="true"><Icon d={<path d="M3 12h4l2.500-6 4 12 2.500-6h5" />} size={34} stroke={1.8} /></span>
    <p><b>See at a glance whether your sites and servers are up.</b></p>
    <p className="muted">For a web site: does it answer, how fast, and how long its certificate is still good. For a Linux server: does it answer, and for one from your SSH client also its load, memory and disks. For the API of a service: does its health address answer as it should.</p>
    <button name="mon-add-web" onClick={() => onAdd('web')}>Add a web site</button>
    <button className="flat" name="mon-add-ssh" onClick={() => onAdd('ssh')}>Add a Linux server</button>
    <button className="flat" name="mon-add-api" onClick={() => onAdd('api')}>Add an API</button>
    <Privacy />
  </div>;
}
const Privacy = () => <p className="small muted">The checks run while this window is open. GateCape’s server asks each address for you, so your site sees a visit from GateCape, and it keeps no list of what you watch: the list and the results are on your devices. For 14 days it keeps a sealed mark of which account had which address checked, to answer complaints about abuse.</p>;

function Ticks({ marks, n }: { marks: Mark[] | undefined; n: number }) {
  const list = (marks ?? []).slice(-n);
  return <span className="monticks" aria-hidden="true">{Array.from({ length: n - list.length }, (_, i) => <i key={`e${i}`} />)}{list.map((m) => <i key={m.t} data-level={m.level} title={`${dateTime(m.t * 1000)}${m.note ? `: ${m.note}` : m.ms !== undefined ? `: ${ms(m.ms)}` : ''}`} />)}</span>;
}

function List({ kept, busy, now, may, watched, reports, onPick, onAll, onEvery }: { kept: Kept; busy: Set<string>; now: number; may: boolean; watched: Watches | null; reports: Beats | null; onPick: (id: string) => void; onAll: () => void; onEvery: (n: number) => void }) {
  const levels = kept.list.map((w) => levelOf(kept, w.id)), bad = levels.filter((l) => l === 'bad').length, warn = levels.filter((l) => l === 'warn').length, none = levels.filter((l) => l === 'none').length;
  const head = bad ? 'bad' : warn ? 'warn' : none === levels.length ? 'none' : 'ok';
  const last = Math.max(0, ...kept.list.map((w) => lastOf(kept, w.id)?.t ?? 0));
  const n = kept.list.length;
  return <>
    <section className="montop" data-level={head} data-montop>
      <span className="monbig">{bad ? `${bad} of ${n} ${bad === 1 ? 'does' : 'do'} not answer` : warn ? `${warn} of ${n} ${warn === 1 ? 'needs' : 'need'} a look` : head === 'none' ? 'Not checked yet' : n === 1 ? 'It answers' : `All ${n} answer`}</span>
      <span className="small">{busy.size ? 'Checking…' : last ? `Checked at ${clock(last * 1000)}${Math.abs(now / 1000 - last) > 86400 ? `, ${new Date(last * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : ''}.` : ''} While this window is open, again every</span>
      <div className="monrowline">
        <div className="seg" role="group" aria-label="How often">{EVERY.map((x) => <button key={x} name={`mon-every-${x}`} className={x === kept.every ? 'on' : ''} aria-pressed={x === kept.every} onClick={() => onEvery(x)}>{x < 60 ? `${x} min` : `${x / 60} h`}</button>)}</div>
        <button className="monnow" name="mon-all" disabled={!may || busy.size > 0} onClick={onAll}><Icon d={S.again} size={18} stroke={2} />Check now</button>
      </div>
    </section>
    <div className="monlist">{kept.list.map((w) => {
      const m = lastOf(kept, w.id), level = m?.level ?? 'none';
      return <button key={w.id} className="monrow" name="mon-row" data-id={w.id} data-level={level} data-busy={busy.has(w.id) || undefined} onClick={() => onPick(w.id)}>
        <span className="mondot" data-level={level} role="img" aria-label={WORD[level]} />
        <span className="grow">
          <span className="rowtitle">{titleOf(w)}<EnvTag kind="check" id={w.id} />{(watched?.list.has(w.id) || reports?.list.has(w.id)) && <span className="monbell" role="img" aria-label="Alerts are on" title="Alerts are on"><Icon d={S.bell} size={14} stroke={2} /></span>}</span>
          <span className="small muted monwhere"><Icon d={w.kind === 'web' ? S.globe : w.kind === 'api' ? S.api : S.box} size={13} stroke={2} />{whereOf(w).replace(/^https:\/\//, '')}</span>
          {m?.note && <span className={`small monnote m${level}`}>{m.note}</span>}
        </span>
        <span className="monside"><span className="small muted">{m?.ms !== undefined ? ms(m.ms) : ''}</span><Ticks marks={kept.marks[w.id]} n={20} /></span>
      </button>;
    })}</div>
    <Privacy />
  </>;
}

/** What an API is asked to be like, in a sentence. */
const wantWords = (w: Want): string => `It is well when it answers with ${w.status ?? 'a status from 200 to 299'}${w.ms ? `, within ${w.ms} ms` : ''}${w.text !== undefined ? `, and the answer holds \u201c${w.text}\u201d` : w.path !== undefined ? `, and in the answer ${w.path} is ${w.equals === '' ? 'empty' : w.equals}` : ''}.`;

function Fact({ k, v, level }: { k: string; v: string; level?: string }) { return <div className="monfact"><span className="small muted">{k}</span><b className={level ? `m${level}` : ''}>{v}</b></div>; }

function One({ w, kept, busy, may, linked, profiles, watch, canWatch, full, onAlert, beat, canBeat, beatsFull, silentS, onBeat, onCheck, onEdit, onDrop, onInside }: { w: Watched; kept: Kept; busy: boolean; may: boolean; linked: boolean; profiles: Profile[]; watch: Watch | undefined; canWatch: boolean; full: boolean; onAlert: (on: boolean) => Promise<void>; beat: Beat | undefined; canBeat: boolean; beatsFull: boolean; silentS: number; onBeat: () => Promise<void>; onCheck: () => void; onEdit: () => void; onDrop: () => void; onInside: (got: Inside) => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const m = lastOf(kept, w.id), level = m?.level ?? 'none', marks = kept.marks[w.id], up = shareUp(marks);
  const times = (marks ?? []).filter((x) => x.ms !== undefined).map((x) => x.ms!), mid = times.length ? [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] : null;
  return <>
    <section className="montop" data-level={level} data-monone>
      <span className="monbig">{busy && !m ? 'Checking…' : w.kind === 'api' && level === 'bad' && m?.status !== undefined ? 'Answers, but not as it should' : WORD[level]}</span>
      <span className="small">{w.kind !== 'ssh' ? <a href={w.url} target="_blank" rel="noopener noreferrer">{whereOf(w)}<Icon d={S.out} size={13} stroke={2} /></a> : `${whereOf(w)}, at its SSH port${w.via ? `, through the VPN ${profiles.find((p) => p.id === w.via)?.name ?? 'that is not on this device'}` : ''}`}{m ? ` \u00b7 checked at ${clock(m.t * 1000)}` : ''}</span>
      {m?.note && <span className="monsay">{m.note}</span>}
    </section>
    {m && <div className="monfacts">
      {m.status !== undefined && <Fact k="Status" v={String(m.status)} level={(w.kind === 'api' ? (w.want.status !== undefined ? m.status !== w.want.status : m.status < 200 || m.status > 299) : m.status >= 400 && m.status !== 401 && m.status !== 403) ? 'bad' : ''} />}
      {m.ms !== undefined && <Fact k="Answer in" v={ms(m.ms)} />}
      {m.days !== undefined && <Fact k="Certificate" v={m.days < 0 ? 'ended' : m.days === 0 ? 'ends today' : `${m.days} ${m.days === 1 ? 'day' : 'days'} left`} level={m.days < 1 ? 'bad' : m.level === 'warn' && /certificate/i.test(m.note ?? '') ? 'warn' : ''} />}
      {mid !== null && times.length > 2 && <Fact k="Usually" v={ms(mid)} />}
      {up !== null && <Fact k={`Of ${marks!.length} checks`} v={`${up}% good`} />}
      {m.hello && <Fact k="Greets as" v={m.hello.replace(/^SSH-[\d.]+-/, '')} />}
    </div>}
    {!!marks?.length && <div className="monhist"><Ticks marks={marks} n={60} /><span className="small muted">{dateTime(marks[Math.max(0, marks.length - 60)].t * 1000)} to {clock(marks.at(-1)!.t * 1000)}</span></div>}
    {w.kind === 'api' && <p className="small muted monwant" data-want>{wantWords(w.want)}</p>}
    {w.kind === 'ssh' && <InsideView w={w} had={kept.inside[w.id]} linked={linked} onGot={onInside} />}
    {w.kind === 'ssh' && w.via
      ? <p className="small muted monvia" data-via>This server is checked from this device, through your VPN, because GateCape’s server cannot reach it and the VPN’s keys stay in your Vault. By itself it is checked only while the VPN is connected; Check now connects it, and the Vault asks you. For alerts while the app is closed, let the server report by itself.</p>
      : <Alerts w={w} watch={watch} can={canWatch} full={full} onAlert={onAlert} />}
    {w.kind === 'ssh' && <Reports w={w} beat={beat} can={canBeat} full={beatsFull} silentS={silentS} onChange={onBeat} />}
    <div className="monacts">
      <button name="mon-check" disabled={!may || busy} onClick={onCheck}>{busy ? 'Checking…' : 'Check now'}</button>
      <button className="flat" name="mon-edit" onClick={onEdit}>Change</button>
      {sure
        ? <button className="flat danger" name="mon-dropyes" onClick={onDrop}>Really remove</button>
        : <button className="flat" name="mon-drop" onClick={() => setSure(true)}>Remove</button>}
    </div>
  </>;
}

/** The switch for alerts while the app is closed. It says what turning it on means before it is turned on: from then on our server keeps this address. */
function Alerts({ w, watch, can, full, onAlert }: { w: Watched; watch: Watch | undefined; can: boolean; full: boolean; onAlert: (on: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const on = !!watch, quiet = on && typeof Notification !== 'undefined' && Notification.permission !== 'granted';
  const set = (next: boolean) => { setBusy(true); setErr(null); onAlert(next).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false)); };
  return <section className="monalert" data-alert={on ? 'on' : 'off'}>
    <label className="monswitch"><input type="checkbox" name="mon-alert" checked={on} disabled={busy || !can || (!on && full)} onChange={(e) => set(e.target.checked)} /><b>Alert me when it stops answering</b></label>
    {on
      ? <p className="small muted">GateCape’s server keeps this address and checks it every 5 minutes, around the clock. Your devices get a notification when it stops answering, when it answers again{w.kind !== 'ssh' ? ', and before its certificate ends' : ''}. Turn this off, and the address is deleted from the server.{watch!.down ? ' Right now the server counts it as not answering.' : ''}</p>
      : <p className="small muted">Also while the app is closed. For that GateCape’s server keeps this address, until you turn this off, and checks it every 5 minutes, around the clock. It asks only what any visitor could ask, and never gets a password or a key.{full ? ' The server watches as many as it does for one account already.' : ''}</p>}
    <p className="small muted">A site that lives on the same server as GateCape cannot be reported when that whole server is down.</p>
    {quiet && <p className="small monfind mwarn" data-quiet>Notifications are off on this device, so an alert will not show here. Turn them on in Settings, Notifications.</p>}
    {err && <p className="error small" role="alert">{err}</p>}
  </section>;
}

/**
 * "This server reports by itself": for a machine that GateCape's server cannot reach, behind a VPN or a firewall.
 * The address is shown once, when it is made; the server keeps only what it needs to know it again.
 */
function Reports({ w, beat, can, full, silentS, onChange }: { w: Watched; beat: Beat | undefined; can: boolean; full: boolean; silentS: number; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const on = !!beat;
  // When the last report came is asked anew each time a server is opened.
  useEffect(() => { if (can) void onChange().catch(() => {}); }, [w.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (f: () => Promise<void>) => { setBusy(true); setErr(null); f().catch((e: Error) => setErr(e.message)).finally(() => setBusy(false)); };
  const make = () => act(async () => { setCopied(false); setLine(cronLine(await beatOn(w))); await onChange(); });
  const off = () => act(async () => { await beatOff(w.id); setLine(null); await onChange(); });
  const copy = () => { void navigator.clipboard?.writeText(line ?? '').then(() => setCopied(true), () => {}); };
  const min = Math.round(silentS / 60);
  return <section className="monalert" data-beat={on ? (beat!.down ? 'down' : beat!.lastAt ? 'on' : 'wait') : 'off'}>
    <label className="monswitch"><input type="checkbox" name="mon-beat" checked={on} disabled={busy || !can || (!on && full)} onChange={(e) => (e.target.checked ? make() : off())} /><b>This server reports by itself</b></label>
    {!on && <p className="small muted">For a server that cannot be reached from the internet, behind a VPN or a firewall. You get one line for its cron; it calls GateCape every minute, and your devices are told when the calls stop for {min} minutes, also while the app is closed. GateCape’s server keeps the name of this entry for the alert and the time of the last call. It sees the address the calls come from, but does not keep it.{full ? ' The server takes reports of as many servers as it does for one account already.' : ''}</p>}
    {on && line && <div className="moncron" data-cron>
      <p className="small">Add this line to the server’s cron (<code>crontab -e</code>). It is shown only now: it holds a secret, and whoever has it can report in this server’s name.</p>
      <pre><code>{line}</code></pre>
      <button type="button" className="flat" name="mon-cron-copy" onClick={copy}>{copied ? 'Copied' : 'Copy the line'}</button>
    </div>}
    {on && <p className="small muted" data-beatsay>{beat!.down ? `No report since ${dateTime((beat!.lastAt ?? beat!.since ?? 0) * 1000)}. It may be down, or cut off from the internet.` : beat!.lastAt ? `Last report at ${clock(beat!.lastAt * 1000)}. Your devices are told when it stops for ${min} minutes.` : 'Waiting for the first report. Nothing is told before the server has reported once.'}</p>}
    {on && !line && <button type="button" className="flat" name="mon-cron-new" disabled={busy} onClick={make}>New address</button>}
    {on && !line && <p className="small muted">The line cannot be shown again. A new address replaces the old one, which then stops working.</p>}
    {err && <p className="error small" role="alert">{err}</p>}
  </section>;
}

function Bar({ label, part, text, level }: { label: string; part: number; text: string; level: string }) {
  return <div className="monbar" data-level={level}><span className="monbarhead"><span>{label}</span><span className="small muted">{text}</span></span><span className="monmeter" role="img" aria-label={`${label}: ${Math.round(part * 100)}%`}><i style={{ '--part': `${Math.min(100, Math.max(1, part * 100))}%` } as CSSProperties} /></span></div>;
}

function InsideView({ w, had, linked, onGot }: { w: Watched & { kind: 'ssh' }; had: { at: number; got: Inside } | undefined; linked: boolean; onGot: (got: Inside) => Promise<void> }) {
  const [say, setSay] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const going = useRef<{ stop: () => void } | null>(null);
  useEffect(() => () => going.current?.stop(), []);
  const go = () => {
    if (going.current || !w.ssh) return;
    setErr(null); setSay('Connecting…');
    const l = (going.current = look(w.ssh, setSay));
    l.done.then(onGot, (e: Error) => { if (going.current === l) setErr(e.message); }).finally(() => { if (going.current === l) { going.current = null; setSay(null); } });
  };
  const i = had?.got, list = i ? findings(i) : [];
  return <section className="moninside" data-inside={say ? 'busy' : i ? worst(i) : 'none'}>
    <h3>Inside the server</h3>
    {!linked && <p className="small muted" data-nolook>To see its load, memory and disks, the Monitor signs in as you do. Add this server to the SSH client, then press Change here and choose it from the list.</p>}
    {linked && !i && !say && <p className="small muted">Signs in through your SSH client and reads the load, the memory and the disks. It changes nothing on the server.</p>}
    {i && <>
      {list.map((f) => <p key={f.text} className={`small monfind m${f.level}`}>{f.text}</p>)}
      {!list.length && <p className="small monfind mok">Nothing to look at: disks, memory and load are fine.</p>}
      <div className="monfacts">
        {i.up !== undefined && <Fact k="Running for" v={since(i.up)} />}
        {i.load && <Fact k={`Load${i.cpus ? `, ${i.cpus} ${i.cpus === 1 ? 'processor' : 'processors'}` : ''}`} v={i.load.map((x) => x.toFixed(2)).join('  ')} level={loadLevel(i) === 'ok' ? '' : loadLevel(i)} />}
        {(i.os || i.kernel) && <Fact k="System" v={i.os || i.kernel!} />}
      </div>
      {i.mem && <Bar label="Memory" part={1 - i.mem.free / i.mem.all} text={`${bytes(i.mem.all - i.mem.free)} of ${bytes(i.mem.all)} in use`} level={memLevel(i.mem)} />}
      {i.swap && i.swap.all - i.swap.free > 0 && <Bar label="Swap" part={1 - i.swap.free / i.swap.all} text={`${bytes(i.swap.all - i.swap.free)} of ${bytes(i.swap.all)} in use`} level="ok" />}
      {i.disks.map((d) => <Bar key={d.at} label={`Disk ${d.at}`} part={d.used / d.size} text={`${bytes(d.size - d.used)} free of ${bytes(d.size)}`} level={diskLevel(d)} />)}
      <p className="small muted">As of {dateTime(had!.at)}.</p>
    </>}
    {say && <p className="small muted" role="status">{say}</p>}
    {err && <p className="error small" role="alert" data-lookerr>{err}</p>}
    {linked && <button className={i ? 'flat' : ''} name="mon-look" disabled={!!say} onClick={go}>{say ? 'Looking…' : i ? 'Look again' : 'Look inside'}</button>}
  </section>;
}

function Edit({ form, servers, profiles, onSave }: { form: Form; servers: Server[]; profiles: Profile[]; onSave: (f: Form) => Promise<string | null> }) {
  const [f, setF] = useState(form);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<Form>) => { setF((o) => ({ ...o, ...x })); setErr(null); };
  const send = async () => { setBusy(true); try { setErr(await onSave(f)); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return <form className="monform" onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
    {!form.id && <div className="seg" role="group" aria-label="What to watch">
      <button type="button" name="mon-kind-web" className={f.kind === 'web' ? 'on' : ''} aria-pressed={f.kind === 'web'} onClick={() => set({ kind: 'web' })}><Icon d={S.globe} size={18} />Web site</button>
      <button type="button" name="mon-kind-ssh" className={f.kind === 'ssh' ? 'on' : ''} aria-pressed={f.kind === 'ssh'} onClick={() => set({ kind: 'ssh' })}><Icon d={S.box} size={18} />Linux server</button>
      <button type="button" name="mon-kind-api" className={f.kind === 'api' ? 'on' : ''} aria-pressed={f.kind === 'api'} onClick={() => set({ kind: 'api' })}><Icon d={S.api} size={18} />API</button>
    </div>}
    {f.kind === 'web' && <>
      <label>Address<input name="mon-url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={600} placeholder="example.org" value={f.url} onChange={(e) => set({ url: e.target.value })} autoFocus /></label>
      <p className="small muted">The page is asked for and its answer is looked at: 200 is fine, an error page is not. Its content is not read. You can give a page of its own for this, such as example.org/health.</p>
    </>}
    {f.kind === 'api' && <>
      <label>Health address<input name="mon-url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={600} placeholder="api.example.org/health" value={f.url} onChange={(e) => set({ url: e.target.value })} autoFocus /></label>
      <div className="monpair">
        <label className="grow">Status it must answer with<input name="mon-status" inputMode="numeric" maxLength={3} placeholder="200 to 299" value={f.status} onChange={(e) => set({ status: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="grow">Longest time, ms<input name="mon-ms" inputMode="numeric" maxLength={5} placeholder="no limit" value={f.ms} onChange={(e) => set({ ms: e.target.value.replace(/\D/g, '') })} /></label>
      </div>
      <label>The answer<select name="mon-how" value={f.how} onChange={(e) => set({ how: e.target.value as Form['how'] })}><option value="none">is not looked into</option><option value="text">must hold a text</option><option value="json">must have a value in its JSON</option></select></label>
      {f.how === 'text' && <label>Text<input name="mon-text" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={200} placeholder="UP" value={f.text} onChange={(e) => set({ text: e.target.value })} /></label>}
      {f.how === 'json' && <div className="monpair">
        <label className="grow">Field<input name="mon-path" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={240} placeholder="status" value={f.path} onChange={(e) => set({ path: e.target.value })} /></label>
        <label className="grow">must be<input name="mon-equals" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={200} placeholder="UP" value={f.equals} onChange={(e) => set({ equals: e.target.value })} /></label>
      </div>}
      <p className="small muted">GateCape’s server asks this address with one GET, as any visitor could: no key and no sign-in is sent, so it is for a health address that is open. {f.how === 'none' ? 'The answer is not read.' : 'The answer is compared on the server and forgotten; only yes or no comes back to you.'} A field inside another is written with dots, such as checks.db.status.</p>
    </>}
    {f.kind === 'ssh' && <>
      {servers.length > 0 && <label>From your SSH client<select name="mon-ssh" value={f.ssh} onChange={(e) => set({ ssh: e.target.value })}><option value="">Another server</option>{servers.map((s) => <option key={s.id} value={s.id}>{serverTitle(s)}</option>)}</select></label>}
      {!f.ssh && <div className="monpair">
        <label className="grow">Address<input name="mon-host" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={253} placeholder="server.example.org" value={f.host} onChange={(e) => set({ host: e.target.value })} autoFocus={!servers.length} /></label>
        <label>SSH port<input name="mon-port" inputMode="numeric" maxLength={5} value={f.port} onChange={(e) => set({ port: e.target.value.replace(/\D/g, '') })} /></label>
      </div>}
      {!f.ssh && (profiles.length > 0 || f.via) && <label>Reach it<select name="mon-via" value={f.via} onChange={(e) => set({ via: e.target.value })}><option value="">Directly (the server is on the internet)</option>{profiles.map((p) => <option key={p.id} value={p.id}>Through the VPN {p.name}</option>)}</select></label>}
      {(f.ssh ? servers.find((x) => x.id === f.ssh)?.via : f.via) && <p className="small muted" data-viahint>Through a VPN the check is made from this device, not by GateCape’s server: the VPN’s keys stay in your Vault. Give the server’s IP address inside the VPN.</p>}
      <p className="small muted">{f.ssh ? 'The Monitor checks that it answers, and on your press signs in as the SSH client does, to read its load, memory and disks.' : 'The Monitor checks that an SSH server answers at this port. It sends nothing to it. To see load, memory and disks, add the server to the SSH client first and choose it here.'}</p>
    </>}
    <label>Name, if you like<input name="mon-name" maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
    {err && <p className="error small" role="alert">{err}</p>}
    <button name="mon-save" disabled={busy}>{form.id ? 'Save' : 'Add'}</button>
  </form>;
}
