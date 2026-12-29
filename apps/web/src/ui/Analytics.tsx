// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { LONG, change, groupName, share, stepName, visits, type Dim, type Only, type Visits, type Who } from '../lib/analytics/visits';
import { fullest, lastDay, village, type Hour } from '../lib/analytics/village';
import { KINDS, attacks, whatName, type Attacks as Refused } from '../lib/analytics/attacks';
import { appName, usedBy, usedDays, type Used, type UsedBy } from '../lib/admin/admin';
import { engine } from '../lib/engine';
import { Full } from './Full';
import { SPANS, Wait, useRead } from './adminKit';
import { UseDays } from './AppUse';
import { I, Icon } from './icons';
import { TOOLS } from './toolList';
import './admin.css';

/**
 * The Analytics app, in Apps, Tools, for the admin only: how people find GateCape, how far they get, what they do and
 * where they leave. Pressing a source, a country and so on shows everything for those visits only. No visit names a
 * person, and nothing can be changed here (the server's visits.ts). Attacks is apart from visits: what the server refused. People is
 * apart from visits too: which apps the accounts open (the server's appuse.ts). Village: how many people were in the 3D village in an hour.
 */
type Tab = 'overview' | 'who' | 'do' | 'visits' | 'people' | 'village' | 'attacks';
const TABS: { id: Tab; label: string }[] = [{ id: 'overview', label: 'Overview' }, { id: 'who', label: 'Visitors' }, { id: 'do', label: 'Actions' }, { id: 'visits', label: 'Visits' }, { id: 'people', label: 'People' }, { id: 'village', label: 'Village' }, { id: 'attacks', label: 'Attacks' }];
const tools: Record<string, string> = Object.fromEntries(TOOLS.map((t) => [t.id, t.name]));
const WHO: { id: Who; label: string }[] = [{ id: 'new', label: 'Newcomers' }, { id: 'members', label: 'Members' }, { id: 'all', label: 'All' }];
const DIMS: { id: Dim; label: string }[] = [{ id: 'source', label: 'From where' }, { id: 'landing', label: 'First page' }, { id: 'country', label: 'Country' }, { id: 'device', label: 'Device' }, { id: 'lang', label: 'Language' }, { id: 'campaign', label: 'Campaign' }];
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString([], { day: 'numeric', month: 'short' });
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** A bar for each day or hour; the one under the finger is told in words above them. */
function Bars({ bars, title }: { bars: { at: string; n: number; more?: string }[]; title: (most: number) => string }) {
  const most = Math.max(1, ...bars.map((b) => b.n));
  const [at, setAt] = useState<number | null>(null);
  const words = (b: { at: string; n: number; more?: string }) => `${b.at}: ${b.more ?? b.n.toLocaleString()}`;
  return (
    <figure className="advdays" data-vdays={bars.length}>
      <figcaption className="small muted" aria-live="polite">{at !== null && bars[at] ? words(bars[at]) : title(most)}</figcaption>
      <div className="advbars" onPointerLeave={() => setAt(null)}>
        {bars.map((b, i) => (
          <button key={b.at} type="button" className={at === i ? 'on' : ''} aria-label={words(b)} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)}>
            <i style={{ height: `${(100 * b.n) / most}%` }} />
          </button>
        ))}
      </div>
      <div className="advaxis small muted" aria-hidden="true"><span>{bars[0].at}</span><span>{bars[bars.length - 1].at}</span></div>
    </figure>
  );
}

function Row({ name, value, of, side, children, ...rest }: { name: string; value: number; of: number; side: string; children?: string }) {
  return (
    <div className="adrow still" {...rest}>
      <span className="grow">
        <span className="adname"><b>{name}</b></span>
        <span className="adbarline" aria-hidden="true"><i style={{ width: `${of ? (100 * value) / of : 0}%` }} /></span>
        {children && <span className="small muted">{children}</span>}
      </span>
      <span className="adside"><b>{value.toLocaleString()}</b><span className="small muted">{side}</span></span>
    </div>
  );
}

