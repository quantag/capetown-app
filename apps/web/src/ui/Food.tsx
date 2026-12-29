// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onToolsArrived } from '../lib/tools/changed';
import { course, type Course } from '../lib/food/alcohol';
import { advise, known, needs, salt, sum, type Me, type Needs } from '../lib/food/body';
import { find, type Food as TableFood } from '../lib/food/find';
import { LIMITS, LIMITS_READ, limitOf, type Limit } from '../lib/food/limits';
import { N } from '../lib/food/n';
import { guess, type Guess } from '../lib/food/parse';
import { mealsOf, moved, type Meal } from '../lib/food/meals';
import { takenAt } from '../lib/food/taken';
import { CHAINS_READ } from '../lib/food/chains';
import { MODEL_MB, modelKept, see, square, type Seen } from '../lib/food/photo';
import { readText } from '../lib/food/read';
import { eatenAt, receiptOf, type Receipt } from '../lib/food/receipt';
import { dayOf, isDay, dropEntries, entriesOf, newestDays, readMe, saveEntries, writeMe, NAME_MAX, type Entry } from '../lib/food/store';
import { perMl, strength, table as loadTable, type Table } from '../lib/food/table';
import { isGuest, needAccount } from '../lib/guest';
import { OWN_BAR } from '../lib/keyboard';
import { H24 } from '../lib/time';
import { Full } from './Full';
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
 * A photo of a receipt is read instead (lib/food/read.ts, lib/food/receipt.ts), and the person ticks what they had.
 *
 * What was eaten together is one meal (lib/food/meals.ts). The meals stand in the day, and all of them by day in a list of
 * their own; each one can be opened, changed, moved and deleted. A photo's own date and hour become the meal's
 * (lib/food/taken.ts); where neither the photo nor the receipt has one, the person is asked, never is it silently now.
 *
 * It is the same with an account and on the public page. There naming a photo asks for the sign-in (lib/food/photo.ts).
 */
