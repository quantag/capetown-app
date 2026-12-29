// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { onToolsArrived } from '../lib/tools/changed';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ahead, days, feels, from, local, nowStep, rain, sky, sun, temp, uv, wind, zoneOf, type Day, type Sky, type Step, type TempUnit, type WindUnit } from '../lib/weather/forecast';
import { places, whereIs, type Place, type Places } from '../lib/weather/places';
import { PLACES_MAX, ask, keyOf, read, write, type Kept } from '../lib/weather/store';
import { H24 } from '../lib/time';
import { Full } from './Full';
import { Sign } from './WeatherSign';
import { I, Icon } from './icons';
import './weather.css';

/**
 * The weather, a tool in Apps: now, the next hours and the days ahead for towns that the person picks. A town is looked
 * for on the device (lib/weather/places.ts), also the one next to where the person is; our server gets only the
 * town, without an account, and asks MET Norway for it.
 *
 * It is the same with an account and on the public page. There the browser may not ask where somebody is
 * (Permissions-Policy of gatecape.com), so `guest` leaves that button out.
 */
const FRESH_MS = 15 * 60_000, TICK_MS = 60_000;
/** A town further away than this says little about the weather here. */
const NEAR_KM = 60;
const S = {
  pin: <><path d="M12 21.500c4.500-5 7-8.500 7-12a7 7 0 0 0-14 0c0 3.500 2.500 7 7 12z" /><circle cx="12" cy="9.500" r="2.500" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  drop: <path d="M12 3.500c3.500 4.500 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2.500-6.500 6-11z" />,
  wind: <path d="M3 9h11a2.700 2.700 0 1 0-2.600-3.500M3 13.500h15a2.700 2.700 0 1 1-2.600 3.500M3 18h7" />,
  gauge: <><path d="M4.500 17.500a9 9 0 1 1 15 0" /><path d="M12 14l3.500-5" /></>,
  rise: <path d="M3 19.500h18M7 15.500a5 5 0 0 1 10 0M12 8V3M9 5.500l3-2.500 3 2.500M4 11l1.500 1M20 11l-1.500 1" />,
};
const at = (t: number, zone: string) => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: zone, ...H24 });
const dayName = (date: string, today: string, how: 'short' | 'long') => (date === today ? 'Today' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en', { weekday: how, timeZone: 'UTC' }));

export default function Weather({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [day, setDay] = useState<string | null>(null);
  const here = useRef(true), latest = useRef<Kept | null>(null), asking = useRef<AbortController | null>(null);

  useEffect(() => {
    here.current = true;
    read().then((k) => { if (here.current) { latest.current = k; setKept(k); if (!k.places.length) setLooking(true); } });
    const tick = setInterval(() => setNow(Date.now() / 1000), TICK_MS), awake = () => { if (!document.hidden) setNow(Date.now() / 1000); };
    document.addEventListener('visibilitychange', awake);
    // Towns and units that another device of mine chose meanwhile.
    const off = onToolsArrived(() => { void read().then((k) => { if (here.current) { latest.current = k; setKept(k); } }); });
    return () => { here.current = false; off(); clearInterval(tick); document.removeEventListener('visibilitychange', awake); asking.current?.abort(); };
  }, []);
  const change = useCallback((f: (k: Kept) => Kept) => { const k = f(latest.current!); latest.current = k; setKept(k); void write(k).catch(() => {}); }, []);

  const place = kept?.places.find((p) => keyOf(p) === kept.at) ?? null, key = place && keyOf(place);
  const load = useCallback((force = false) => {
    const k = latest.current, p = k?.places.find((x) => keyOf(x) === k.at);
    asking.current?.abort();
    setBusy(false);
    if (!p) return;
    const id = keyOf(p), had = k!.got[id];
    // A clock that was set back must not keep an old forecast for ever.
    if (!force && had && Math.abs(Date.now() - had.asked) < FRESH_MS) { setErr(null); return; }
    const stop = (asking.current = new AbortController());
    setBusy(true); setErr(null);
    ask(p, stop.signal).then(
      (f) => { if (!stop.signal.aborted) change((x) => ({ ...x, got: { ...x.got, [id]: { f, asked: Date.now() } } })); },
      (e) => { if (!stop.signal.aborted) setErr(e.message); },
    ).finally(() => { if (asking.current === stop && !stop.signal.aborted) setBusy(false); });
  }, [change]);
  useEffect(() => { setDay(null); }, [key]);
  // Also when the window stays open or the device wakes up: `now` moves every minute, and load() asks only when it is time.
  useEffect(() => { load(); }, [key, load, Math.floor(now / 900)]);

  const add = (p: Place) => {
    change((k) => ({ ...k, at: keyOf(p), places: k.places.some((x) => keyOf(x) === keyOf(p)) ? k.places : [...k.places, p] }));
    setLooking(false);
  };
  const drop = (p: Place) => change((k) => {
    const left = k.places.filter((x) => keyOf(x) !== keyOf(p)), { [keyOf(p)]: _, ...got } = k.got;
    return { ...k, places: left, got, at: k.at === keyOf(p) ? (left[0] ? keyOf(left[0]) : null) : k.at };
  });

  const got = key ? kept!.got[key] : undefined, zone = useMemo(() => zoneOf(place?.zone ?? 'UTC'), [place?.zone]);
  const step = got ? nowStep(got.f, now) : null;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal weather" role="dialog" aria-label="Weather" data-weather={!kept ? 'wait' : looking ? 'look' : step ? 'ready' : busy ? 'busy' : 'none'} onClick={(e) => e.stopPropagation()}>
        <header>
          {looking && !!kept?.places.length && <button className="round flat" name="wx-back" aria-label="Back" title="Back" onClick={() => setLooking(false)}><Icon d={I.back} /></button>}
          <b>{looking ? 'Towns' : 'Weather'}</b>
          {!looking && <button className="round flat" name="wx-look" aria-label="Towns" title="Find a town" onClick={() => setLooking(true)}><Icon d={I.search} /></button>}
          <Full app="weather" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {kept && looking && <Look kept={kept} now={now} guest={guest} onPick={add} onDrop={drop} />}
          {kept && !looking && place && <>
            {kept.places.length > 1 && <nav className="wxtowns" aria-label="Your towns">{kept.places.map((p) => <button key={keyOf(p)} name="wx-town" aria-pressed={keyOf(p) === key} onClick={() => change((k) => ({ ...k, at: keyOf(p) }))}>{p.name}</button>)}</nav>}
            {err && <p className="error small wxerr" role="alert">{err}{step ? ` This forecast is from ${at(got!.f.made, zone)}, ${dayName(local(got!.f.made, zone).date, local(now, zone).date, 'long')}.` : ''} <button className="link" name="wx-again" onClick={() => load(true)}>Try again</button></p>}
            {step && got
              ? <Report place={place} zone={zone} f={got.f} step={step} now={now} units={kept} day={day} onDay={setDay} />
              : !err && <p className="muted wxwait" role="status">Loading the forecast for {place.name}…</p>}
            <div className="wxunits">
              <Pick name="wx-temp" label="Temperature" value={kept.temp} of={[['c', '°C'], ['f', '°F']]} set={(v) => change((k) => ({ ...k, temp: v as TempUnit, mine: true }))} />
              <Pick name="wx-wind" label="Wind" value={kept.wind} of={[['kmh', 'km/h'], ['ms', 'm/s'], ['mph', 'mph']]} set={(v) => change((k) => ({ ...k, wind: v as WindUnit, mine: true }))} />
            </div>
            <p className="small muted">Based on data from <a href="https://www.met.no/en" target="_blank" rel="noopener noreferrer">MET Norway</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>). A forecast can be wrong: in storms and floods, follow the warnings of your own weather service.</p>
          </>}
        </div>
      </div>
    </div>
  );
}

