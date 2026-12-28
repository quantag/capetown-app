// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '../lib/api';
import { ago, appName, apps as readApps, people as readPeople, use as readUse, type AppsState, type People, type Person, type Use } from '../lib/admin/admin';
import { duration } from '../lib/screentime';
import { dateTime } from '../lib/time';
import { Backend } from './Backend';
import { I, Icon } from './icons';
import { TOOLS } from './toolList';
import './admin.css';

/**
 * The Admin app, in Apps, Tools, for the admin only: the servers right now (the Backend page of Settings), the
 * accounts, the apps, and who uses which app and when. It only shows: nothing here changes an account or a server.
 * The server answers an admin whose passkey was used in the last minutes, and nobody else.
 */
type Tab = 'servers' | 'people' | 'apps' | 'activity';
const TABS: { id: Tab; label: string }[] = [{ id: 'servers', label: 'Servers' }, { id: 'people', label: 'People' }, { id: 'apps', label: 'Apps' }, { id: 'activity', label: 'Activity' }];
const SPANS = [{ days: 1, label: 'Today' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];
const TOOL_NAMES: Record<string, string> = Object.fromEntries(TOOLS.map((t) => [t.id, t.name]));
const nameOf = (app: string) => appName(app, TOOL_NAMES);
const times = (n: number) => `${n} ${n === 1 ? 'time' : 'times'}`;
const say = (e: unknown) => (e instanceof ApiError && e.status === 404 ? 'This is for the admin, with a passkey on the account.' : e instanceof Error ? e.message : 'It did not work.');
const OFF = 'Who opens which app is not noted on this server yet. It is switched on at the server: server-setup.sh appuse on.';

/** Reads again when what it depends on changes; the first read may ask for the passkey. */
function useRead<T>(read: () => Promise<T>, deps: unknown[]): { v: T | null; error: string } {
  const [v, setV] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    setV(null); setError('');
    read().then((x) => { if (on) setV(x); }).catch((e) => { if (on) setError(say(e)); });
    return () => { on = false; };
  }, deps);
  return { v, error };
}

const Wait = ({ error }: { error: string }) => <p className={error ? 'error' : 'muted'} role={error ? 'alert' : undefined}>{error || 'Loading…'}</p>;
const Who = ({ p }: { p: { name: string; username: string | null } }) => <><b>{p.name}</b>{p.username ? <span className="muted"> @{p.username}</span> : null}</>;

function Sum({ label, value, name }: { label: string; value: number; name: string }) {
  return <div className="adsum" data-sum={name}><b>{value}</b><span className="small muted">{label}</span></div>;
}