function Pages({ days, tab }: { days: number; tab: Tab }) {
  const [who, setWho] = useState<Who>('new');
  const [dim, setDim] = useState<Dim>('source');
  const [only, setOnly] = useState<Only | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { v, error } = useRead(() => visits(days, who, only), [days, who, only]);
  // Where People is on, a visit ends with the sign-in, so there are none of members.
  const head = (
    <>
      {(!v?.on || v.members) && <div className="seg adtabs">{WHO.map((w) => <button key={w.id} name={`an-who-${w.id}`} className={who === w.id ? 'on' : ''} onClick={() => setWho(w.id)}>{w.label}</button>)}</div>}
      {only && <button className="advonly" name="an-only-off" onClick={() => setOnly(null)}>Only {groupName(only.by, only.is)} <span aria-hidden="true">×</span><span className="advhide">, show all again</span></button>}
    </>
  );
  if (!v) return <>{head}<Wait error={error} /></>;
  if (!v.on) return <p className="small muted" data-visits-off>Visits are not noted on this server yet. It is switched on at the server: server-setup.sh visits on.</p>;
  const s = v.sums, a = v.accounts;
  if (!s.visits) return <>{head}<p className="muted" data-visits="0">No visit in this time.</p></>;
  const delta = (k: 'visits' | 'visitors') => { const c = change(s[k], v.before?.[k]); return c && ` (${c} on the ${days === 1 ? 'day' : `${days} days`} before)`; };
  const path: [string, string, number][] = [
    ['came', 'Came', s.visits], ['further', 'Did something after the first page', s.further], ['opened', 'Opened a game or an app', s.opened],
    ['played', 'Played', s.played], ['login', 'Got to the sign-in', s.login], ...(who === 'members' ? [] : [['signup', 'Made an account', s.signup] as [string, string, number]]),
  ];
  return (
    <>
      {head}
      {tab === 'overview' && <>
      <div className="adsums" data-visits={s.visits}>
        <div className="adsum" data-sum="now"><b>{v.now}</b><span className="small muted">here now, in the last 5 minutes</span></div>
        <div className="adsum" data-sum="visitors"><b>{s.visitors}</b><span className="small muted">{days === 1 ? 'visitors' : 'visitors, counted per day'}{delta('visitors')}</span></div>
        <div className="adsum" data-sum="visits"><b>{s.visits}</b><span className="small muted">visits{delta('visits')}</span></div>
        <div className="adsum" data-sum="long"><b className="advlong">{LONG[s.long]}</b><span className="small muted">a typical visit</span></div>
        <div className="adsum" data-sum="signup"><b>{a.made}</b><span className="small muted">new accounts, all together</span></div>
      </div>
      {days > 1 && <Bars bars={v.perDay.map((d) => ({ at: day(d.day), n: d.visits, more: `${many(d.visits, 'visit', 'visits')}, ${many(d.signup, 'new account', 'new accounts')}` }))} title={(most) => `Visits per day, up to ${most}`} />}

      <h3>How far they get</h3>
      <div className="adlist">{path.map(([id, name, n]) => <Row key={id} name={name} value={n} of={s.visits} side={id === 'came' ? '' : share(n, s.visits)} data-far={id} />)}</div>

      {!only && a.made > 0 && <><h3>New accounts of these days</h3>
        <div className="adlist">
          <Row name="Made an account" value={a.made} of={a.made} side="" data-acc="made" />
          <Row name="Have a chat with somebody" value={a.chat} of={a.made} side={share(a.chat, a.made)} data-acc="chat" />
          <Row name="Were here again a day later or more" value={a.back} of={a.old} side={a.old ? `${share(a.back, a.old)} of ${a.old}` : 'too early'} data-acc="back" />
        </div></>}

      </>}
      {tab === 'who' && <>
      <div className="adspans">{DIMS.map((d) => <button key={d.id} name={`an-dim-${d.id}`} className={dim === d.id ? 'on' : ''} onClick={() => setDim(d.id)}>{d.label}</button>)}</div>
      <div className="adlist">
        {v.groups[dim].map((g) => (
          <button key={g.name} className="adrow" name="an-group" data-group={g.name} title="Show only these visits" onClick={() => { setOpen(null); setOnly({ by: dim, is: g.name }); }}>
            <span className="grow">
              <span className="adname"><b>{groupName(dim, g.name)}</b></span>
              <span className="adbarline" aria-hidden="true"><i style={{ width: `${(100 * g.visits) / v.groups[dim][0].visits}%` }} /></span>
              <span className="small muted">{share(g.further, g.visits)} went on · {share(g.played, g.visits)} played{who === 'members' ? '' : ` · ${many(g.signup, 'new account', 'new accounts')}`}</span>
            </span>
            <span className="adside"><b>{g.visits}</b></span>
          </button>
        ))}
      </div>

      </>}
      {tab === 'do' && (v.pages.length + v.used.length ? <>
      {v.pages.length > 0 && <><h3>Pages they see</h3>
        <div className="adlist">{v.pages.map((x) => <Row key={x.name} name={groupName('landing', x.name)} value={x.visits} of={v.pages[0].visits} side={share(x.visits, s.visits)} data-vpage={x.name} />)}</div></>}
      {v.last.length > 0 && <><h3>The last thing before they left</h3>
        <div className="adlist">{v.last.map((l) => <Row key={`${l.kind} ${l.name}`} name={stepName(l.kind, l.name, tools)} value={l.visits} of={v.last[0].visits} side={share(l.visits, s.visits)} data-last={`${l.kind} ${l.name}`} />)}</div></>}

      {v.apps.length > 0 && <><h3>What visitors open</h3>
        <div className="adlist">{v.apps.map((x) => <Row key={x.app} name={stepName('open', x.app, tools).slice(7)} value={x.opened} of={Math.max(...v.apps.map((y) => y.opened))} side="" data-vapp={x.app}>{x.app.startsWith('g:') ? `played in ${many(x.played, 'visit', 'visits')}` : ''}</Row>)}</div></>}

        {(who !== 'new' || !v.members) && v.used.length > 0 && <><h3>Opened by people with an account, times</h3>
          <div className="adlist">{v.used.map((x) => <Row key={x.app} name={stepName('open', x.app, tools).slice(7)} value={x.opened} of={v.used[0].opened} side="" data-vused={x.app}>{x.played ? `${x.played} times played alone` : ''}</Row>)}</div></>}
      </> : <p className="muted">Nothing yet.</p>)}
      {tab === 'visits' && <>
      <div className="adlist" data-recent={v.recent.length}>
        {v.recent.map((x) => (
          <div key={x.id} className="advvisit">
            <button className="adrow" name="an-visit" data-visit={x.id} aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>
              <span className="grow">
                <span className="adname"><b>{x.source}</b>{x.campaign && <span className="adtag">{x.campaign}</span>}{x.signup && <span className="adtag">New account</span>}{x.member && <span className="adtag">Has an account</span>}{x.played && <span className="adtag">Played</span>}</span>
                <span className="small muted">{[x.country && groupName('country', x.country), x.device, many(x.steps.length, 'step', 'steps'), LONG[x.long]].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="adside small muted">{day(x.day)}</span>
            </button>
            {open === x.id && <ol className="advsteps small">{x.steps.map(([kind, name], i) => <li key={i}>{stepName(kind, name, tools)}</li>)}{x.member || x.signup ? <li className="muted">What is opened after the sign-in is only counted for everybody together.</li> : null}</ol>}
          </div>
        ))}
      </div>
      <p className="small muted">With no name, account, address or time of day; within a day the order is by chance. A visitor is recognised for one day only, so somebody who comes back tomorrow counts anew. Browsers that ask not to be tracked are not counted, nor is your own messenger.</p>
      </>}
    </>
  );
}

function Attacks({ days }: { days: number }) {
  const { v, error } = useRead<Refused>(() => attacks(days), [days]);
  if (!v) return <Wait error={error} />;
  const sum = (kind: string) => v.list.filter((x) => x.kind === kind && x.what !== 'Bans').reduce((n, x) => n + x.n, 0);
  const bans = v.list.find((x) => x.kind === 'ssh' && x.what === 'Bans')?.n ?? 0;
  const time = (iso: string) => (v.step === 'hour' ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : day(iso.slice(0, 10)));
  return (
    <>
      <div className="adsums" data-attacks={v.series.reduce((n, x) => n + x.n, 0)}>
        <div className="adsum" data-sum="today"><b>{v.today.toLocaleString()}</b><span className="small muted">refused today, so far</span></div>
        <div className="adsum" data-sum="usual"><b>{v.usual.toLocaleString()}</b><span className="small muted">on a usual day, last week</span></div>
        <div className="adsum" data-sum="bans"><b>{v.host === null ? '–' : bans.toLocaleString()}</b><span className="small muted">addresses shut out at the SSH port</span></div>
      </div>
      <Bars bars={v.series.map((x) => ({ at: time(x.at), n: x.n, more: `${x.n.toLocaleString()} refused` }))} title={(most) => `Refused per ${v.step}, up to ${most.toLocaleString()}`} />
      {KINDS.filter((k) => v.list.some((x) => x.kind === k.id)).map((k) => (
        <section key={k.id} className="advkind" data-kind={k.id}>
          <h3>{k.name}</h3>
          <p className="small muted">{k.about}</p>
          <div className="adlist">{v.list.filter((x) => x.kind === k.id).map((x) => <Row key={x.what} name={whatName(k.id, x.what)} value={x.n} of={Math.max(sum(k.id), x.n)} side="" data-what={x.what} />)}</div>
        </section>
      ))}
      {!v.list.length && <p className="muted">Nothing was refused in this time.</p>}
      <h3>Addresses</h3>
      {v.addresses === null ? <p className="small muted" data-addresses="off">Not kept on this server. It is switched on at the server: server-setup.sh attackers on. Then an address with 50 refused sign-ins or searches in an hour is kept for 14 days.</p>
        : v.addresses.length ? <>
          <div className="adlist" data-addresses={v.addresses.length}>{v.addresses.map((x) => <Row key={x.address} name={x.address} value={x.n} of={v.addresses![0].n} side={day(x.last)}>{[x.signin && 'refused sign-ins', x.scan && 'searches for holes'].filter(Boolean).join(', ')}</Row>)}</div>
          <p className="small muted">One address may be shared by many people. Kept for 14 days.</p></>
        : <p className="small muted" data-addresses="0">No address stood out in the last 14 days.</p>}
      {v.host === null && <p className="small muted">The SSH port and the web sites are not counted on this server. server-setup.sh apply installs that.</p>}
      <p className="small muted">Only numbers: what was typed or asked for is not kept. Nothing is blocked from here; the limits, the firewall and the SSH guard do that by themselves.</p>
    </>
  );
}

function PeopleUse({ days }: { days: number }) {
  const { v, error } = useRead<UsedBy>(() => usedBy(days), [days]);
  const [who, setWho] = useState<Used | null>(null);
  if (!engine.config.appUse) return <p className="small muted" data-use-off>Who opens which app is not noted on this server yet. It is switched on at the server: server-setup.sh appuse on.</p>;
  if (who) return <><button className="advonly" name="an-person-off" onClick={() => setWho(null)}><span aria-hidden="true">‹</span> All people</button><h3>{who.name}{who.username && <span className="muted"> @{who.username}</span>}</h3><OnePerson days={days} user={who.id} /></>;
  if (!v) return <Wait error={error} />;
  return (
    <>
      <div className="adsums" data-people-use={v.people.length}>
        <div className="adsum" data-sum="use-people"><b>{v.people.length}</b><span className="small muted">{v.people.length === 1 ? 'person' : 'people'} opened an app</span></div>
        <div className="adsum" data-sum="use-off"><b>{v.off}</b><span className="small muted">switched this off</span></div>
      </div>
      {v.people.length ? <div className="adlist">{v.people.map((p) => (
        <button key={p.id} className="adrow" name="an-person" data-use-person={p.id} onClick={() => setWho(p)}>
          <span className="grow">
            <span className="adname"><b>{p.name}</b>{p.username && <span className="muted"> @{p.username}</span>}</span>
            <span className="small muted">{p.top.map((a) => appName(a, tools).name).join(', ')}</span>
          </span>
          <span className="adside"><b>{many(p.opens, 'opening', 'openings')}</b><span className="small muted">{days > 1 ? `${many(p.here, 'day', 'days')}, last ` : ''}{day(p.last)}</span></span>
        </button>))}</div> : <p className="muted">Nobody opened an app in this time.</p>}
      <p className="small muted">Only which app and when, never what is in it. Of games and rooms for several people only the day is kept. 90 days. Not of people who switched it off in Settings, or whose browser asks not to be tracked.</p>
    </>
  );
}
function OnePerson({ days, user }: { days: number; user: string }) {
  const { v, error } = useRead(() => usedDays(days, user), [days, user]);
  return v ? <UseDays days={v.days} /> : <Wait error={error} />;
}

function VillageHours({ days }: { days: number }) {
  const { v, error } = useRead(() => village(days), [days]);
  if (!v) return <Wait error={error} />;
  const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), date = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const n = (h: Hour) => h.guests + h.users, words = (h: Hour) => `${many(h.guests, 'visitor', 'visitors')}, ${h.users} with an account`;
  const top = v.hours.reduce<Hour | null>((a, h) => (!a || n(h) > n(a) ? h : a), null), bars = days === 1 ? lastDay(v.hours) : fullest(v.hours, days);
  return (
    <>
      <div className="adsums" data-village={v.hours.reduce((k, h) => k + n(h), 0)}>
        <div className="adsum" data-sum="village-now"><b>{v.now.guests + v.now.users}</b><span className="small muted">in the village now: {words(v.now as Hour)}</span></div>
        <div className="adsum" data-sum="village-top"><b>{top ? n(top) : 0}</b><span className="small muted">{top ? `in the fullest hour: ${date(top.at)}, ${clock(top.at)}` : 'nobody in this time'}</span></div>
      </div>
      {v.hours.length > 0 && <Bars bars={bars.map((h) => ({ at: days === 1 ? clock(h.at) : date(h.at), n: n(h), more: n(h) ? `${days === 1 ? '' : `${clock(h.at)}, `}${words(h)}` : 'nobody' }))} title={(most) => (days === 1 ? `People per hour, up to ${most}` : `The fullest hour of each day, up to ${most} people`)} />}
      <p className="small muted">Only two numbers for each hour: visitors with no account, and people with one. Somebody who stays for three hours counts in each of them; a visitor who opens the page anew counts again. 90 days.</p>
    </>
  );
}

export default function Analytics({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [days, setDays] = useState(7);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal admin" role="dialog" aria-label="Analytics" data-analytics={tab} onClick={(e) => e.stopPropagation()}>
        <header><b>Analytics</b><Full app="analytics" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="seg adtabs">{TABS.map((t) => <button key={t.id} name={`an-tab-${t.id}`} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
          <div className="adspans">{SPANS.map((x) => <button key={x.days} name={`an-span-${x.days}`} className={days === x.days ? 'on' : ''} onClick={() => setDays(x.days)}>{x.label}</button>)}</div>
          {tab === 'attacks' ? <Attacks days={days} /> : tab === 'people' ? <PeopleUse days={days} /> : tab === 'village' ? <VillageHours days={days} /> : <Pages days={days} tab={tab} />}
        </div>
      </div>
    </div>
  );
}
