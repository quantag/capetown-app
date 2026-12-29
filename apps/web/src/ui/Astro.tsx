// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ageDays, look, nameOf, passes, shine, STATIONS, type Look, type Pass, type Sat } from '../lib/astro/sats';
import { BODIES, LIGHT, QUARTER, altAz, chance, coming, compass, constellationAt, degrees, dusk, lift, lightOf, moon, moonTilt, riseSet, seeAll, side, stars, sunAlt, turn, type BodyId, type Seen, type Stars, type Where } from '../lib/astro/sky';
import { ORBITS_FRESH_MS, askOrbits, read, weatherTown, write, type Kept } from '../lib/astro/store';
import { onToolsArrived } from '../lib/tools/changed';
import { H24 } from '../lib/time';
import { zoneOf } from '../lib/weather/forecast';
import { places, whereIs, type Place, type Places } from '../lib/weather/places';
import { Full } from './Full';
import { ZOOM_MAX, clampView, draw, moonShape, type Hit, type Scene, type View } from './astroSky';
import { I, Icon } from './icons';
import './astro.css';

/**
 * Astro, a tool in Apps: the sky over a town for looking at it. A map of the whole sky with the Sun, the Moon, the
 * planets, the stars with their constellations and the satellites that pass; when everything rises and sets; the Moon's
 * phase; and when the space stations can be seen.
 *
 * Everything is worked out on the device. Only the orbits of the satellites are fetched, from our server, with a
 * question that says nothing about the person or the place. It is the same with an account and on the public page.
 */
const NEAR_KM = 80, MIN = 60_000, HOUR = 3600_000, DAY = 86_400_000;
const S = {
  pin: <><path d="M12 21.500c4.500-5 7-8.500 7-12a7 7 0 0 0-14 0c0 3.500 2.500 7 7 12z" /><circle cx="12" cy="9.500" r="2.500" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
};
type Tab = 'sky' | 'list' | 'sats';
const TABS: [Tab, string][] = [['sky', 'Sky'], ['list', 'Sun, Moon, planets'], ['sats', 'Satellites']];
const PASS_DAYS = 5, PASS_SATS = [25544, 48274, 20580];