function Pick({ name, label, value, of, set }: { name: string; label: string; value: string; of: [string, string][]; set: (v: string) => void }) {
  return <div className="seg" role="group" aria-label={label}>{of.map(([v, words]) => <button key={v} name={`${name}-${v}`} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => set(v)}>{words}</button>)}</div>;
}

// ---------- the forecast ----------
/** The colours behind the weather of now: the same for every skin, because they are the sky. */
function heaven(k: Sky | null): string {
  if (!k) return 'grey';
  if (k.thunder) return 'storm';
  if (k.fall === 'snow') return k.night ? 'night' : 'snow';
  if (k.cloud === 3 || k.fall) return k.night ? 'dark' : 'grey';
  return k.night ? 'night' : 'day';
}

function Report({ place, zone, f, step, now, units, day, onDay }: { place: Place; zone: string; f: { made: number; steps: Step[] }; step: Step; now: number; units: Kept; day: string | null; onDay: (d: string | null) => void }) {
  const today = local(now, zone).date, list = useMemo(() => days(f, zone, now), [f, zone, now]), k = sky(step.s ?? step.s6);
  const open = list.find((d) => d.date === day), first = list[0];
  const hours = useMemo(() => (open ? open.steps : ahead(f, now).filter((s) => s.t < now + 24 * 3600)), [open, f, now]);
  // The sun of this date at the place: from its noon, whatever the hour is there.
  const l = local(now, zone), light = sun(now + (12 - l.hour) * 3600, place.lat, place.lon);
  const mineToo = local(now, Intl.DateTimeFormat().resolvedOptions().timeZone), away = mineToo.date !== l.date || mineToo.hour !== l.hour;
  const T = (c: number) => temp(c, units.temp);
  return <>
    <section className="wxnow" data-sky={heaven(k)}>
      <div className="grow">
        <h2>{place.name}</h2>
        <p className="wxwhere">{whereIs(place)}{away && `, ${at(now, zone)} there`}</p>
        <p className="wxbig" data-temp>{T(step.c)}</p>
        <p><b data-sky-words>{k?.words ?? ''}</b></p>
        <p>Feels like {T(feels(step))}{first && <>. Up to {T(first.hi)}, down to {T(first.lo)}</>}</p>
      </div>
      <Sign sky={k} size={132} />
    </section>
    <section aria-label={open ? `Hours of ${dayName(open.date, today, 'long')}` : 'Next 24 hours'}>
      <h3>{open ? dayName(open.date, today, 'long') : 'Next 24 hours'}{open && <button className="link" name="wx-next" onClick={() => onDay(null)}>Next 24 hours</button>}</h3>
      <Hours key={open?.date ?? 'next'} steps={hours} zone={zone} now={now} units={units} />
    </section>
    <section aria-label="Days ahead">
      <h3>Days ahead</h3>
      <DayRows list={list} today={today} units={units} day={open?.date ?? null} onDay={onDay} />
    </section>
    <section className="wxtiles" aria-label="More about now">
      <Tile icon={S.wind} name="Wind" value={step.w === undefined ? null : wind(step.w, units.wind)} more={[step.d !== undefined && (step.w ?? 0) >= 0.5 && `from the ${from(step.d)}`, step.g !== undefined && `gusts ${wind(step.g, units.wind)}`].filter(Boolean).join(', ')} />
      <Tile icon={S.drop} name="Humidity" value={step.h === undefined ? null : `${Math.round(step.h)} %`} />
      <Tile icon={I.sun} name="UV index" value={step.u === undefined ? null : String(Math.round(step.u))} more={step.u === undefined ? '' : `${uv(step.u)}${step.u >= 2.5 ? ', if the sky is clear' : ''}`} />
      <Tile icon={S.gauge} name="Pressure" value={step.p === undefined ? null : `${Math.round(step.p)} hPa`} />
      <Tile icon={S.rise} name="Sun" value={light === 'up' ? 'Up all day' : light === 'down' ? 'Does not rise' : `${at(light.rise, zone)} to ${at(light.set, zone)}`} />
    </section>
  </>;
}
function Tile({ icon, name, value, more }: { icon: ReactNode; name: string; value: string | null; more?: string }) {
  return value === null ? null : <div className="wxtile"><span className="small muted"><Icon d={icon} size={17} /> {name}</span><b>{value}</b>{more && <span className="small muted">{more}</span>}</div>;
}

