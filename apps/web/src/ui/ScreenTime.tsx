// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { allScreenTime, duration, lastDays, myScreenTime, type MyScreenTime, type PersonScreenTime } from '../lib/screentime';

const dayName = (day: string, i: number) => (i === 0 ? 'Today' : i === 1 ? 'Yesterday' : new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }));

/** Settings, Screen Time: my own time, today and the days before. */
export function ScreenTime() {
  const [t, setT] = useState<MyScreenTime | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { myScreenTime().then(setT).catch((e) => setError(e.message)); }, []);
  if (!t) return <p className="muted pad">{error || 'Loading…'}</p>;
  const of = new Map(t.days.map((d) => [d.day, d.ms]));
  const sum = (n: number) => lastDays(t.today, n).reduce((a, d) => a + (of.get(d) ?? 0), 0);
  const week = lastDays(t.today, 7);
  const most = Math.max(1, ...week.map((d) => of.get(d) ?? 0));
  return (
    <div className="screentime">
      <div className="group pad">
        <div className="muted small">Today</div>
        <div className="stbig" data-today={of.get(t.today) ?? 0}>{duration(of.get(t.today) ?? 0)}</div>
      </div>
      <h5 className="grouptitle">Last 7 days</h5>
      <div className="group pad">
        {week.map((d, i) => (
          <div className="stday" key={d}>
            <span>{dayName(d, i)}</span>
            <span className="stbar" aria-hidden="true"><i style={{ width: `${(100 * (of.get(d) ?? 0)) / most}%` }} /></span>
            <span className="stval">{duration(of.get(d) ?? 0)}</span>
          </div>
        ))}
      </div>
      <div className="group pad">
        <div className="stsum"><span>Last 7 days</span><b>{duration(sum(7))}</b></div>
        <div className="stsum"><span>Last 30 days</span><b>{duration(sum(30))}</b></div>
        <div className="stsum"><span>Last 90 days</span><b>{duration(sum(90))}</b></div>
      </div>
      <p className="groupnote">Time with CapeTown open in front of you and in use, on all your devices together. Two devices at once count once.</p>
    </div>
  );
}

const SPANS = [{ days: 1, label: 'Today' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];

/** Settings, Moderation, Screen time (admin): everyone, the longest first. */
export function AllScreenTime() {
  const [days, setDays] = useState(7);
  const [list, setList] = useState<PersonScreenTime[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    allScreenTime(days).then((l) => { if (on) { setList(l); setError(''); } }).catch((e) => { if (on) setError(e.message); });
    return () => { on = false; };
  }, [days]);
  return (
    <div className="screentime">
      <div className="modtabs">
        {SPANS.map((s) => <button key={s.days} name={`span-${s.days}`} className={days === s.days ? 'on' : ''} onClick={() => setDays(s.days)}>{s.label}</button>)}
      </div>
      {error && <p className="error pad">{error}</p>}
      {!list ? !error && <p className="muted pad">Loading…</p> : list.length === 0 ? <p className="muted pad">Nothing recorded yet.</p> : (
        <div className="group pad" data-people={list.length}>
          {list.map((p) => (
            <div className="stsum" key={p.id} data-person={p.id}>
              <span className="grow"><b>{p.name}</b>{p.username ? <span className="muted"> @{p.username}</span> : null}{days > 1 && <span className="muted small"> · {p.days} {p.days === 1 ? 'day' : 'days'}</span>}</span>
              <b>{duration(p.ms)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