const DAY_MS = 86_400_000, TICK_MS = 60_000, DAYS_SHOWN = 14;
/** The windows over the diary; on an iPhone room is left for its own bar above the keyboard. */
const OVER = `backdrop top fdover${OWN_BAR ? ' fdkeys' : ''}`;
const F = {
  cam: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.500" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.600-7 8-7s8 3 8 7" /></>,
  left: <path d="m14.500 5-7 7 7 7" />, right: <path d="m9.500 5 7 7-7 7" />,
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

type Dialog = { d: 'edit'; e: Entry } | { d: 'meal'; ids: string[] } | { d: 'own'; name: string; drink: boolean; at?: number } | { d: 'me' } | { d: 'photo'; url: string; taken?: number; seen: Seen[] | null; reading?: true; mb?: number; err?: string } | { d: 'receipt'; url: string; taken?: number; r: Receipt; photo: Blob } | null;

export default function Food({ onClose }: { guest?: boolean; onClose: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const today = dayOf(now);
  const [day, setDay] = useState(today);
  const [list, setList] = useState<Entry[] | null>(null);
  /** The list of all meals, when it is shown in place of a day. */
  const [every, setEvery] = useState<{ entries: Entry[]; more: boolean } | null>(null);
  const shownDays = useRef(0);
  const [clock, setClock] = useState<string | null>(null);
  const [me, setMe] = useState<Me>({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>(null);
  const showing = useRef<Dialog>(null); showing.current = dialog;
  const here = useRef(true), tab = useRef<Table | null>(null), file = useRef<HTMLInputElement>(null);

  // The day before is read too: a glass at eleven at night is still in the blood after midnight.
  const load = useCallback(async (d: string) => {
    try {
      const l = await entriesOf([shift(d, -1), d]), all = shownDays.current ? await newestDays(shownDays.current) : null;
      if (here.current) { setList(l); setEvery(shownDays.current ? all : null); }
    } catch (e) { if (here.current) setErr((e as Error).message); }
  }, []);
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

  /** When something typed was eaten: at the time that was set, else now on today, at noon on another day. */
  const when = () => (clock ? atTime(day, clock, noon(day)) : day === today ? Date.now() : noon(day));
  /** Saves, and shows the day it went to. */
  const keep = async (entries: Omit<Entry, 'v'>[]) => {
    const kept = await saveEntries(entries), to = kept[0]?.day ?? day;
    if (to === day || shownDays.current) await load(day); else setDay(to);
    return kept;
  };
  const showAll = (days: number) => {
    if (days && isGuest()) { needAccount('A diary over the days is kept in the GateCape app, with a free account.'); return; }
    shownDays.current = days; setClock(null); setMissing([]); setErr(null);
    if (!days) setEvery(null);
    if (day === today) void load(day); else setDay(today);
  };
  const openDay = (d: string) => { showAll(0); setDay(d); };
  const add = async () => {
    const typed = text.trim();
    if (!typed || busy) return;
    setBusy(true); setErr(null); setMissing([]);
    try {
      const t = tab.current ?? (tab.current = await loadTable()), got = guess(t.foods, typed), at = when();
      const found = got.filter((g) => g.food);
      if (found.length) await keep(found.map((g, i) => entryOf(g.food!, g.grams, at + i, day)));
      setMissing(got.filter((g) => !g.food).map((g) => g.text)); if (found.length) setClock(null);
      if (!got.length) setErr('Write what you ate or drank, like "2 eggs and a coffee".'); else setText('');
    } catch (e) { setErr((e as Error).message); } finally { if (here.current) setBusy(false); }
  };
  /** A photo: a receipt is read; anything else is looked at as a dish. `dish`: the person said that it is no receipt. */
  const photo = async (f: Blob | undefined, dish = false) => {
    if (!f) return;
    setErr(null);
    let url = '';
    const mine = (d: Dialog) => d?.d === 'photo' && d.url === url;
    try {
      const t = tab.current ?? (tab.current = await loadTable()), picture = await square(f);
      const taken = await takenAt(f).catch(() => undefined), its = taken === undefined ? {} : { taken };
      url = picture.toDataURL('image/jpeg', 0.8);
      const step = (next: Dialog) => { if (here.current) setDialog((d) => (mine(d) ? next : d)); };
      setDialog({ d: 'photo', url, ...its, seen: null, ...(dish ? {} : { reading: true as const }) });
      if (!dish) {
        // A photo whose text cannot be read may still show a dish.
        const lines = await readText(f).catch((e) => { console.warn('receipt', e); return []; }), r = lines.length ? receiptOf(t.foods, lines) : null;
        if (r) { step({ d: 'receipt', url, ...its, r, photo: f }); return; }
        // Closed meanwhile: then the larger model need not be fetched.
        if (!mine(showing.current)) return;
        step({ d: 'photo', url, ...its, seen: null });
      }
      const seen = await see(picture, t, (mb) => { if (here.current) setDialog((d) => (mine(d) ? { ...(d as Extract<Dialog, { d: 'photo' }>), seen: null, mb } : d)); });
      step({ d: 'photo', url, ...its, seen });
    } catch (e) {
      const m = (e as Error).message;
      if (here.current) setDialog((d) => (d && mine(d) ? { d: 'photo', url, ...(d.d === 'photo' && d.taken !== undefined ? { taken: d.taken } : {}), seen: [], err: m } : d)); if (!url) setErr(m);
    }
  };
  /** What was ticked on a receipt goes into the diary at the time that stands in its window. */
  const addAll = async (picked: { food: TableFood; grams: number }[], at: number) => {
    await keep(picked.map((p, i) => entryOf(p.food, p.grams, at + i, dayOf(at))));
    setDialog(null);
  };
  const pick = async (s: Seen, at: number) => {
    if (!s.food) { setDialog({ d: 'own', name: s.dish, drink: false, at }); return; }
    try { const [e] = await keep([entryOf(s.food, s.food.usual, at, dayOf(at))]); setDialog({ d: 'edit', e }); } catch (e) { setDialog(null); setErr((e as Error).message); }
  };
  const drop = async (l: Entry[]) => { await dropEntries(l); await load(day); };

  const meals = useMemo(() => mealsOf(mine), [mine]), all = useMemo(() => (every ? mealsOf(every.entries) : []), [every]);
  const days = useMemo(() => [...new Set(all.map((m) => m.day))].reverse(), [all]);
  // The open meal as it is now: its entries are changed one by one from its window.
  const openMeal = dialog?.d === 'meal' ? dialog.ids : null;
  const parts = openMeal ? (every?.entries ?? list ?? []).filter((e) => openMeal.includes(e.id)).sort((a, b) => a.t - b.t) : [];
  const card = (m: Meal) => <MealCard key={m.id} m={m} onMeal={() => setDialog({ d: 'meal', ids: m.list.map((e) => e.id) })} onOpen={(e) => setDialog({ d: 'edit', e })} />;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal food" role="dialog" aria-label="Food" data-food={list ? 'ready' : 'wait'} onClick={(e) => e.stopPropagation()}>
        <header>
          <b>Food</b>
          {!every && <nav className="fdday" aria-label="Day">
            <button className="round flat" name="food-prev" aria-label="The day before" onClick={() => { if (isGuest()) needAccount('A diary over the days is kept in the GateCape app, with a free account.'); else { setClock(null); setDay(shift(day, -1)); } }}><Icon d={F.left} /></button>
            <span data-day={day} aria-live="polite">{dayWords(day, today)}</span>
            <button className="round flat" name="food-next" aria-label="The day after" disabled={day >= today} onClick={() => { setClock(null); setDay(shift(day, 1)); }}><Icon d={F.right} /></button>
          </nav>}
          <button className="round flat" name="food-me" aria-label="About you" title="About you" onClick={() => setDialog({ d: 'me' })}><Icon d={F.person} /></button>
          <Full app="food" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          <div className="seg fdviews" role="group" aria-label="What is shown"><button name="food-view-day" className={every ? '' : 'on'} aria-pressed={!every} onClick={() => { if (every) showAll(0); }}>One day</button><button name="food-view-all" className={every ? 'on' : ''} aria-pressed={!!every} onClick={() => { if (!every) showAll(DAYS_SHOWN); }}>All meals</button></div>
          <form className="fdadd" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <input name="food-text" value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder="2 eggs, toast with butter, coffee" aria-label="What did you eat or drink?" autoComplete="off" enterKeyHint="done" />
            <button type="submit" name="food-add" disabled={busy || !text.trim()}>Add</button>
            <button type="button" className="secondary fdcam" name="food-photo" aria-label="Photo of a dish or a receipt" title="Photo of a dish or a receipt" onClick={() => { if (isGuest()) needAccount('Recognising a photo works in the GateCape app, with a free account.'); else file.current?.click(); }}><Icon d={F.cam} /></button>
            <input ref={file} type="file" name="food-file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void photo(f); }} />
          </form>
          <p className="small muted fdclock">{clock === null
            ? <>Eaten {day === today ? 'now' : `${dayWords(day, today)} at 12:00`}. <button className="link" name="food-clock" onClick={() => setClock(day === today ? timeOf(Date.now()) : '12:00')}>Another time</button></>
            : <><label>Eaten {day === today ? 'today' : dayWords(day, today)} at <input type="time" name="food-at" value={clock} onChange={(e) => setClock(e.target.value)} /></label>{day === today && <button className="link" name="food-clock-now" onClick={() => setClock(null)}>Now</button>}</>}</p>
          {err && <p className="error small" role="alert">{err}</p>}
          {missing.map((m) => <p key={m} className="small fdmiss" role="status">The table has no "{m}". <button className="link" name="food-own" onClick={() => { setMissing((l) => l.filter((x) => x !== m)); setDialog({ d: 'own', name: m, drink: false }); }}>Add it with your own numbers</button></p>)}

          {every ? <>
            {!days.length && <p className="muted">No meals yet. Type what you ate, or add a photo.</p>}
            {days.map((d) => { const l = all.filter((m) => m.day === d); return (
              <section key={d} className="fdaday" data-list-day={d} aria-label={dayWords(d, today)}>
                <h3><button className="link" name="food-open-day" onClick={() => openDay(d)}>{dayWords(d, today)}{d.slice(0, 4) !== today.slice(0, 4) && ` ${d.slice(0, 4)}`}</button><span className="muted">{Math.round(l.reduce((a, m) => a + m.kcal, 0)).toLocaleString('en')} kcal</span></h3>
                {l.map(card)}
              </section>); })}
            {every.more && <button className="secondary" name="food-older" onClick={() => { shownDays.current += DAYS_SHOWN; void load(day); }}>Earlier days</button>}
          </> : <>
            {!known(me) && <p className="small muted fdhint">The numbers below are for an average adult. <button className="link" name="food-me-hint" onClick={() => setDialog({ d: 'me' })}>Say your weight, height and age</button> for your own.</p>}
            <Balance total={total} need={need} late={late}>
              <section className="fdmeals" aria-label="Meals">
                <h3><Icon d={F.plate} size={18} />Meals</h3>
                {!meals.length && <p className="muted small">Nothing eaten or drunk yet.</p>}
                {meals.map(card)}
              </section>
            </Balance>
            {advice.length > 0 && <ul className="fdadvice" aria-label="Advice">{advice.map((a) => <li key={a.about} data-way={a.way} data-about={a.about}><b>{a.way === 'high' ? 'Too much' : a.way === 'low' ? 'Too little' : 'Good'}</b><span>{a.words}</span></li>)}</ul>}
            {blood && <Blood c={blood} at={seenAt} live={day === today} limit={limit} legal={legal} fresh={!!me.fresh} onCountry={() => setDialog({ d: 'me' })} />}
          </>}
          <p className="small muted">Numbers per food: <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">USDA FoodData Central</a>, survey foods 2021-2023. McDonald's items: its numbers for Germany as of {CHAINS_READ}, what it does not state is estimated. Daily values: EFSA and WHO for healthy adults. They are averages and no medical advice. Your diary stays on your devices.</p>
        </div>
      </div>
      {openMeal && parts.length > 0 && <MealBox parts={parts} table={tab.current} today={today} onClose={() => setDialog(null)}
        onOpen={(e) => setDialog({ d: 'edit', e })}
        onAdd={async (found, m) => { const kept = await saveEntries(found.map((g, i) => entryOf(g.food!, g.grams, m.t + i, m.day))); setDialog({ d: 'meal', ids: [...openMeal, ...kept.map((e) => e.id)] }); await load(day); }}
        onMove={async (l) => { await keep(l); setDialog(null); }} onDrop={async (l) => { await drop(l); setDialog(null); }} />}
      {dialog?.d === 'edit' && <Edit e={dialog.e} table={tab.current} today={today} onClose={() => setDialog(null)} onSave={async (e) => { await keep([e]); setDialog(null); }} onDrop={async (e) => { await drop([e]); setDialog(null); }} />}
      {dialog?.d === 'own' && <Own name={dialog.name} at={dialog.at ?? when()} onClose={() => setDialog(null)} onSave={async (e) => { await keep([e]); setDialog(null); }} />}
      {dialog?.d === 'me' && <About me={me} onClose={() => setDialog(null)} onSave={async (m) => { await writeMe(m); setMe(m); setDialog(null); }} />}
      {dialog?.d === 'photo' && <Photo p={dialog} now={now} onClose={() => setDialog(null)} onPick={pick} onType={() => setDialog(null)} />}
      {dialog?.d === 'receipt' && <Bill url={dialog.url} taken={dialog.taken} r={dialog.r} table={tab.current!} now={now} onClose={() => setDialog(null)} onAdd={addAll} onDish={() => void photo(dialog.photo, true)} />}
    </div>
  );
}

// ---------- the balance of the day ----------
interface Meter { key: string; name: string; value: number; unit: string; min?: number; max?: number; digits?: number }
/** The energy, then the day's meals (`children`), then each nutrient. */
function Balance({ total, need, late, children }: { total: number[]; need: Needs; late: boolean; children: ReactNode }) {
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
  return (<>
    <section className="fdbalance" aria-label="Energy of the day">
      <div className="fdenergy" data-state={over ? 'over' : 'in'}>
        <p><b data-kcal={kcal}>{kcal.toLocaleString('en')}</b> of about {need.kcal.toLocaleString('en')} kcal{over && <em> · over</em>}</p>
        <div className="fdbar" role="img" aria-label={`${kcal} of ${need.kcal} kcal`}><i style={{ width: `${Math.min(100, (kcal / (need.kcal * 1.25)) * 100)}%` }} /><u style={{ left: '80%' }} /></div>
      </div>
    </section>
    {children}
    <section className="fdbalance" aria-label="Balance of the day">
      <div className="fdmeters">{meters.map((m) => <MeterRow key={m.key} m={m} late={late} />)}</div>
    </section>
  </>);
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

// ---------- the meals ----------
const Rows = ({ list, onOpen }: { list: Entry[]; onOpen: (e: Entry) => void }) => <>{list.map((e) => (
  <button key={e.id} className="fdrow" name="food-row" data-kind={e.drink ? 'drink' : 'food'} onClick={() => onOpen(e)}>
    <span className="grow"><span className="fdtitle">{e.name}</span><span className="small muted">{amountOf(e)}{e.n[N.alcohol] > 0.5 ? ` · ${round(e.n[N.alcohol])} g alcohol` : ''}</span></span>
    <b>{Math.round(e.n[N.kcal])}</b>
  </button>))}</>;
function MealCard({ m, onMeal, onOpen }: { m: Meal; onMeal: () => void; onOpen: (e: Entry) => void }) {
  return (
    <article className="fdmeal" data-meal={hm(m.t)} aria-label={`${m.name} at ${hm(m.t)}`}>
      <button className="fdmealhead" name="food-meal" aria-label={`Change ${m.name.toLowerCase()} at ${hm(m.t)}`} onClick={onMeal}><time>{hm(m.t)}</time><span className="grow">{m.name}</span><b>{Math.round(m.kcal).toLocaleString('en')} kcal</b><span className="fdedit">Edit</span></button>
      <Rows list={m.list} onOpen={onOpen} />
    </article>
  );
}
/** One meal: its day and time for all of it at once, its entries one by one, more for it, or all of it deleted. */
function MealBox({ parts, table, today, onClose, onOpen, onAdd, onMove, onDrop }: { parts: Entry[]; table: Table | null; today: string; onClose: () => void; onOpen: (e: Entry) => void; onAdd: (l: Guess[], m: Meal) => Promise<void>; onMove: (l: Entry[]) => Promise<void>; onDrop: (l: Entry[]) => Promise<void> }) {
  const m: Meal = { ...mealsOf(parts)[0], list: parts, kcal: parts.reduce((a, e) => a + e.n[N.kcal], 0) };
  const [day, setDay] = useState(m.day), [time, setTime] = useState(timeOf(m.t));
  const [more, setMore] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(null); try { await f(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const same = day === m.day && time === timeOf(m.t);
  const add = () => run(async () => {
    const got = table ? guess(table.foods, more) : [], found = got.filter((g) => g.food), not = got.filter((g) => !g.food).map((g) => g.text);
    if (found.length) await onAdd(found, m);
    setMore(not.join(', '));
    if (not.length || !got.length) setErr(not.length ? `The table has no "${not.join('", "')}".` : 'Write what you ate or drank, like "2 eggs and a coffee".');
  });
  const save = () => run(async () => {
    if (same) { onClose(); return; }
    const t = momentOf(day, time, today);
    if (t === null) throw new Error(WHEN_WRONG);
    await onMove(moved(m, day, t));
  });
  return (
    <div className={OVER} onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog" role="dialog" aria-label="Meal" onClick={(x) => x.stopPropagation()}>
        <header><b>{m.name}</b><span className="muted" data-meal-kcal={Math.round(m.kcal)}>{Math.round(m.kcal).toLocaleString('en')} kcal</span><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="fdtwo"><DayTime name="meal" day={day} time={time} today={today} onDay={setDay} onTime={setTime} /></div>
          <div className="fdpart"><Rows list={parts} onOpen={onOpen} /></div>
          <form className="fdadd" onSubmit={(e) => { e.preventDefault(); if (more.trim() && !busy) void add(); }}><input name="meal-more" value={more} maxLength={400} onChange={(e) => setMore(e.target.value)} placeholder="Add to this meal" aria-label="Add to this meal" autoComplete="off" enterKeyHint="done" /><button type="submit" className="secondary" name="meal-add" disabled={busy || !more.trim()}>Add</button></form>
          {err && <p className="error small" role="alert">{err}</p>}
          <div className="row fdbuttons"><button className="danger" name="meal-delete" disabled={busy} onClick={() => { if (sure) void run(() => onDrop(parts)); else setSure(true); }}>{sure ? `Delete all ${parts.length}?` : 'Delete meal'}</button><span className="grow" /><button name="meal-save" disabled={busy} onClick={() => void save()}>Save</button></div>
        </div>
      </div>
    </div>
  );
}

// ---------- changing an entry ----------
const timeOf = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const atTime = (day: string, hhmm: string, was: number) => { const m = /^(\d\d):(\d\d)$/.exec(hhmm); return m ? new Date(`${day}T${m[1]}:${m[2]}:00`).getTime() : was; };
const WHEN_WRONG = 'Give the day and the time, not later than today.';
/** A day and a time from their fields; null: one is missing or wrong, or the day is still to come. */
const momentOf = (day: string, time: string, today: string): number | null => (isDay(day) && day <= today && /^\d\d:\d\d$/.test(time) ? atTime(day, time, 0) : null);
/** The two fields for when something was eaten. A diary over the days needs the account, so on the public page there is only the time. */
function DayTime({ name, day, time, today, onDay, onTime }: { name: string; day: string; time: string; today: string; onDay: (d: string) => void; onTime: (t: string) => void }) {
  return <>
    {!isGuest() && <label className="field"><span className="small muted">Day</span><input name={`${name}-day`} type="date" max={today} value={day} onChange={(x) => onDay(x.target.value)} /></label>}
    <label className="field"><span className="small muted">Time</span><input name={`${name}-time`} type="time" value={time} onChange={(x) => onTime(x.target.value)} /></label>
  </>;
}
/** When what is on a photo was eaten: as the photo says, or the receipt, or the person, who is asked when neither does. */
function useWhen(now: number, taken?: number, printed?: number) {
  const known = taken ?? printed, [day, setDay] = useState(known === undefined ? '' : dayOf(known)), [time, setTime] = useState(known === undefined ? '' : timeOf(known));
  const today = dayOf(now), at = momentOf(day, time, today), set = (t: number) => { setDay(dayOf(t)); setTime(timeOf(t)); };
  const other = taken !== undefined && printed !== undefined && Math.abs(taken - printed) > 60_000 && at !== null && Math.abs(at - printed) >= 60_000 ? printed : undefined;
  const words = known === undefined ? <><b>When did you eat this?</b> This photo carries no date. </> : taken !== undefined ? <>Day and time are the photo's. </> : <>Day and time are the receipt's. </>;
  return { at, box: <div className="fdwhen" data-when={known === undefined ? 'asked' : taken !== undefined ? 'photo' : 'receipt'}>
    <p className="small">{words}{known === undefined && <button className="link" name="when-now" onClick={() => set(Date.now())}>Just now</button>}{other !== undefined && <button className="link" name="when-printed" onClick={() => set(other)}>Take the receipt's: {dayOf(other) === day ? '' : `${dayWords(dayOf(other), today)}, `}{hm(other)}</button>}</p>
    <div className="fdtwo"><DayTime name="when" day={day} time={time} today={today} onDay={setDay} onTime={setTime} /></div>
  </div> };
}
function Edit({ e, table, today, onClose, onSave, onDrop }: { e: Entry; table: Table | null; today: string; onClose: () => void; onSave: (e: Omit<Entry, 'v'>) => Promise<void>; onDrop: (e: Entry) => Promise<void> }) {
  const [food, setFood] = useState<TableFood | null>(() => (e.f !== undefined && table?.foods[e.f]?.name === e.name ? table.foods[e.f] : null));
  const [amount, setAmount] = useState(String(Math.round(e.ml ?? e.g)));
  const [day, setDay] = useState(e.day), [time, setTime] = useState(timeOf(e.t));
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
    const t = day === e.day && time === timeOf(e.t) ? e.t : momentOf(day, time, today);
    if (t === null) { setErr(WHEN_WRONG); return; }
    try { await onSave({ id: e.id, day, t, name: food ? food.name : e.name, g: Math.round(grams), ...(drink ? { ml: Math.round(grams / per), drink: true as const } : {}), n, ...(food ? { f: food.i } : {}) }); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className={OVER} onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog" role="dialog" aria-label="Entry" onClick={(x) => x.stopPropagation()}>
        <header><b>{drink ? 'Drink' : 'Food'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {look === null
            ? <p className="fdwhat"><b data-entry-name>{food ? food.name : e.name}</b>{table && <button className="link" name="food-change" onClick={() => setLook('')}>Not this? Change</button>}</p>
            : <>
              <p className="fdwhat"><span>Now: <b data-entry-name>{food ? food.name : e.name}</b></span><button className="link" name="food-keep" onClick={() => setLook(null)}>Keep it</button></p>
              <input name="food-look" autoFocus value={look} onChange={(x) => setLook(x.target.value)} placeholder="Type another food or drink" aria-label="Find another food" autoComplete="off" />
              <div className="fdfound">{found.map((f) => <button key={f.i} name="food-pick" className="fdrow" onClick={() => { setFood(f); setLook(null); setAmount(String(Math.round(f.drink ? f.usual / perMl(f) : f.usual))); setVol(f.n[N.alcohol] > 0.3 ? String(strength(f)) : ''); }}><span className="grow"><span className="fdtitle">{f.name}</span></span><b>{Math.round(f.n[N.kcal])}</b><span className="small muted">kcal in 100 g</span></button>)}{look.trim().length > 1 && !found.length && <p className="small muted">Nothing like that in the table.</p>}</div>
            </>}
          <div className="fdtwo">
            <label className="field"><span className="small muted">Amount, {drink ? 'ml' : 'g'}</span><input name="food-amount" inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value)} /></label>
            {vol !== '' && <label className="field"><span className="small muted">Strength, % vol.</span><input name="food-vol" inputMode="decimal" value={vol} onChange={(x) => setVol(x.target.value)} /></label>}
          </div>
          <div className="fdtwo"><DayTime name="food" day={day} time={time} today={today} onDay={setDay} onTime={setTime} /></div>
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
function Own({ name, at, onClose, onSave }: { name: string; at: number; onClose: () => void; onSave: (e: Omit<Entry, 'v'>) => Promise<void> }) {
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
    try { await onSave({ id: crypto.randomUUID(), day: dayOf(at), t: at, name: v.name.trim().slice(0, NAME_MAX), g: Math.round(g), ...(drink ? { ml: Math.round(g), drink: true as const } : {}), n }); } catch (x) { setErr((x as Error).message); }
  };
  const field = (k: keyof typeof v, label: string, mode: 'decimal' | 'text' = 'decimal') => <label className="field"><span className="small muted">{label}</span><input name={`own-${k}`} inputMode={mode} value={v[k]} onChange={set(k)} /></label>;
  return (
    <div className={OVER} onClick={(x) => { x.stopPropagation(); onClose(); }}>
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
    <div className={OVER} onClick={(x) => { x.stopPropagation(); onClose(); }}>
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
function Photo({ p, now, onClose, onPick, onType }: { p: Extract<Dialog, { d: 'photo' }>; now: number; onClose: () => void; onPick: (s: Seen, at: number) => void; onType: () => void }) {
  const [kept, setKept] = useState(true), [err, setErr] = useState<string | null>(null);
  const when = useWhen(now, p.taken);
  useEffect(() => { void modelKept().then(setKept); }, []);
  return (
    <div className={OVER} onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog fdphoto" role="dialog" aria-label="What is on the photo" data-photo={p.seen ? 'ready' : 'wait'} onClick={(x) => x.stopPropagation()}>
        <header><b>What is on the photo?</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <img src={p.url} alt="Your photo" />
          {!p.seen && <p className="muted" role="status">{p.reading ? 'Looking for a receipt…' : p.mb !== undefined && p.mb < MODEL_MB - 0.5 ? `Loading the model, once: ${Math.round(p.mb)} of ${MODEL_MB} MB…` : kept ? 'Looking…' : `Loading the model, once (${MODEL_MB} MB)…`}</p>}
          {p.err && <p className="error small" role="alert">{p.err}</p>}
          {p.seen && !p.err && !p.seen.length && <p className="muted">Nothing on this photo looks like a dish the model knows.</p>}
          {p.seen && p.seen.length > 0 && when.box}
          {err && when.at === null && <p className="error small" role="alert">{err}</p>}
          {p.seen?.map((s) => (
            <button key={s.dish} className="fdrow" name="food-seen" onClick={() => { if (when.at === null) setErr(WHEN_WRONG); else onPick(s, when.at); }}>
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

// ---------- a receipt ----------
interface Line { text: string; count: number; food: TableFood | null; amount: string; on: boolean }
/** What a receipt says: each line with the food it was taken for and its amount. The person ticks, corrects and adds. */
function Bill({ url, taken, r, table, now, onClose, onAdd, onDish }: { url: string; taken?: number; r: Receipt; table: Table; now: number; onClose: () => void; onAdd: (l: { food: TableFood; grams: number }[], at: number) => Promise<void>; onDish: () => void }) {
  const shown = (f: TableFood, g: number) => String(Math.round(f.drink ? g / perMl(f) : g));
  const [lines, setLines] = useState<Line[]>(() => r.items.map((i) => ({ text: i.text, count: i.count, food: i.food, amount: i.food ? shown(i.food, i.grams) : '', on: !!i.food && !r.shop })));
  const [open, setOpen] = useState<number | null>(null), [look, setLook] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const change = (at: number, x: Partial<Line>) => setLines((l) => l.map((o, i) => (i === at ? { ...o, ...x } : o)));
  const gramsOf = (l: Line) => (+l.amount.replace(',', '.') || 0) * (l.food ? perMl(l.food) : 1);
  const found = useMemo(() => (look.trim() ? find(table.foods, look, 6, true) : []), [look, table]);
  const picked = lines.filter((l) => l.on && l.food), kcal = Math.round(picked.reduce((a, l) => a + (l.food!.n[N.kcal] * gramsOf(l)) / 100, 0));
  const when = useWhen(now, taken, eatenAt(r, now));
  const add = async () => {
    if (picked.some((l) => !(gramsOf(l) >= 1 && gramsOf(l) <= 20_000))) { setErr('Give each amount between 1 and 20,000.'); return; }
    const at = when.at;
    if (at === null) { setErr(WHEN_WRONG); return; }
    setBusy(true); setErr(null);
    try { await onAdd(picked.map((l) => ({ food: l.food!, grams: gramsOf(l) })), at); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className={OVER} onClick={(x) => { x.stopPropagation(); onClose(); }}>
      <div className="modal fddialog fdphoto fdbill" role="dialog" aria-label="Receipt" onClick={(x) => x.stopPropagation()}>
        <header><b>Receipt</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <img src={url} alt="Your receipt" />
          <p className="small muted">{r.shop ? 'Tick what you ate or drank of this. Amounts are usual portions.' : 'Untick what was not yours. Press an item to change it.'}</p>
          {when.box}
          <ul>{lines.map((l, i) => (
            <li key={i} data-on={l.on ? 'yes' : 'no'}>
              <div className="fditem">
                <input type="checkbox" name="bill-on" aria-label={l.text} checked={l.on} disabled={!l.food} onChange={(e) => change(i, { on: e.target.checked })} />
                <button className="fdrow" name="bill-item" aria-expanded={open === i} onClick={() => { setOpen(open === i ? null : i); setLook(''); }}>
                  <span className="grow"><span className="fdtitle">{l.count > 1 ? `${l.count} \u00d7 ` : ''}{l.text}</span><span className="small muted">{l.food ? `${l.food.name} · ${l.amount || 0} ${l.food.drink ? 'ml' : 'g'}` : 'not in the table: press to find it'}</span></span>
                  {l.food && <b>{Math.round((l.food.n[N.kcal] * gramsOf(l)) / 100)}</b>}
                </button>
              </div>
              {open === i && <div className="fdfix">
                {l.food && <label className="field"><span className="small muted">Amount, {l.food.drink ? 'ml' : 'g'}</span><input name="bill-amount" inputMode="decimal" value={l.amount} onChange={(e) => change(i, { amount: e.target.value })} /></label>}
                {l.food && l.food.portions.length > 0 && <div className="fdchips" role="group" aria-label="Usual amounts">{l.food.portions.map(([words, g]) => <button key={words} name="bill-portion" className="secondary" aria-pressed={Math.abs(g * l.count - gramsOf(l)) < 1} onClick={() => change(i, { amount: shown(l.food!, g * l.count) })}>{l.count > 1 ? `${l.count} \u00d7 ` : ''}{words.replace(/^1 /, '')}</button>)}</div>}
                <input name="bill-look" value={look} onChange={(e) => setLook(e.target.value)} placeholder={l.food ? 'Another food or drink' : 'Type the food or drink'} aria-label="Find another food" autoComplete="off" />
                {found.length > 0 && <div className="fdfound">{found.map((f) => <button key={f.i} name="bill-pick" className="fdrow" onClick={() => { change(i, { food: f, amount: shown(f, f.usual * l.count), on: true }); setOpen(null); setLook(''); }}><span className="grow"><span className="fdtitle">{f.name}</span></span><span className="small muted">{Math.round(f.n[N.kcal])} kcal in 100 g</span></button>)}</div>}
                {look.trim().length > 1 && !found.length && <p className="small muted">Nothing like that in the table.</p>}
              </div>}
            </li>
          ))}</ul>
          {err && <p className="error small" role="alert">{err}</p>}
          <p className="small muted">The photo stays on this device and is not kept. <button className="link" name="bill-dish" onClick={onDish}>Not a receipt? Name the dish</button></p>
          <div className="row fdbuttons"><span className="grow muted" data-bill-kcal={kcal}>{kcal.toLocaleString('en')} kcal</span><button name="bill-add" disabled={busy || !picked.length} onClick={() => void add()}>{picked.length ? `Add ${picked.length}` : 'Add'}</button></div>
        </div>
      </div>
    </div>
  );
}