const COL = 58, CURVE = 46;
/** The hours side by side, with a line for the temperature. */
function Hours({ steps, zone, now, units }: { steps: Step[]; zone: string; now: number; units: Kept }) {
  const temps = steps.map((s) => s.c), lo = Math.min(...temps), span = Math.max(4, Math.max(...temps) - lo);
  const y = (c: number) => CURVE - 8 - ((c - lo) / span) * (CURVE - 16), x = (i: number) => i * COL + COL / 2;
  return (
    <div className="wxhours" tabIndex={0} role="group" aria-label="Hour by hour">
      <div style={{ width: steps.length * COL }}>
        <svg className="wxcurve" width={steps.length * COL} height={CURVE} aria-hidden="true">
          <polyline points={steps.map((s, i) => `${x(i)},${y(s.c).toFixed(1)}`).join(' ')} />
          {steps.map((s, i) => <circle key={s.t} cx={x(i)} cy={y(s.c)} r="3" />)}
        </svg>
        {steps.map((s, i) => { const k = sky(s.s ?? s.s6), wet = (s.r ?? 0) >= 0.05; return (
          <div key={s.t} className="wxhour" data-hour style={{ width: COL }}>
            <time>{i === 0 && s.t <= now ? 'Now' : at(s.t, zone)}</time>
            <span role="img" aria-label={k?.words ?? ''} title={k?.words}><Sign sky={k} size={34} /></span>
            <b>{temp(s.c, units.temp)}</b>
            <i />
            <span className={`wxrain${wet ? '' : ' muted'}`} title={s.n > 1 ? `in ${s.n} hours` : undefined}>{s.n ? rain(s.r ?? 0) : ''}</span>
            <span className="muted">{s.w === undefined ? '' : wind(s.w, units.wind)}</span>
          </div>
        ); })}
      </div>
    </div>
  );
}