export default function Astro({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [looking, setLooking] = useState(false);
  const [tab, setTab] = useState<Tab>('sky');
  const [now, setNow] = useState(() => Date.now());
  /** The time the sky is shown for; null: now, and it moves on. */
  const [at, setAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState<Stars | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [satErr, setSatErr] = useState<string | null>(null);
  const here = useRef(true), latest = useRef<Kept | null>(null), asking = useRef(false);

  useEffect(() => {
    here.current = true;
    const take = (k: Kept) => { if (here.current) { latest.current = k; setKept(k); } };
    read().then(async (k) => {
      // The first time: the town the Weather already shows, so that the sky is there at once.
      if (!k.place) { const p = await weatherTown().catch(() => null); if (p) { k = { ...k, place: p }; void write(k).catch(() => {}); } }
      take(k);
      if (!k.place && here.current) setLooking(true);
    });
    stars().then((s) => { if (here.current) setAll(s); }, (e) => { if (here.current) setErr(e.message); });
    const tick = setInterval(() => setNow(Date.now()), 1000), awake = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', awake);
    const off = onToolsArrived(() => { void read().then(take); });
    return () => { here.current = false; off(); clearInterval(tick); document.removeEventListener('visibilitychange', awake); };
  }, []);
  const change = useCallback((f: (k: Kept) => Kept) => { const k = f(latest.current!); latest.current = k; setKept(k); void write(k).catch(() => {}); }, []);

  // The orbits of the satellites: asked for when they are wanted and the ones here are old.
  const loadSats = useCallback((force = false) => {
    const k = latest.current;
    if (!k || asking.current || (!k.sats && !force)) return;
    if (!force && k.orbits && Math.abs(Date.now() - k.orbits.asked) < ORBITS_FRESH_MS) return;
    asking.current = true; setSatErr(null);
    askOrbits().then((o) => { if (here.current) change((x) => ({ ...x, orbits: { o, asked: Date.now() } })); }, (e) => { if (here.current) setSatErr(e.message); }).finally(() => { asking.current = false; });
  }, [change]);
  useEffect(() => { if (kept?.place) loadSats(); }, [kept?.place, kept?.sats, loadSats, Math.floor(now / HOUR)]);

  const place = kept?.place ?? null, zone = useMemo(() => zoneOf(place?.zone ?? 'UTC'), [place?.zone]);
  const t = at ?? now, live = at === null;
  const pick = (p: Place) => { change((k) => ({ ...k, place: p })); setLooking(false); };
  const show = (key: string, when?: number) => { setPicked(key); if (when !== undefined) setAt(when); setTab('sky'); };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal astro" role="dialog" aria-label="Astro" data-astro={!kept ? 'wait' : looking || !place ? 'look' : 'ready'} onClick={(e) => e.stopPropagation()}>
        <header>
          {looking && place && <button className="round flat" name="as-back" aria-label="Back" title="Back" onClick={() => setLooking(false)}><Icon d={I.back} /></button>}
          <b>{looking || !place ? 'Where are you looking from?' : 'Astro'}</b>
          {!looking && place && <button className="asplace" name="as-place" title="Choose another town" onClick={() => setLooking(true)}><Icon d={S.pin} size={18} /> <span>{place.name}</span></button>}
          <Full app="astro" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        {kept && !looking && place && <nav className="seg astabs" role="tablist" aria-label="Parts of Astro">{TABS.map(([id, words]) => <button key={id} role="tab" name={`as-tab-${id}`} className={tab === id ? 'on' : ''} aria-selected={tab === id} onClick={() => setTab(id)}>{words}</button>)}</nav>}
        <div className="body">
          {kept && (looking || !place) && <LookFor guest={guest} place={place} onPick={pick} />}
          {kept && !looking && place && <>
            {err && <p className="error small" role="alert">{err}</p>}
            {tab !== 'sats' && <Clock t={t} now={now} live={live} zone={zone} onAt={setAt} />}
            {tab === 'sky' && <SkyTab kept={kept} place={place} zone={zone} t={t} all={all} picked={picked} onPick={setPicked} onSwitch={(what, v) => change((k) => ({ ...k, [what]: v }))} satErr={satErr} />}
            {tab === 'list' && <ListTab place={place} zone={zone} t={t} onShow={show} />}
            {tab === 'sats' && <SatsTab kept={kept} place={place} zone={zone} now={now} err={satErr} onAgain={() => loadSats(true)} onShow={show} onSwitch={(v) => change((k) => ({ ...k, sats: v }))} />}
            <p className="small muted asnote">Worked out on this device for {place.name}, {whereIs(place)}: nobody is asked about you or your place. Stars and constellations: <a href="https://github.com/ofrohn/d3-celestial" target="_blank" rel="noopener noreferrer">d3-celestial</a>. Satellite orbits: <a href="https://celestrak.org/" target="_blank" rel="noopener noreferrer">CelesTrak</a>, through our server.</p>
          </>}
        </div>
      </div>
    </div>
  );
}

// ---------- words for times ----------
const clockAt = (t: number, zone: string) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: zone, ...H24 });
const dateKey = (t: number, zone: string) => new Date(t).toLocaleDateString('en-CA', { timeZone: zone });
/** "Mon 28 Dec", in English like the rest of the app, whatever the device's language is. */
const dayAt = (t: number, zone: string, long = false) => { const d = new Date(t), part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en', { ...o, timeZone: zone }); return `${part({ weekday: long ? 'long' : 'short' })} ${part({ day: 'numeric' })} ${part({ month: long ? 'long' : 'short' })}`; };
/** "21:40", and the weekday when it is not the day one looks at. */
const when = (x: number | null, t: number, zone: string): string => (x === null ? '\u2013' : dateKey(x, zone) === dateKey(t, zone) ? clockAt(x, zone) : `${clockAt(x, zone)} ${new Date(x).toLocaleDateString('en', { weekday: 'short', timeZone: zone })}`);
const span = (ms: number) => { const m = Math.round(ms / MIN); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const km = (x: number) => `${Math.round(x).toLocaleString('en')} km`;

// ---------- the time ----------
/** The time the sky is shown for: now, or moved through the next 24 hours and by whole days. */
function Clock({ t, now, live, zone, onAt }: { t: number; now: number; live: boolean; zone: string; onAt: (t: number | null) => void }) {
  // The slider runs over 24 hours from this moment of the shown day, in steps of five minutes.
  const base = now + Math.floor((t - now) / DAY + 1e-9) * DAY, off = Math.round((t - base) / (5 * MIN));
  return (
    <div className="asclock" data-live={live}>
      <div className="astime">
        <button className="round flat" name="as-day-back" aria-label="One day back" title="One day back" onClick={() => onAt(t - DAY)}><Icon d={I.back} size={20} /></button>
        <div className="grow"><b data-as-time>{dayAt(t, zone)}, {clockAt(t, zone)}</b><span className="small muted">{live ? 'Now, moving with the clock' : 'Not now'}</span></div>
        {!live && <button className="link" name="as-now" onClick={() => onAt(null)}>Now</button>}
        <button className="round flat asfwd" name="as-day-on" aria-label="One day on" title="One day on" onClick={() => onAt(t + DAY)}><Icon d={I.back} size={20} /></button>
      </div>
      <input type="range" name="as-slide" aria-label="Move through the next 24 hours" min={0} max={288} step={1} value={Math.min(288, Math.max(0, off))} onChange={(e) => { const v = Number(e.target.value); onAt(v === 0 && Math.abs(base - now) < MIN ? null : base + v * 5 * MIN); }} />
    </div>
  );
}

// ---------- the map ----------
function SkyTab({ kept, place, zone, t, all, picked, onPick, onSwitch, satErr }: { kept: Kept; place: Place; zone: string; t: number; all: Stars | null; picked: string | null; onPick: (k: string | null) => void; onSwitch: (what: 'lines' | 'names' | 'sats', v: boolean) => void; satErr: string | null }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), hits = useRef<Hit[]>([]);
  const [size, setSize] = useState(0);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const w: Where = place;
  // The planets move slowly: every ten seconds is plenty. Satellites cross the sky in minutes: every second.
  const slow = Math.floor(t / 10_000) * 10_000;
  const bodies = useMemo(() => seeAll(w, slow), [w.lat, w.lon, slow]);
  const m = useMemo(() => turn(w, slow), [w.lat, w.lon, slow]);
  const tilt = useMemo(() => ({ angle: moon(slow).angle, tilt: moonTilt(w, slow) }), [w.lat, w.lon, slow]);
  const second = Math.floor(t / 1000) * 1000, orbits = kept.sats ? kept.orbits?.o : undefined;
  const sats = useMemo(() => {
    const out: Scene['sats'] = [];
    for (const sat of orbits?.sats ?? []) {
      const l = look(sat, w, second);
      if (!l || l.alt < 0) continue;
      let trail: number[] | undefined;
      if (STATIONS[sat.id] || picked === `sat:${sat.id}`) { trail = []; for (let i = 0; i <= 30; i++) { const x = look(sat, w, second + i * 20_000); if (x) trail.push(x.alt, x.az); } }
      out.push({ sat, l, trail });
    }
    return out;
  }, [orbits, w.lat, w.lon, second, picked]);

  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setSize(Math.max(240, Math.min(el.clientWidth, 620)));
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!canvas.current || !size) return;
    hits.current = draw(canvas.current, size, { m, stars: all, bodies, sats, lines: kept.lines, names: kept.names, moonAngle: tilt.angle, moonTilt: tilt.tilt, picked }, view);
    // For the browser tests: what can be tapped, and where.
    if (import.meta.env.DEV) (window as any).__astro = { hits: hits.current };
  }, [size, m, all, bodies, sats, kept.lines, kept.names, tilt, picked, view]);

  // Dragging moves the map when it is enlarged, two fingers or the wheel enlarge it, a tap marks what is there.
  const ptrs = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), spread = useRef(0);
  const zoomBy = useCallback((k: number, cx?: number, cy?: number) => setView((v) => {
    const zoom = Math.min(ZOOM_MAX, Math.max(1, v.zoom * k));
    if (cx === undefined || cy === undefined || !size) return clampView({ ...v, zoom });
    // What is under the finger stays under it.
    const rim = size / 2 - 16, fx = v.x + (cx - size / 2) / (rim * v.zoom), fy = v.y + (cy - size / 2) / (rim * v.zoom);
    return clampView({ zoom, x: fx - (cx - size / 2) / (rim * zoom), y: fy - (cy - size / 2) / (rim * zoom) });
  }), [size]);
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = c.getBoundingClientRect(); zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [zoomBy]);
  const down = (e: React.PointerEvent) => { ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.current.size === 1) moved.current = 0; else moved.current = 99; spread.current = 0; try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* gone already */ } };
  const move = (e: React.PointerEvent) => {
    const was = ptrs.current.get(e.pointerId); if (!was) return;
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = canvas.current!.getBoundingClientRect();
      if (spread.current) zoomBy(d / spread.current, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      spread.current = d;
    } else if (ptrs.current.size === 1) {
      moved.current += Math.abs(dx) + Math.abs(dy);
      if (view.zoom > 1) setView((v) => clampView({ ...v, x: v.x - dx / ((size / 2 - 16) * v.zoom), y: v.y - dy / ((size / 2 - 16) * v.zoom) }));
    }
  };
  const up = (e: React.PointerEvent) => {
    const single = ptrs.current.size === 1; ptrs.current.delete(e.pointerId); spread.current = 0;
    if (!single || moved.current > 8 || e.type === 'pointercancel') return;
    const r = canvas.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best: Hit | null = null, least = Infinity;
    for (const h of hits.current) { const d = Math.hypot(h.x - x, h.y - y) - (h.key.startsWith('star:') ? 0 : 8); if (d < Math.max(22, h.r) && d < least) { least = d; best = h; } }
    onPick(best ? best.key : null);
  };

  const sun = bodies[0], up_ = bodies.filter((b) => b.alt > 0 && b.id !== 'sun').length;
  return <>
    <div className="asmap" ref={box}>
      <canvas ref={canvas} style={{ width: size, height: size, touchAction: view.zoom > 1 ? 'none' : 'pan-y' }} role="img" data-as-sky={all ? 'ready' : 'wait'} data-light={lightOf(sun.alt)} data-zoom={view.zoom.toFixed(2)}
        aria-label={`The sky over ${place.name} at ${clockAt(t, zone)}: ${LIGHT[lightOf(sun.alt)].toLowerCase()}, ${up_ ? `${bodies.filter((b) => b.alt > 0 && b.id !== 'sun').map((b) => b.name).join(', ')} above the horizon` : 'the Moon and the planets are under the horizon'}. North is up, east is left.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="aszoom">
        <button className="round" name="as-zoom-in" aria-label="Closer" title="Closer" disabled={view.zoom >= ZOOM_MAX} onClick={() => zoomBy(1.5)}><Icon d={S.plus} size={20} /></button>
        <button className="round" name="as-zoom-out" aria-label="Further away" title="Further away" disabled={view.zoom <= 1} onClick={() => zoomBy(1 / 1.5)}><Icon d={S.minus} size={20} /></button>
      </div>
      <span className="aslight small" data-as-light>{LIGHT[lightOf(sun.alt)]}</span>
    </div>
    <p className="small muted ashint">The whole sky as you see it looking up: the middle is straight above you, the rim is the horizon. Hold it over your head with N to the north. Tap a star, a planet or a satellite.</p>
    {picked && <Card k={picked} place={place} zone={zone} t={t} bodies={bodies} all={all} m={m} sats={sats} onClose={() => onPick(null)} />}
    <div className="asswitches" role="group" aria-label="What the map shows">
      {([['lines', 'Constellations'], ['names', 'Names'], ['sats', 'Satellites']] as const).map(([k, words]) => <button key={k} name={`as-show-${k}`} className={kept[k] ? 'on' : ''} aria-pressed={kept[k]} onClick={() => onSwitch(k, !kept[k])}>{words}</button>)}
    </div>
    {kept.sats && satErr && !kept.orbits && <p className="small muted" role="status">{satErr}</p>}
  </>;
}

/** What is known about the thing that was tapped. */
function Card({ k, place, zone, t, bodies, all, m, sats, onClose }: { k: string; place: Place; zone: string; t: number; bodies: Seen[]; all: Stars | null; m: Float64Array; sats: Scene['sats']; onClose: () => void }) {
  let title = '', rows: [string, ReactNode][] = [], lead = '';
  const where = (alt: number, az: number) => (alt > 0 ? `${degrees(alt)} high in the ${side(az)} (${compass(az)}, ${Math.round(az)}°)` : `${degrees(-alt)} under the horizon, in the ${side(az)}`);
  const b = bodies.find((x) => x.id === k);
  const day = useMemo(() => (b ? riseSet(b.id, place, Math.floor(t / (5 * MIN)) * 5 * MIN) : null), [b?.id, place.lat, place.lon, Math.floor(t / (5 * MIN))]);
  if (b) {
    title = b.name; lead = b.id === 'sun' ? '' : `In ${b.inside}`;
    rows = [['Now', where(b.alt, b.az)], ['Rises', when(day!.rise, t, zone)], ['Highest', `${when(day!.top, t, zone)}, ${degrees(day!.topAlt)}`], ['Sets', when(day!.set, t, zone)]];
    if (b.id === 'moon') rows.push(['Lit', `${Math.round(b.lit * 100)} %`], ['Away', km(b.km)]);
    else if (b.id !== 'sun') rows.push(['Brightness', `magnitude ${b.mag.toFixed(1).replace('-', '\u2212')}`], ['Away', `${b.dist.toFixed(2)} AU`], ['From the Sun', degrees(b.fromSun)]);
  } else if (k.startsWith('star:') && all) {
    const i = Number(k.slice(5)), p = altAz(m, all.vec[i * 3], all.vec[i * 3 + 1], all.vec[i * 3 + 2]);
    title = all.names.get(i) ?? 'Star'; lead = `A star in ${constellationAt(all.ra[i], all.dec[i])}`;
    rows = [['Now', where(p.alt + lift(p.alt), p.az)], ['Brightness', `magnitude ${all.mag[i].toFixed(1).replace('-', '\u2212')}`]];
  } else if (k.startsWith('sat:')) {
    const s = sats.find((x) => `sat:${x.sat.id}` === k);
    if (!s) { title = 'Satellite'; lead = 'It is under the horizon at this time.'; }
    else { title = nameOf(s.sat); lead = s.l.lit ? 'A satellite, in sunlight' : 'A satellite, in the Earth\u2019s shadow: it cannot be seen now'; rows = [['Now', where(s.l.alt, s.l.az)], ['Over the ground', km(s.l.height)], ['From you', km(s.l.range)], ['Number', String(s.sat.id)]]; }
  } else return null;
  return (
    <section className="ascard" data-as-card={k} aria-live="polite">
      <div className="asrow"><div className="grow"><b>{title}</b>{lead && <span className="small muted"> {lead}</span>}</div><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} size={18} /></button></div>
      {b && b.id !== 'sun' && b.id !== 'moon' && <p className="small" data-as-chance>{chance(b, bodies[0].alt)}</p>}
      <dl>{rows.map(([name, v]) => <div key={name}><dt>{name}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}

// ---------- the list ----------
function MoonFace({ lit, tilt, size }: { lit: number; tilt: number; size: number }) {
  return <svg className="asmoon" width={size} height={size} viewBox="-1.08 -1.08 2.16 2.16" role="img" aria-label={`The Moon, ${Math.round(lit * 100)} % lit`}><circle r="1" className="asdark" /><path d={moonShape(lit)} transform={`rotate(${(tilt - 90).toFixed(1)})`} className="aslit" /></svg>;
}
function ListTab({ place, zone, t, onShow }: { place: Place; zone: string; t: number; onShow: (key: string) => void }) {
  const w: Where = place, step = Math.floor(t / (5 * MIN)) * 5 * MIN, minute = Math.floor(t / MIN) * MIN;
  const bodies = useMemo(() => seeAll(w, minute), [w.lat, w.lon, minute]);
  const days = useMemo(() => Object.fromEntries(BODIES.map((b) => [b.id, riseSet(b.id, w, step)])) as Record<BodyId, ReturnType<typeof riseSet>>, [w.lat, w.lon, step]);
  const night = useMemo(() => dusk(w, step), [w.lat, w.lon, step]);
  const mn = useMemo(() => ({ ...moon(step), tilt: moonTilt(w, step) }), [w.lat, w.lon, step]);
  const next = useMemo(() => coming(w, Math.floor(t / HOUR) * HOUR), [w.lat, w.lon, Math.floor(t / HOUR)]);
  const sun = bodies[0], mo = bodies[1], light = lightOf(sun.alt);
  return <>
    <section className="astiles" aria-label="Sun and Moon">
      <div className="astile" data-as-sun>
        <span className="small muted"><Icon d={I.sun} size={17} /> Sun</span>
        <b>{sun.alt > -0.833 ? `${degrees(sun.alt)} high, ${compass(sun.az)}` : LIGHT[light]}</b>
        <dl>
          <div><dt>Rises</dt><dd>{when(night.rise, t, zone)}</dd></div>
          <div><dt>Sets</dt><dd>{when(night.set, t, zone)}</dd></div>
          <div><dt>Dark from</dt><dd>{when(night.dark, t, zone)}</dd></div>
          <div><dt>Dark until</dt><dd>{when(night.light, t, zone)}</dd></div>
        </dl>
        {night.dark === null && night.light === null && <span className="small muted">{sun.alt < -18 ? 'It stays dark all day.' : 'It does not get fully dark tonight.'}</span>}
      </div>
      <div className="astile asmoontile" data-as-moon>
        <span className="small muted"><Icon d={I.moon} size={17} /> Moon</span>
        <div className="asrow"><MoonFace lit={mn.lit} tilt={mo.alt > 0 ? mn.tilt : mn.angle < 180 ? 90 : -90} size={76} /><div className="grow"><b data-as-phase>{mn.name}</b><span className="small muted">{Math.round(mn.lit * 100)} % lit, {mn.age.toFixed(0)} days old</span><span className="small muted">{mo.alt > 0 ? `${degrees(mo.alt)} high, ${compass(mo.az)}` : 'Under the horizon'}</span></div></div>
        <dl>
          <div><dt>Rises</dt><dd>{when(days.moon.rise, t, zone)}</dd></div>
          <div><dt>Sets</dt><dd>{when(days.moon.set, t, zone)}</dd></div>
        </dl>
      </div>
    </section>
    <section aria-label="The Moon in the weeks ahead">
      <h3>Moon ahead</h3>
      <div className="asquarters">{mn.next.map((q) => <div key={q.t} data-as-quarter={q.quarter}><MoonFace lit={[0, 0.5, 1, 0.5][q.quarter]} tilt={q.quarter === 3 ? -90 : 90} size={34} /><b>{QUARTER[q.quarter]}</b><span className="small muted">{dayAt(q.t, zone)}, {clockAt(q.t, zone)}</span></div>)}</div>
    </section>
    <section aria-label="Planets">
      <h3>Planets</h3>
      <div className="asplanets">{bodies.slice(2).map((b) => { const d = days[b.id], say = chance(b, sun.alt); return (
        <button key={b.id} name="as-planet" data-planet={b.id} data-seen={say === 'Visible'} onClick={() => onShow(b.id)}>
          <i style={{ background: b.colour }} />
          <span className="grow"><span className="rowtitle">{b.name}</span><span className="small muted">{say}{b.alt > 0 ? `, ${degrees(b.alt)} high in the ${side(b.az)}` : ''}</span></span>
          <span className="astimes small"><span>rises {when(d.rise, t, zone)}</span><span>sets {when(d.set, t, zone)}</span></span>
        </button>
      ); })}</div>
      <p className="small muted">Mercury, Venus, Mars, Jupiter and Saturn are seen with the eye. Uranus needs binoculars and a dark sky, Neptune a telescope.</p>
    </section>
    {next.length > 0 && <section aria-label="Coming up">
      <h3>Coming up</h3>
      <div className="ascoming">{next.map((c) => <div key={`${c.t}${c.what}`} data-as-coming><b>{c.what}</b><span className="small muted">{dayAt(c.t, zone, true)}{new Date(c.t).getUTCFullYear() !== new Date(t).getUTCFullYear() ? ` ${new Date(c.t).toLocaleDateString('en', { year: 'numeric', timeZone: zone })}` : ''}, {clockAt(c.t, zone)}. {c.more}</span></div>)}</div>
    </section>}
  </>;
}

// ---------- satellites ----------
function SatsTab({ kept, place, zone, now, err, onAgain, onShow, onSwitch }: { kept: Kept; place: Place; zone: string; now: number; err: string | null; onAgain: () => void; onShow: (key: string, when: number) => void; onSwitch: (v: boolean) => void }) {
  const orbits = kept.orbits?.o, step = Math.floor(now / (10 * MIN)) * 10 * MIN;
  const [list, setList] = useState<Pass[] | null>(null);
  useEffect(() => {
    if (!orbits) { setList(null); return; }
    // After the window is drawn: it is some tenths of a second of work.
    const id = setTimeout(() => {
      const w: Where = place, out: Pass[] = [];
      for (const n of PASS_SATS) { const s = orbits.sats.find((x) => x.id === n); if (s) out.push(...passes(s, w, step, PASS_DAYS, (x) => sunAlt(w, x))); }
      setList(out.sort((a, b) => a.start - b.start));
    }, 30);
    return () => clearTimeout(id);
  }, [orbits, place.lat, place.lon, step]);
  const up = useMemo(() => { const out: { sat: Sat; l: Look }[] = []; for (const s of orbits?.sats ?? []) { const l = look(s, place, Math.floor(now / 5000) * 5000); if (l && l.alt > 10) out.push({ sat: s, l }); } return out.sort((a, b) => b.l.alt - a.l.alt); }, [orbits, place.lat, place.lon, Math.floor(now / 5000)]);
  const dark = useMemo(() => sunAlt(place, step) < -6, [place.lat, place.lon, step]);
  const old = orbits ? Math.max(...PASS_SATS.map((n) => { const s = orbits.sats.find((x) => x.id === n); return s ? ageDays(s, now) : 0; })) : 0;
  if (!kept.sats) return <section className="asempty"><p>Satellites are switched off.</p><button name="as-sats-on" onClick={() => onSwitch(true)}>Show satellites</button></section>;
  if (!orbits) return <section className="asempty" data-as-sats={err ? 'none' : 'wait'}>{err ? <><p className="error" role="alert">{err}</p><button className="secondary" name="as-sats-again" onClick={onAgain}>Try again</button></> : <p className="muted" role="status">Loading the orbits of the satellites…</p>}</section>;
  const byDay = new Map<string, Pass[]>();
  for (const p of list ?? []) { const k = dateKey(p.start, zone); byDay.set(k, [...(byDay.get(k) ?? []), p]); }
  return <>
    <section aria-label="Passes you can see" data-as-sats={list ? 'ready' : 'wait'}>
      <h3>Space stations over {place.name}</h3>
      <p className="small muted">When the ISS, Tiangong and the Hubble telescope cross a dark sky while the Sun still shines on them, in the next {PASS_DAYS} days. They look like a bright star that moves steadily and does not blink.</p>
      {!list ? <p className="muted" role="status">Working out the passes…</p> : !list.length ? <p className="muted" data-as-nopass>No pass that can be seen in the next {PASS_DAYS} days. That is common: for weeks at a time a station passes only in daylight or in the Earth’s shadow.</p> : [...byDay].map(([k, day]) => (
        <div key={k} className="aspasses">
          <h4>{k === dateKey(now, zone) ? 'Today' : dayAt(day[0].start, zone, true)}</h4>
          {day.map((p) => (
            <button key={`${p.sat.id}${p.start}`} name="as-pass" data-sat={p.sat.id} onClick={() => onShow(`sat:${p.sat.id}`, p.top)}>
              <span className="aspasstime"><b>{clockAt(p.start, zone)}</b><span className="small muted">{span(p.end - p.start)}</span></span>
              <span className="grow"><span className="rowtitle">{nameOf(p.sat)}</span><span className="small muted">{p.appears ? 'Appears' : 'Rises'} in the {side(p.startAz)}, up to {degrees(p.topAlt)} in the {side(p.topAz)}, {p.fades ? 'fades' : 'sets'} in the {side(p.endAz)}</span></span>
              <span className="small asshine">{shine(p)}</span>
            </button>
          ))}
        </div>
      ))}
    </section>
    <section aria-label="Over you now">
      <h3>Over you now</h3>
      {!up.length ? <p className="muted">None of the bright satellites is over you right now.</p> : <div className="asplanets">{up.slice(0, 8).map(({ sat, l }) => (
        <button key={sat.id} name="as-over" onClick={() => onShow(`sat:${sat.id}`, now)}>
          <i className="assat" data-lit={l.lit} />
          <span className="grow"><span className="rowtitle">{nameOf(sat)}</span><span className="small muted">{degrees(l.alt)} high in the {side(l.az)}, {km(l.range)} away</span></span>
          <span className="small muted">{!l.lit ? 'in shadow' : dark ? 'visible' : 'sky too bright'}</span>
        </button>
      ))}</div>}
      <p className="small muted">{orbits.sats.length} bright satellites are followed. Orbits from {dayAt(orbits.made, zone)}, {clockAt(orbits.made, zone)}{old > 10 ? '; they are getting old, and times can be minutes off' : ''}. {err && <>{err} </>}<button className="link" name="as-sats-again" onClick={onAgain}>Fetch again</button></p>
    </section>
  </>;
}

// ---------- the town ----------
function LookFor({ guest, place, onPick }: { guest: boolean; place: Place | null; onPick: (p: Place) => void }) {
  const [all, setAll] = useState<Places | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const here = useRef(true), field = useRef<HTMLInputElement>(null);
  const load = useCallback(() => { setErr(null); return places().then((p) => { if (here.current) setAll(p); return p; }); }, []);
  useEffect(() => { here.current = true; load().catch((e) => { if (here.current) setErr(e.message); }); field.current?.focus({ preventScroll: true }); return () => { here.current = false; }; }, [load]);
  const found = useMemo(() => {
    const list = all && text.trim().length > 1 ? all.find(text) : [];
    return list.map((p) => { const same = list.some((o) => o !== p && o.name === p.name && o.country === p.country && o.state === p.state); return { p, by: same ? all!.beside(p) : null }; });
  }, [all, text]);
  // The position stays on the device: the town next to it is close enough for the sky.
  const locate = () => {
    setErr(null); setFinding(true);
    const fail = (m: string) => { if (here.current) { setFinding(false); setErr(m); } };
    navigator.geolocation.getCurrentPosition(
      (pos) => load().then((l) => {
        if (!here.current) return;
        const { place: p, km: far } = l.near(pos.coords.latitude, pos.coords.longitude);
        if (far > NEAR_KM) return fail('There is no town near you in the list. Type the name of one instead.');
        setFinding(false); onPick(p);
      }).catch((e) => fail(e.message)),
      (e) => fail(e.code === e.PERMISSION_DENIED ? 'Location access is turned off for GateCape. Type the name of your town instead.' : 'Could not find where you are. Type the name of your town instead.'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600_000 },
    );
  };
  return <>
    <input ref={field} type="search" name="as-find" aria-label="Find a town" placeholder="Find a town" autoComplete="off" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0] && !e.nativeEvent.isComposing) onPick(found[0].p); }} />
    {!guest && !text && 'geolocation' in navigator && <button className="secondary ashere" name="as-here" disabled={finding} onClick={locate}><Icon d={S.pin} size={19} /> {finding ? 'Looking for the nearest town…' : 'The town next to me'}</button>}
    {err && <p className="error small" role="alert">{err}{!all && <> <button className="link" onClick={() => { load().catch((e) => { if (here.current) setErr(e.message); }); }}>Try again</button></>}</p>}
    {text.trim().length > 1 && !err && (
      <div className="asfound" aria-live="polite">
        {!all ? <p className="muted">Loading the list of towns…</p> : !found.length && <p className="muted">No town with this name. Try its English name, or a larger one nearby.</p>}
        {found.map(({ p, by }) => <button key={`${p.lat},${p.lon}${p.name}`} name="as-found" onClick={() => onPick(p)}><Icon d={S.pin} size={19} /><span className="grow"><span className="rowtitle">{p.name}</span><span className="small muted">{whereIs(p)}{by && `, near ${by}`}</span></span></button>)}
      </div>
    )}
    <p className="small muted">{place ? `Now: ${place.name}, ${whereIs(place)}. ` : ''}The sky depends on where you stand, so Astro needs a town. It is looked for on this device and told to nobody{guest ? '' : '; your exact position stays on the device too, only the nearest town is used'}. Towns: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>).</p>
  </>;
}