function PeopleTab({ days, onPerson }: { days: number; onPerson: (p: Person) => void }) {
  const { v, error } = useRead<People>(() => readPeople(days), [days]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'seen' | 'use' | 'new'>('seen');
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = (v?.people ?? []).filter((p) => !t || p.name.toLowerCase().includes(t) || (p.username ?? '').toLowerCase().includes(t));
    if (sort === 'use') l.sort((a, b) => (b.opens ?? 0) - (a.opens ?? 0) || (b.ms ?? 0) - (a.ms ?? 0));
    if (sort === 'new') l.sort((a, b) => Date.parse(b.joined ?? '') - Date.parse(a.joined ?? ''));
    return l;
  }, [v, q, sort]);
  if (!v) return <Wait error={error} />;
  const s = v.sums;
  return (
    <>
      <div className="adsums">
        <Sum name="accounts" label="accounts" value={s.accounts} />
        <Sum name="active1" label="here in the last day" value={s.active1} />
        <Sum name="active7" label="in 7 days" value={s.active7} />
        <Sum name="active30" label="in 30 days" value={s.active30} />
        <Sum name="new7" label="new in 7 days" value={s.new7} />
        <Sum name="devices" label="devices" value={s.devices} />
      </div>
      <div className="adbar">
        <input name="ad-find" placeholder="Find by name" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {([['seen', 'Last here'], ['use', 'Most use'], ['new', 'Newest']] as const).map(([id, label]) => <button key={id} name={`ad-sort-${id}`} className={sort === id ? 'on' : ''} onClick={() => setSort(id)}>{label}</button>)}
        </div>
      </div>
      <div className="adlist" data-people={list.length}>
        {list.map((p) => (
          <button key={p.id} className="adrow" name="ad-person" data-person={p.id} onClick={() => onPerson(p)}>
            <span className="grow">
              <span className="adname"><Who p={p} />{p.role !== 'user' && <span className="adtag">{p.role === 'admin' ? 'Admin' : 'Moderator'}</span>}{p.official && <span className="adtag">Support</span>}{p.suspended && <span className="adtag bad">Suspended</span>}</span>
              <span className="small muted">{p.seen ? `Here ${ago(p.seen, v.at)}` : 'No device yet'} · {p.devices} {p.devices === 1 ? 'device' : 'devices'}{p.joined ? ` · joined ${new Date(p.joined).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span>
            </span>
            <span className="adside small">
              {v.screenTime && <span data-ms={p.ms ?? 0}>{duration(p.ms ?? 0)}</span>}
              {v.appUse && <span className="muted" data-opens={p.opens ?? 0}>{p.opens ? `${p.apps} ${p.apps === 1 ? 'app' : 'apps'}, ${times(p.opens)}` : 'no apps'}</span>}
            </span>
          </button>
        ))}
        {list.length === 0 && <p className="muted adnone">Nobody by that name.</p>}
      </div>
      {s.accounts > v.people.length && <p className="small muted">The {v.people.length} accounts that were here last are shown.</p>}
      {!v.appUse && <p className="small muted" data-use-off>{OFF}</p>}
    </>
  );
}

function AppsTab({ days, onApp }: { days: number; onApp: (app: string) => void }) {
  const { v, error } = useRead<AppsState>(() => readApps(days), [days]);
  if (!v) return <Wait error={error} />;
  const most = Math.max(1, ...v.apps.map((a) => a.opens));
  const plays = Object.entries(v.plays).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const mostPlays = Math.max(1, ...plays.map(([, n]) => n));
  return (
    <>
      {v.appUse ? (
        <>
          <h3>Opened by people with an account</h3>
          {v.apps.length === 0 ? <p className="muted">Nothing was opened in this time.</p> : (
            <div className="adlist" data-apps={v.apps.length}>
              {v.apps.map((a) => {
                const n = nameOf(a.app);
                return (
                  <button key={a.app} className="adrow" name="ad-app" data-app={a.app} onClick={() => onApp(a.app)}>
                    <span className="grow">
                      <span className="adname"><b>{n.name}</b><span className="adtag">{n.kind}</span></span>
                      <span className="adbarline" aria-hidden="true"><i style={{ width: `${(100 * a.opens) / most}%` }} /></span>
                      <span className="small muted">{a.people} {a.people === 1 ? 'person' : 'people'} · last {ago(a.lastAt, v.at)}</span>
                    </span>
                    <span className="adside"><b>{a.opens}</b></span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : <p className="small muted" data-use-off>{OFF}</p>}
      <h3>Games played, by everybody since the count began</h3>
      {plays.length === 0 ? <p className="muted">No game was counted yet.</p> : (
        <div className="adlist" data-plays={plays.length}>
          {plays.map(([g, n]) => (
            <div key={g} className="adrow still" data-play={g}>
              <span className="grow">
                <span className="adname"><b>{nameOf(`g:${g}`).name}</b></span>
                <span className="adbarline" aria-hidden="true"><i style={{ width: `${(100 * n) / mostPlays}%` }} /></span>
              </span>
              <span className="adside"><b>{n}</b></span>
            </div>
          ))}
        </div>
      )}
      <p className="small muted">The games' own counter also counts visitors of gatecape.com, with no name.</p>
    </>
  );
}

/** Who uses what and when: everybody's latest, one person's apps, or one app's people. */
function UseList({ days, user, app }: { days: number; user?: string; app?: string }) {
  const { v, error } = useRead<Use>(() => readUse(days, { user, app }), [days, user, app]);
  if (!v) return <Wait error={error} />;
  if (!v.appUse) return <p className="small muted" data-use-off>{OFF}</p>;
  if (v.rows.length === 0) return <p className="muted" data-use="0">Nothing was opened in this time.</p>;
  return (
    <div className="adlist" data-use={v.rows.length}>
      {v.rows.map((r) => {
        const n = nameOf(r.app);
        return (
          <div key={`${r.id} ${r.app}`} className="adrow still" data-use-row={r.app}>
            <span className="grow">
              <span className="adname">{user ? <b>{n.name}</b> : app ? <Who p={r} /> : <><Who p={r} /><span className="muted"> · </span><b>{n.name}</b></>}{!app && <span className="adtag">{n.kind}</span>}</span>
              <span className="small muted">{times(r.opens)}{days > 1 ? ` on ${r.days} ${r.days === 1 ? 'day' : 'days'}` : ''} · last {r.lastAt ? dateTime(r.lastAt) : ''}</span>
            </span>
            <span className="adside small muted">{ago(r.lastAt, v.at)}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function Admin({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('servers');
  const [days, setDays] = useState(7);
  const [person, setPerson] = useState<Person | null>(null);
  const [app, setApp] = useState<string | null>(null);
  const back = person ? () => setPerson(null) : app ? () => setApp(null) : null;
  const pick = (t: Tab) => { setPerson(null); setApp(null); setTab(t); };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal admin" role="dialog" aria-label="Admin" data-admin={person ? 'person' : app ? 'app' : tab} onClick={(e) => e.stopPropagation()}>
        <header>
          {back && <button className="round flat" name="ad-back" aria-label="Back" title="Back" onClick={back}><Icon d={I.back} /></button>}
          <b>{person ? person.name : app ? nameOf(app).name : 'Admin'}</b>
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {!back && <div className="seg adtabs">{TABS.map((t) => <button key={t.id} name={`ad-tab-${t.id}`} className={tab === t.id ? 'on' : ''} onClick={() => pick(t.id)}>{t.label}</button>)}</div>}
          {(back || tab !== 'servers') && <div className="adspans">{SPANS.map((s) => <button key={s.days} name={`ad-span-${s.days}`} className={days === s.days ? 'on' : ''} onClick={() => setDays(s.days)}>{s.label}</button>)}</div>}
          {person ? (
            <>
              <p className="small muted" data-person-head>{person.username ? `@${person.username} · ` : ''}{person.seen ? `here ${ago(person.seen, Date.now())}` : 'no device yet'} · {person.devices} {person.devices === 1 ? 'device' : 'devices'}{person.joined ? ` · joined ${dateTime(person.joined)}` : ''}</p>
              <UseList days={days} user={person.id} />
            </>
          ) : app ? <UseList days={days} app={app} />
            : tab === 'servers' ? <Backend />
            : tab === 'people' ? <PeopleTab days={days} onPerson={setPerson} />
            : tab === 'apps' ? <AppsTab days={days} onApp={setApp} />
            : <UseList days={days} />}
          <p className="small muted adfoot">This app only shows. Nothing here changes an account or a server.</p>
        </div>
      </div>
    </div>
  );
}