function DayRows({ list, today, units, day, onDay }: { list: Day[]; today: string; units: Kept; day: string | null; onDay: (d: string | null) => void }) {
  const lo = Math.min(...list.map((d) => d.lo)), span = Math.max(1, Math.max(...list.map((d) => d.hi)) - lo);
  return (
    <div className="wxdays">{list.map((d) => { const k = sky(d.sign); return (
      <button key={d.date} name="wx-day" data-day={d.date} aria-pressed={day === d.date} onClick={() => onDay(day === d.date ? null : d.date)}>
        <span className="wxdate"><b>{dayName(d.date, today, 'short')}</b>{d.date !== today && <span className="muted"> {Number(d.date.slice(8))} {new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en', { month: 'short', timeZone: 'UTC' })}</span>}</span>
        <span role="img" aria-label={k?.words ?? ''} title={k?.words}><Sign sky={k} size={32} /></span>
        <span className={`wxrain${d.rain >= 0.05 ? '' : ' none'}`}>{d.rain >= 0.05 ? rain(d.rain) : ''}</span>
        <span className="wxlo"><span className="wxsay">down to </span>{temp(d.lo, units.temp)}</span>
        <span className="wxbar" aria-hidden="true"><i style={{ '--a': `${((d.lo - lo) / span) * 100}%`, '--b': `${100 - ((d.hi - lo) / span) * 100}%` } as CSSProperties} /></span>
        <span className="wxhi"><span className="wxsay">up to </span>{temp(d.hi, units.temp)}</span>
      </button>
    ); })}</div>
  );
}

// ---------- the towns ----------
function Look({ kept, now, guest, onPick, onDrop }: { kept: Kept; now: number; guest: boolean; onPick: (p: Place) => void; onDrop: (p: Place) => void }) {
  const [all, setAll] = useState<Places | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const here = useRef(true), field = useRef<HTMLInputElement>(null);
  const load = useCallback(() => { setErr(null); return places().then((p) => { if (here.current) setAll(p); return p; }); }, []);
  useEffect(() => { here.current = true; load().catch((e) => { if (here.current) setErr(e.message); }); field.current?.focus({ preventScroll: true }); return () => { here.current = false; }; }, [load]);
  const found = useMemo(() => {
    const list = all && text.trim().length > 1 ? all.find(text) : [];
    // Two of one name in one country are told apart by the large town next to them.
    return list.map((p) => { const same = list.some((o) => o !== p && o.name === p.name && o.country === p.country && o.state === p.state), by = same ? all!.beside(p) : null; return { p, by }; });
  }, [all, text]);
  const full = kept.places.length >= PLACES_MAX;

  // The position stays on the device: only the town next to it is used.
  const locate = () => {
    setErr(null); setFinding(true);
    const fail = (m: string) => { if (here.current) { setFinding(false); setErr(m); } };
    navigator.geolocation.getCurrentPosition(
      (pos) => load().then((l) => {
        if (!here.current) return;
        const { place, km } = l.near(pos.coords.latitude, pos.coords.longitude);
        if (km > NEAR_KM) return fail('There is no town near you in the list. Type the name of one instead.');
        setFinding(false); onPick(place);
      }).catch((e) => fail(e.message)),
      (e) => fail(e.code === e.PERMISSION_DENIED ? 'Location access is turned off for GateCape. Type the name of your town instead.' : 'Could not find where you are. Type the name of your town instead.'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600_000 },
    );
  };

  return <>
    <input ref={field} type="search" name="wx-find" aria-label="Find a town" placeholder="Find a town" autoComplete="off" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} disabled={full} onKeyDown={(e) => { if (e.key === 'Enter' && found[0] && !e.nativeEvent.isComposing) onPick(found[0].p); }} />
    {full && <p className="small muted">You have {PLACES_MAX} towns. Take one out to add another.</p>}
    {!guest && !full && !text && 'geolocation' in navigator && <button className="secondary wxhere" name="wx-here" disabled={finding} onClick={locate}><Icon d={S.pin} size={19} /> {finding ? 'Looking for the nearest town…' : 'The town next to me'}</button>}
    {err && <p className="error small" role="alert">{err}{!all && <> <button className="link" onClick={() => { load().catch((e) => { if (here.current) setErr(e.message); }); }}>Try again</button></>}</p>}
    {text.trim().length > 1 && !err && (
      <div className="wxfound" aria-live="polite">
        {!all ? <p className="muted">Loading the list of towns…</p> : !found.length && <p className="muted">No town with this name. Try its English name, or a larger one nearby.</p>}
        {found.map(({ p, by }) => <button key={`${keyOf(p)}${p.name}`} name="wx-found" onClick={() => onPick(p)}><Icon d={S.pin} size={19} /><span className="grow"><span className="rowtitle">{p.name}</span><span className="small muted">{whereIs(p)}{by && `, near ${by}`}</span></span></button>)}
      </div>
    )}
    {!text && kept.places.length > 0 && <div className="wxfound">{kept.places.map((p) => {
      const g = kept.got[keyOf(p)], s = g ? nowStep(g.f, now) : null;
      return <div key={keyOf(p)} className="wxmine" data-town={p.name}>
        <button name="wx-open" onClick={() => onPick(p)}><Icon d={S.pin} size={19} /><span className="grow"><span className="rowtitle">{p.name}</span><span className="small muted">{whereIs(p)}</span></span>{s && <><Sign sky={sky(s.s ?? s.s6)} size={30} /><b>{temp(s.c, kept.temp)}</b></>}</button>
        <button className="round flat" aria-label={`Take out ${p.name}`} title="Take out" onClick={() => onDrop(p)}><Icon d={I.trash} size={20} /></button>
      </div>;
    })}</div>}
    <p className="small muted">Towns are looked for on this device.{guest ? '' : ' Your exact position stays on it: our server is asked only about the nearest town.'} For the forecast our server is asked about the town you pick, without your account, and MET Norway sees only our server. Your list is kept on this device. Towns: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>).</p>
  </>;
}
