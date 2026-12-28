// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onToolsArrived } from '../lib/tools/changed';
import { course, type Course } from '../lib/food/alcohol';
import { advise, known, needs, salt, sum, type Me, type Needs } from '../lib/food/body';
import { find, type Food as TableFood } from '../lib/food/find';
import { LIMITS, LIMITS_READ, limitOf, type Limit } from '../lib/food/limits';
import { N } from '../lib/food/n';
import { guess } from '../lib/food/parse';
import { MODEL_MB, modelKept, see, square, type Seen } from '../lib/food/photo';
import { dayOf, dropEntries, entriesOf, readMe, saveEntries, writeMe, NAME_MAX, type Entry } from '../lib/food/store';
import { perMl, strength, table as loadTable, type Table } from '../lib/food/table';
import { isGuest, needAccount } from '../lib/guest';
import { H24 } from '../lib/time';
import { I, Icon } from './icons';
import './food.css';

/**
 * Food, a tool in Apps: a diary of what somebody eats and drinks. A meal is typed as one says it ("2 eggs, toast with
 * butter, coffee") or named from a photo; the table on the device (lib/food/table.ts) gives the numbers. The day's
 * balance is set against what this person needs, with advice in words, and after alcohol a rough estimate of the
 * level in the blood over the hours, beside the limit for driving in the person's country.
 *
 * That estimate is never leave to drive: it always says that it is rough and that one should not drive anyway
 * (the person's own wording for this tool, 2026-12-28).
 *
 * It is the same with an account and on the public page. There naming a photo asks for the sign-in (lib/food/photo.ts).
 */
const DAY_MS = 86_400_000, TICK_MS = 60_000;
const F = {
  cam: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.500" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.600-7 8-7s8 3 8 7" /></>,
  left: <path d="m14.500 5-7 7 7 7" />, right: <path d="m9.500 5 7 7-7 7" />,
  glass: <path d="M6 3.500h12l-1.500 17h-9zM6.600 9.500h10.800" />,
  plate: <><circle cx="12" cy="12" r="8.500" /><circle cx="12" cy="12" r="4.500" /></>,
};
const hm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...H24 });
const noon = (day: string) => new Date(`${day}T12:00:00`).getTime();
const shift = (day: string, by: number) => dayOf(noon(day) + by * DAY_MS);
const dayWords = (day: string, today: string) => (day === today ? 'Today' : day === shift(today, -1) ? 'Yesterday' : new Date(noon(day)).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }));
const round = (x: number) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
const amountOf = (e: { g: number; ml?: number }) => (e.ml ? (e.ml >= 1000 ? `${round(e.ml / 100) / 10} l` : `${Math.round(e.ml)} ml`) : e.g >= 1000 ? `${round(e.g / 100) / 10} kg` : `${Math.round(e.g)} g`);
const mille = (x: number) => `${x.toFixed(2)}\u2030`;
/** Countries that write the limit as a percentage: 0.5 per mille is their 0.05%. */
const PERCENT = new Set(['GB', 'US', 'CA', 'AU', 'NZ', 'IE', 'IN', 'ZA', 'PH', 'HK']);
const limitWords = (l: Limit, x: number) => (PERCENT.has(l.code) ? `${mille(x)} (${(x / 10).toFixed(2)}%)` : mille(x));

/** A diary entry of a food of the table, for this weight. */
function entryOf(f: TableFood, grams: number, t: number, day: string, id: string = crypto.randomUUID()): Omit<Entry, 'v'> {
  const g = Math.min(20_000, Math.max(1, Math.round(grams)));
  return { id, day, t, name: f.name.slice(0, NAME_MAX), g, ...(f.drink ? { ml: Math.round(g / perMl(f)), drink: true as const } : {}), n: f.n.map((x) => (x * g) / 100), f: f.i };
}

type Dialog = { d: 'edit'; e: Entry } | { d: 'own'; name: string; drink: boolean } | { d: 'me' } | { d: 'photo'; url: string; seen: Seen[] | null; mb?: number; err?: string } | null;

export default function Food({ onClose }: { guest?: boolean; onClose: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const today = dayOf(now);
  const [day, setDay] = useState(today);
  const [list, setList] = useState<Entry[] | null>(null);
  const [me, setMe] = useState<Me>({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>(null);
  const here = useRef(true), tab = useRef<Table | null>(null), file = useRef<HTMLInputElement>(null);

  // The day before is read too: a glass at eleven at night is still in the blood after midnight.
  const load = useCallback((d: string) => entriesOf([shift(d, -1), d]).then((l) => { if (here.current) setList(l); }, (e) => { if (here.current) setErr(e.message); }), []);
  useEffect(() => {
    here.current = true;
    void readMe().then((m) => { if (here.current) setMe(m); });
    void loadTable().then((t) => { tab.current = t; }, () => {});
    const tick = setInterval(() => setNow(Date.now()), TICK_MS), awake = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', awake);
    return () => { here.current = false; clearInterval(tick); document.removeEventListener('visibilitychange', awake); };
  }, []);
  useEffect(() => { setList(null); void load(day); return onToolsArrived(() => { void load(day); void readMe().then((m) => { if (here.current) setMe(m); }); }); }, [day, load]);

  const mine = useMemo(() => (list ?? []).filter((e) => e.day === day), [list, day]);
  const total = useMemo(() => sum(mine), [mine]), need = useMemo(() => needs(me, new Date(now)), [me, now]);
  const late = day < today || new Date(now).getHours() >= 20;
  const advice = useMemo(() => advise(total, need, late), [total, need, late]);
  const limit = limitOf(me.country), legal = limit ? (me.fresh && limit.fresh !== undefined ? limit.fresh : limit.usual) : undefined;
  // Seen from now on today, from the end of the day on a day that is over.
  const seenAt = day === today ? now : noon(day) + DAY_MS / 2 - 1;
  const blood = useMemo(() => course((list ?? []).filter((e) => e.n[N.alcohol] > 0).map((e) => ({ t: e.t, grams: e.n[N.alcohol] })), me, seenAt, legal), [list, me, seenAt, legal]);

  /** When something entered now was eaten: now on today, at noon on another day. */
  const when = () => (day === today ? Date.now() : noon(day));
  const keep = async (entries: Omit<Entry, 'v'>[]) => { const kept = await saveEntries(entries); await load(day); return kept; };
  const add = async () => {
    const typed = text.trim();
    if (!typed || busy) return;
    setBusy(true); setErr(null); setMissing([]);
    try {
      const t = tab.current ?? (tab.current = await loadTable()), got = guess(t.foods, typed), at = when();
      const found = got.filter((g) => g.food);
      if (found.length) await keep(found.map((g, i) => entryOf(g.food!, g.grams, at + i, day)));
      setMissing(got.filter((g) => !g.food).map((g) => g.text));
      if (!got.length) setErr('Write what you ate or drank, like "2 eggs and a coffee".'); else setText('');
    } catch (e) { setErr((e as Error).message); } finally { if (here.current) setBusy(false); }
  };
  const photo = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    let url = '';
    try {
      const t = tab.current ?? (tab.current = await loadTable()), picture = await square(f);
      url = picture.toDataURL('image/jpeg', 0.8);
      setDialog({ d: 'photo', url, seen: null });
      const seen = await see(picture, t, (mb) => { if (here.current) setDialog((d) => (d?.d === 'photo' ? { ...d, mb } : d)); });
      if (here.current) setDialog((d) => (d?.d === 'photo' ? { d: 'photo', url, seen } : d));
    } catch (e) {
      const m = (e as Error).message;
      if (here.current) setDialog((d) => (d?.d === 'photo' ? { ...d, seen: [], err: m } : d)); if (!url) setErr(m);
    }
  };
  const pick = async (s: Seen) => {
    if (!s.food) { setDialog({ d: 'own', name: s.dish, drink: false }); return; }
    try { const [e] = await keep([entryOf(s.food, s.food.usual, when(), day)]); setDialog({ d: 'edit', e }); } catch (e) { setDialog(null); setErr((e as Error).message); }
  };

  const foods = mine.filter((e) => !e.drink), drinks = mine.filter((e) => e.drink);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal food" role="dialog" aria-label="Food" data-food={list ? 'ready' : 'wait'} onClick={(e) => e.stopPropagation()}>
        <header>
          <b>Food</b>
          <nav className="fdday" aria-label="Day">
            <button className="round flat" name="food-prev" aria-label="The day before" onClick={() => { if (isGuest()) needAccount('A diary over the days is kept in the GateCape app, with a free account.'); else setDay(shift(day, -1)); }}><Icon d={F.left} /></button>
            <span data-day={day} aria-live="polite">{dayWords(day, today)}</span>
            <button className="round flat" name="food-next" aria-label="The day after" disabled={day >= today} onClick={() => setDay(shift(day, 1))}><Icon d={F.right} /></button>
          </nav>
          <button className="round flat" name="food-me" aria-label="About you" title="About you" onClick={() => setDialog({ d: 'me' })}><Icon d={F.person} /></button>
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          <form className="fdadd" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <input name="food-text" value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder="2 eggs, toast with butter, coffee" aria-label="What did you eat or drink?" autoComplete="off" enterKeyHint="done" />
            <button type="submit" name="food-add" disabled={busy || !text.trim()}>Add</button>
            <button type="button" className="secondary fdcam" name="food-photo" aria-label="Recognise a photo" title="Recognise a photo" onClick={() => { if (isGuest()) needAccount('Recognising a photo works in the GateCape app, with a free account.'); else file.current?.click(); }}><Icon d={F.cam} /></button>
            <input ref={file} type="file" name="food-file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void photo(f); }} />
          </form>
          {err && <p className="error small" role="alert">{err}</p>}
          {missing.map((m) => <p key={m} className="small fdmiss" role="status">The table has no "{m}". <button className="link" name="food-own" onClick={() => { setMissing((l) => l.filter((x) => x !== m)); setDialog({ d: 'own', name: m, drink: false }); }}>Add it with your own numbers</button></p>)}

          {!known(me) && <p className="small muted fdhint">The numbers below are for an average adult. <button className="link" name="food-me-hint" onClick={() => setDialog({ d: 'me' })}>Say your weight, height and age</button> for your own.</p>}
          <Balance total={total} need={need} late={late} />
          {advice.length > 0 && <ul className="fdadvice" aria-label="Advice">{advice.map((a) => <li key={a.about} data-way={a.way} data-about={a.about}><b>{a.way === 'high' ? 'Too much' : a.way === 'low' ? 'Too little' : 'Good'}</b><span>{a.words}</span></li>)}</ul>}
          {blood && <Blood c={blood} at={seenAt} live={day === today} limit={limit} legal={legal} fresh={!!me.fresh} onCountry={() => setDialog({ d: 'me' })} />}

          <Part title="Food" icon={F.plate} list={foods} empty="Nothing eaten yet." onOpen={(e) => setDialog({ d: 'edit', e })} />
          <Part title="Drinks" icon={F.glass} list={drinks} empty="Nothing to drink yet." onOpen={(e) => setDialog({ d: 'edit', e })} />
          <p className="small muted">Numbers per food: <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">USDA FoodData Central</a>, survey foods 2021-2023. Daily values: EFSA and WHO for healthy adults. They are averages and no medical advice. Your diary stays on your devices.</p>
        </div>
      </div>
      {dialog?.d === 'edit' && <Edit e={dialog.e} table={tab.current} onClose={() => setDialog(null)} onSave={async (e) => { await keep([e]); setDialog(null); }} onDrop={async (e) => { await dropEntries([e]); await load(day); setDialog(null); }} />}
      {dialog?.d === 'own' && <Own name={dialog.name} at={when()} day={day} onClose={() => setDialog(null)} onSave={async (e) => { await keep([e]); setDialog(null); }} />}
      {dialog?.d === 'me' && <About me={me} onClose={() => setDialog(null)} onSave={async (m) => { await writeMe(m); setMe(m); setDialog(null); }} />}
      {dialog?.d === 'photo' && <Photo p={dialog} onClose={() => setDialog(null)} onPick={pick} onType={() => setDialog(null)} />}
    </div>
  );
}

// ---------- the balance of the day ----------
interface Meter { key: string; name: string; value: number; unit: string; min?: number; max?: number; digits?: number }
function Balance({ total, need, late }: { total: number[]; need: Needs; late: boolean }) {
  const kcal = Math.round(total[N.kcal]), over = kcal > need.kcal * 1.1;
  const meters: Meter[] = [
    { key: 'fat', name: 'Fat', value: total[N.fat], unit: 'g', min: need.fatMin, max: need.fatMax },
    { key: 'sat', name: 'of it saturated', value: total[N.sat], unit: 'g', max: need.satMax },
    { key: 'carbs', name: 'Carbohydrates', value: total[N.carbs], unit: 'g' },
    { key: 'sugar', name: 'of them sugar', value: total[N.sugar], unit: 'g', max: need.sugarMax },
    { key: 'protein', name: 'Protein', value: total[N.protein], unit: 'g', min: need.protein },
    { key: 'fibre', name: 'Fibre', value: total[N.fibre], unit: 'g', min: need.fibre },
    { key: 'salt', name: 'Salt', value: salt(total[N.sodium]), unit: 'g', max: need.saltMax, digits: 1 },
    { key: 'water', name: 'Water, from food and drinks', value: total[N.water] / 1000, unit: 'l', min: need.water / 1000, digits: 1 },
    ...(total[N.caffeine] > 0 ? [{ key: 'caffeine', name: 'Caffeine', value: total[N.caffeine], unit: 'mg', max: need.caffeineMax }] : []),
    ...(total[N.alcohol] > 0 ? [{ key: 'alcohol', name: 'Alcohol', value: total[N.alcohol], unit: 'g' }] : []),
  ];
  return (
    <section className="fdbalance" aria-label="Balance of the day">
      <div className="fdenergy" data-state={over ? 'over' : 'in'}>
        <p><b data-kcal={kcal}>{kcal.toLocaleString('en')}</b> of about {need.kcal.toLocaleString('en')} kcal{over && <em> · over</em>}</p>
        <div className="fdbar" role="img" aria-label={`${kcal} of ${need.kcal} kcal`}><i style={{ width: `${Math.min(100, (kcal / (need.kcal * 1.25)) * 100)}%` }} /><u style={{ left: '80%' }} /></div>
      </div>
      <div className="fdmeters">{meters.map((m) => <MeterRow key={m.key} m={m} late={late} />)}</div>
    </section>
  );
}
/**
 * One nutrient: its amount in words, and a bar where a day's value is known. The bar is as long as the amount against
 * the scale's end, with a mark at each value of the day (at least, at most). Whether it is too much or too little is
 * also said in a word, never by the colour alone.
 */
function MeterRow({ m, late }: { m: Meter; late: boolean }) {
  const end = (m.max ?? m.min ?? 0) * (m.max ? 1.25 : 1.5), show = (x: number) => (m.digits ? x.toFixed(m.digits) : String(Math.round(x)));
  const state = m.max !== undefined && m.value > m.max ? 'over' : m.min !== undefined && m.value < m.min && late && m.value > 0 ? 'under' : 'in';
  const goal = m.min !== undefined && m.max !== undefined ? `${show(m.min)} to ${show(m.max)} ${m.unit}` : m.max !== undefined ? `at most ${show(m.max)} ${m.unit}` : m.min !== undefined ? `at least ${show(m.min)} ${m.unit}` : '';
  return (
    <div className="fdmeter" data-meter={m.key} data-state={state} title={goal ? `${m.name}: ${show(m.value)} ${m.unit}, ${goal} a day` : undefined}>
      <span className="fdname">{m.name}</span>
      <span className="fdvalue"><b>{show(m.value)} {m.unit}</b>{goal && <span className="muted"> · {goal}</span>}{state !== 'in' && <em> · {state === 'over' ? 'over' : 'low'}</em>}</span>
      {end > 0 && <div className="fdbar" aria-hidden="true"><i style={{ width: `${Math.min(100, (m.value / end) * 100)}%` }} />{m.min !== undefined && <u style={{ left: `${(m.min / end) * 100}%` }} />}{m.max !== undefined && <u style={{ left: `${(m.max / end) * 100}%` }} />}</div>}
    </div>
  );
}

// ---------- alcohol ----------
/**
 * The estimate of the alcohol in the blood: the level now, until when it is over the country's limit and until when
 * any is left, both by the careful course, and the course over the hours as a line. Whatever the numbers say, the
 * words end with "do not drive anyway": this is an estimate from averages and no measurement.
 */
function Blood({ c, at, live, limit, legal, fresh, onCountry }: { c: Course; at: number; live: boolean; limit?: Limit; legal?: number; fresh: boolean; onCountry: () => void }) {
  const gone = c.high < 0.005, overNow = legal !== undefined && c.high > legal;
  const whenWords = (t: number) => `${hm(t)}${dayOf(t) !== dayOf(at) ? (t > at ? ' tomorrow' : ' the day before') : ''}`;
  return (
    <section className="fdblood" aria-label="Alcohol in the blood" data-bac={c.now.toFixed(2)} data-over={overNow ? 'yes' : 'no'}>
      <h3>Alcohol in the blood <span className="fdrough">rough estimate</span></h3>
      {live && <p className="fdnow"><b>{gone ? 'about 0' : `about ${mille(c.now)}`}</b>{!gone && <span className="muted"> now, likely between {c.low.toFixed(1)} and {c.high.toFixed(1)}</span>}</p>}
      {!live && <p className="fdnow"><b>up to about {mille(c.top)}</b><span className="muted"> at {hm(c.topAt)}</span></p>}
      <Curve c={c} at={at} live={live} legal={legal} />
      {limit && legal !== undefined
        ? <p data-limit={legal}>Limit for driving in {limit.name}: <b>{limitWords(limit, legal)}</b>{fresh && limit.fresh !== undefined ? ' for new drivers' : ''}{limit.note ? `. ${limit.note}` : ''} <button className="link" name="food-country" onClick={onCountry}>Change</button></p>
        : <p><button className="link" name="food-country" onClick={onCountry}>Choose your country</button> to see its limit for driving.</p>}
      {live && !gone && <p data-until>
        {legal !== undefined && c.under && <>By this estimate you may be <b>over that limit until about {whenWords(c.under)}</b>. </>}
        {legal !== undefined && !c.under && legal > 0 && <>By this estimate you are under that limit, but not sober. </>}
        {c.clear && <>Alcohol may be in your blood until about {whenWords(c.clear)}.</>}
      </p>}
      {live && gone && <p data-until>By this estimate the alcohol is gone. If you still feel it, it is not.</p>}
      <p className="fdwarn" role="note"><b>This is rough. Do not drive anyway.</b> It is reckoned from averages (Widmark's formula) and measures nothing: food, tiredness, medicines and your own body can make the real level much higher, and you can be unfit to drive below any limit.{limit ? ` Limits as listed on ${LIMITS_READ}; laws change.` : ''}</p>
    </section>
  );
}
/** The course as a line over the hours: the middle estimate, the careful one above it, the limit across, and now. */
function Curve({ c, at, live, legal }: { c: Course; at: number; live: boolean; legal?: number }) {
  const W = 600, H = 170, L = 34, R = 10, T = 12, B = 24, box = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const from = c.line[0].t, until = Math.max(c.line[c.line.length - 1].t, from + 3_600_000);
  const top = Math.max(0.3, ...c.line.map((p) => p.high), (legal ?? 0) * 1.15), peak = Math.ceil(top * 5) / 5;
  const x = (t: number) => L + ((t - from) / (until - from)) * (W - L - R), y = (v: number) => T + (1 - v / peak) * (H - T - B);
  const path = (k: 'mid' | 'high') => c.line.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
  const hours: number[] = [], span = until - from, every = span > 16 * 3_600_000 ? 4 : span > 7 * 3_600_000 ? 2 : 1;
  for (let t = Math.ceil(from / 3_600_000) * 3_600_000; t <= until; t += 3_600_000) if (new Date(t).getHours() % every === 0) hours.push(t);
  const levels = [0, peak / 2, peak];
  const point = hover === null ? null : c.line.reduce((a, p) => (Math.abs(p.t - hover) < Math.abs(a.t - hover) ? p : a));
  const move = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(), t = from + ((((e.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (until - from); setHover(Math.min(until, Math.max(from, t))); };
  return (
    <figure className="fdcurve">
      <svg ref={box} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Estimated alcohol in the blood from ${hm(from)} to ${hm(until)}, highest about ${mille(c.top)} at ${hm(c.topAt)}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        {levels.map((v) => <g key={v}><line className="fdgrid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text className="fdtick" x={L - 6} y={y(v) + 4} textAnchor="end">{v.toFixed(1)}</text></g>)}
        {hours.map((t) => <text key={t} className="fdtick" x={x(t)} y={H - 6} textAnchor="middle">{hm(t)}</text>)}
        {legal !== undefined && legal > 0 && <g><line className="fdlimit" x1={L} x2={W - R} y1={y(legal)} y2={y(legal)} /><text className="fdtick fdlimitname" x={W - R} y={y(legal) - 5} textAnchor="end">limit {legal.toFixed(1)}</text></g>}
        <path className="fdhigh" d={path('high')} />
        <path className="fdmid" d={path('mid')} />
        {live && at >= from && at <= until && <g><line className="fdnowline" x1={x(at)} x2={x(at)} y1={T} y2={H - B} /><circle className="fddot" cx={x(at)} cy={y(c.now)} r="5" /></g>}
        {point && <g><line className="fdcross" x1={x(point.t)} x2={x(point.t)} y1={T} y2={H - B} /><circle className="fddot" cx={x(point.t)} cy={y(point.mid)} r="4" /></g>}
      </svg>
      {point && <p className="fdtip" style={{ left: `${(x(point.t) / W) * 100}%` }} data-side={x(point.t) > W * 0.6 ? 'left' : 'right'}><b>{hm(point.t)}</b> about {mille(point.mid)}, at most about {mille(point.high)}</p>}
      <figcaption className="small muted"><span className="fdkey mid" /> likely <span className="fdkey high" /> careful (slow body, nothing lost) · per mille over the hours</figcaption>
    </figure>
  );
}

// ---------- the lists ----------
function Part({ title, icon, list, empty, onOpen }: { title: string; icon: ReactNode; list: Entry[]; empty: string; onOpen: (e: Entry) => void }) {
  const kcal = Math.round(list.reduce((a, e) => a + e.n[N.kcal], 0));
  return (
    <section className="fdpart" aria-label={title} data-part={title.toLowerCase()}>
      <h3><Icon d={icon} size={18} />{title}{list.length > 0 && <span className="muted">{kcal.toLocaleString('en')} kcal</span>}</h3>
      {!list.length && <p className="muted small">{empty}</p>}
      {list.map((e) => (
        <button key={e.id} className="fdrow" name="food-row" onClick={() => onOpen(e)}>
          <time>{hm(e.t)}</time>
          <span className="grow"><span className="fdtitle">{e.name}</span><span className="small muted">{amountOf(e)}{e.n[N.alcohol] > 0.5 ? ` · ${round(e.n[N.alcohol])} g alcohol` : ''}</span></span>
          <b>{Math.round(e.n[N.kcal])}</b>
        </button>
      ))}
    </section>
  );
}

// ---------- changing an entry ----------
const timeOf = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const atTime = (day: string, hhmm: string, was: number) => { const m = /^(\d\d):(\d\d)$/.exec(hhmm); return m ? new Date(`${day}T${m[1]}:${m[2]}:00`).getTime() : was; };
function Edit({ e, table, onClose, onSave, onDrop }: { e: Entry; table: Table | null; onClose: () => void; onSave: (e: Omit<Entry, 'v'>) => Promise<void>; onDrop: (e: Entry) => Promise<void> }) {
  const [food, setFood] = useState<TableFood | null>(() => (e.f !== undefined && table?.foods[e.f]?.name === e.name ? table.foods[e.f] : null));
  const [amount, setAmount] = useState(String(Math.round(e.ml ?? e.g)));
  const [time, setTime] = useState(timeOf(e.t));
  const [look, setLook] = useState<string | null>(null);
  const [vol, setVol] = useState(() => (food && food.n[N.alcohol] > 0.3 ? String(round(((e.n[N.alcohol] / e.g) * 100 * perMl(food)) / 0.789)) : ''));
  const [err, setErr] = useState<string | null>(null);
  const drink = food ? food.drink : !!e.drink, per = food ? perMl(food) : e.ml ? e.g / e.ml : 1;
  const grams = (+amount.replace(',', '.') || 0) * (drink ? per : 1);
  const found = useMemo(() => (look && table ? find(table.foods, look, 8, true) : []), [look, table]);
  // What this amount holds: from the table's food, or the entry's own numbers scaled to the new weight.
  const n = useMemo(() => {
    const base = food ? food.n.map((x) => (x * grams) / 100) : e.n.map((x) => (x * grams) / e.g);
    const v = +vol.replace(',', '.');
    if (food && food.n[N.alcohol] > 0.3 && v >= 0 && v <= 96 && vol !== '') {
      // Another strength than the table's: the alcohol changes, and its 7 kcal a gram with it.
      const alcohol = ((v * 0.789) / per) * (grams / 100);
      base[N.kcal] = Math.max(0, base[N.kcal] + (alcohol - base[N.alcohol]) * 7); base[N.alcohol] = alcohol;
    }
    return base;
  }, [food, grams, vol, e, per]);
  const save = async () => {
    if (!(grams >= 1 && grams <= 20_000)) { setErr('Give an amount between 1 and 20,000.'); return; }
    try { await onSave({ id: e.id, day: e.day, t: atTime(e.day, time, e.t), name: food ? food.name : e.name, g: Math.round(grams), ...(drink ? { ml: Math.round(grams / per), drink: true as const } : {}), n, ...(food ? { f: food.i } : {}) }); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="backdrop top fdover" onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog" role="dialog" aria-label="Entry" onClick={(x) => x.stopPropagation()}>
        <header><b>{drink ? 'Drink' : 'Food'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {look === null
            ? <p className="fdwhat"><b data-entry-name>{food ? food.name : e.name}</b>{table && <button className="link" name="food-change" onClick={() => setLook('')}>Not this? Change</button>}</p>
            : <>
              <input name="food-look" autoFocus value={look} onChange={(x) => setLook(x.target.value)} placeholder="Type the food or drink" aria-label="Find another food" autoComplete="off" />
              <div className="fdfound">{found.map((f) => <button key={f.i} name="food-pick" className="fdrow" onClick={() => { setFood(f); setLook(null); setAmount(String(Math.round(f.drink ? f.usual / perMl(f) : f.usual))); setVol(f.n[N.alcohol] > 0.3 ? String(strength(f)) : ''); }}><span className="grow"><span className="fdtitle">{f.name}</span></span><b>{Math.round(f.n[N.kcal])}</b><span className="small muted">kcal in 100 g</span></button>)}{look.trim().length > 1 && !found.length && <p className="small muted">Nothing like that in the table.</p>}</div>
            </>}
          <div className="fdtwo">
            <label className="field"><span className="small muted">Amount, {drink ? 'ml' : 'g'}</span><input name="food-amount" inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value)} /></label>
            <label className="field"><span className="small muted">Time</span><input name="food-time" type="time" value={time} onChange={(x) => setTime(x.target.value)} /></label>
            {vol !== '' && <label className="field"><span className="small muted">Strength, % vol.</span><input name="food-vol" inputMode="decimal" value={vol} onChange={(x) => setVol(x.target.value)} /></label>}
          </div>
          {food && food.portions.length > 0 && <div className="fdchips" role="group" aria-label="Usual amounts">{food.portions.map(([words, g]) => <button key={words} name="food-portion" className="secondary" aria-pressed={Math.abs(g - grams) < 1} onClick={() => setAmount(String(Math.round(drink ? g / per : g)))}>{words.replace(/^1 /, '')}<span className="muted"> {Math.round(drink ? g / per : g)} {drink ? 'ml' : 'g'}</span></button>)}</div>}
          <p className="fdsum" data-entry-kcal={Math.round(n[N.kcal])}><b>{Math.round(n[N.kcal])} kcal</b> · protein {round(n[N.protein])} g · fat {round(n[N.fat])} g · carbohydrates {round(n[N.carbs])} g, of them sugar {round(n[N.sugar])} g{n[N.alcohol] > 0.5 ? ` · alcohol ${round(n[N.alcohol])} g` : ''}</p>
          {err && <p className="error small" role="alert">{err}</p>}
          <div className="row fdbuttons"><button className="danger" name="food-delete" onClick={() => void onDrop(e)}>Delete</button><span className="grow" /><button name="food-save" onClick={() => void save()}>Save</button></div>
        </div>
      </div>
    </div>
  );
}

/** Something the table does not have, with the numbers from its package. */
function Own({ name, at, day, onClose, onSave }: { name: string; at: number; day: string; onClose: () => void; onSave: (e: Omit<Entry, 'v'>) => Promise<void> }) {
  const [v, setV] = useState({ name, amount: '', kcal: '', protein: '', fat: '', carbs: '', sugar: '', vol: '' });
  const [drink, setDrink] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const num = (s: string) => (s.trim() === '' ? 0 : +s.replace(',', '.'));
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    const g = num(v.amount), per = [num(v.kcal), num(v.protein), num(v.fat), num(v.carbs), num(v.sugar), num(v.vol)];
    if (!v.name.trim()) { setErr('Give it a name.'); return; }
    if (!(g >= 1 && g <= 20_000)) { setErr('Give an amount between 1 and 20,000.'); return; }
    if (per.some((x) => !Number.isFinite(x) || x < 0) || per[0] > 900 || per.slice(1, 5).some((x) => x > 100) || per[5] > 96 || per[4] > per[3] + 0.01) { setErr('These numbers cannot be right for 100 g. Check them against the package.'); return; }
    const alcohol = drink ? per[5] * 0.789 : 0, water = drink ? Math.max(0, 100 - per[3] - per[1] - per[2] - alcohol) : 0;
    const n = [per[0], per[1], per[2], 0, per[3], per[4], 0, 0, alcohol, water, 0].map((x) => (x * g) / 100);
    try { await onSave({ id: crypto.randomUUID(), day, t: at, name: v.name.trim().slice(0, NAME_MAX), g: Math.round(g), ...(drink ? { ml: Math.round(g), drink: true as const } : {}), n }); } catch (x) { setErr((x as Error).message); }
  };
  const field = (k: keyof typeof v, label: string, mode: 'decimal' | 'text' = 'decimal') => <label className="field"><span className="small muted">{label}</span><input name={`own-${k}`} inputMode={mode} value={v[k]} onChange={set(k)} /></label>;
  return (
    <div className="backdrop top fdover" onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog" role="dialog" aria-label="Your own food" onClick={(x) => x.stopPropagation()}>
        <header><b>Your own numbers</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <p className="small muted">For what the table does not have. The numbers for 100 {drink ? 'ml' : 'g'} are on the package.</p>
          {field('name', 'Name', 'text')}
          <div className="seg" role="group" aria-label="Kind"><button name="own-food" className={drink ? '' : 'on'} aria-pressed={!drink} onClick={() => setDrink(false)}>Food</button><button name="own-drink" className={drink ? 'on' : ''} aria-pressed={drink} onClick={() => setDrink(true)}>Drink</button></div>
          <div className="fdtwo">{field('amount', `Amount, ${drink ? 'ml' : 'g'}`)}{field('kcal', `kcal in 100 ${drink ? 'ml' : 'g'}`)}{field('protein', 'Protein, g')}{field('fat', 'Fat, g')}{field('carbs', 'Carbohydrates, g')}{field('sugar', 'of them sugar, g')}{drink && field('vol', 'Alcohol, % vol.')}</div>
          {err && <p className="error small" role="alert">{err}</p>}
          <div className="row fdbuttons"><span className="grow" /><button name="own-save" onClick={() => void save()}>Add</button></div>
        </div>
      </div>
    </div>
  );
}

// ---------- about the person ----------
function About({ me, onClose, onSave }: { me: Me; onClose: () => void; onSave: (m: Me) => Promise<void> }) {
  const [m, setM] = useState<Me>(me);
  const [kg, setKg] = useState(me.kg ? String(me.kg) : ''), [cm, setCm] = useState(me.cm ? String(me.cm) : ''), [born, setBorn] = useState(me.born ? String(me.born) : '');
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const w = +kg.replace(',', '.'), h = +cm.replace(',', '.'), y = +born, year = new Date().getFullYear();
    if (kg && !(w >= 25 && w <= 400)) { setErr('The weight is in kilograms, 25 to 400.'); return; }
    if (cm && !(h >= 100 && h <= 260)) { setErr('The height is in centimetres, 100 to 260.'); return; }
    if (born && !(Number.isInteger(y) && y >= 1900 && y <= year)) { setErr('The year of birth has four digits.'); return; }
    const { kg: _k, cm: _c, born: _b, ...rest } = m;
    try { await onSave({ ...rest, ...(kg ? { kg: w } : {}), ...(cm ? { cm: h } : {}), ...(born ? { born: y } : {}) }); } catch (x) { setErr((x as Error).message); }
  };
  const limit = limitOf(m.country);
  return (
    <div className="backdrop top fdover" onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog" role="dialog" aria-label="About you" onClick={(x) => x.stopPropagation()}>
        <header><b>About you</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <p className="small muted">For what you need in a day and for the alcohol estimate. It stays on your devices, encrypted; GateCape's server cannot read it.</p>
          <div className="seg" role="group" aria-label="Body"><button name="me-f" className={m.sex === 'f' ? 'on' : ''} aria-pressed={m.sex === 'f'} onClick={() => setM({ ...m, sex: 'f' })}>Woman</button><button name="me-m" className={m.sex === 'm' ? 'on' : ''} aria-pressed={m.sex === 'm'} onClick={() => setM({ ...m, sex: 'm' })}>Man</button></div>
          <div className="fdtwo">
            <label className="field"><span className="small muted">Weight, kg</span><input name="me-kg" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
            <label className="field"><span className="small muted">Height, cm</span><input name="me-cm" inputMode="decimal" value={cm} onChange={(e) => setCm(e.target.value)} /></label>
            <label className="field"><span className="small muted">Year of birth</span><input name="me-born" inputMode="numeric" value={born} onChange={(e) => setBorn(e.target.value)} /></label>
          </div>
          <label className="field"><span className="small muted">How much you move</span>
            <select name="me-move" value={m.move ?? 2} onChange={(e) => setM({ ...m, move: +e.target.value as Me['move'] })}><option value={1}>Mostly sitting</option><option value={2}>Some movement, sport once or twice a week</option><option value={3}>Active, sport most days</option><option value={4}>Very active, or hard physical work</option></select>
          </label>
          <label className="field"><span className="small muted">Country, for its alcohol limit for driving</span>
            <select name="me-country" value={m.country ?? ''} onChange={(e) => { const { country: _c, ...rest } = m; setM(e.target.value ? { ...rest, country: e.target.value } : rest); }}><option value="">Not chosen</option>{LIMITS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
          </label>
          {limit?.fresh !== undefined && <label className="fdcheck"><input type="checkbox" name="me-fresh" checked={!!m.fresh} onChange={(e) => { const { fresh: _f, ...rest } = m; setM(e.target.checked ? { ...rest, fresh: true } : rest); }} /><span>I am a new driver (the lower limit, {mille(limit.fresh)}, counts)</span></label>}
          {err && <p className="error small" role="alert">{err}</p>}
          <div className="row fdbuttons"><span className="grow" /><button name="me-save" onClick={() => void save()}>Save</button></div>
        </div>
      </div>
    </div>
  );
}

// ---------- a photo ----------
function Photo({ p, onClose, onPick, onType }: { p: Extract<Dialog, { d: 'photo' }>; onClose: () => void; onPick: (s: Seen) => void; onType: () => void }) {
  const [kept, setKept] = useState(true);
  useEffect(() => { void modelKept().then(setKept); }, []);
  return (
    <div className="backdrop top fdover" onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog fdphoto" role="dialog" aria-label="What is on the photo" data-photo={p.seen ? 'ready' : 'wait'} onClick={(x) => x.stopPropagation()}>
        <header><b>What is on the photo?</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <img src={p.url} alt="Your photo" />
          {!p.seen && <p className="muted" role="status">{p.mb !== undefined && p.mb < MODEL_MB - 0.5 ? `Loading the model, once: ${Math.round(p.mb)} of ${MODEL_MB} MB…` : kept ? 'Looking…' : `Loading the model, once (${MODEL_MB} MB)…`}</p>}
          {p.err && <p className="error small" role="alert">{p.err}</p>}
          {p.seen && !p.err && !p.seen.length && <p className="muted">Nothing on this photo looks like a dish the model knows.</p>}
          {p.seen?.map((s) => (
            <button key={s.dish} className="fdrow" name="food-seen" onClick={() => onPick(s)}>
              <span className="grow"><span className="fdtitle">{s.dish}</span><span className="small muted">{!s.food ? 'not in the table: add your own numbers' : s.near ? `counted as: ${s.food.name}` : s.food.name === s.dish ? `${Math.round(s.food.n[0])} kcal in 100 g` : s.food.name}</span></span>
              <span className="small muted">{Math.round(s.sure * 100)}%</span>
            </button>
          ))}
          {p.seen && <p className="small muted">The model guesses the dish and is often wrong; the amount is yours to set. The photo stays on this device and is not kept. <button className="link" name="food-type" onClick={onType}>None of these: type it</button></p>}
        </div>
      </div>
    </div>
  );
}
