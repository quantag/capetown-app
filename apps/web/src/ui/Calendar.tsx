// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { dbName } from '../lib/accounts';
import type { Conversation, Message } from '../lib/engine';
import { engine, useEngine } from '../lib/host';
import { needAccount } from '../lib/guest';
import { SCHED_MINS, schedJoinable } from '../lib/sched';
import { addDays, addMonths, columns, dayKey, dayStart, linkIn, midnight, NOTE_MAX, occDay, occurrences, PLACE_MAX, TITLE_MAX, weekOf, weekStart, type CalEvent, type Repeat } from '../lib/calendar/dates';
import { writeIcs } from '../lib/calendar/ics';
import { calendarEvents, dropEvent, loadCalendar, putEvent } from '../lib/calendar/store';
import { daysIn, nameOf, ownName, type Card } from '../lib/contacts/card';
import { loadCards } from '../lib/contacts/store';
import { loadTasks, taskEntries } from '../lib/tasks/store';
import { isList, type Task } from '../lib/tasks/tasks';
import { clock } from '../lib/time';
import { Full } from './Full';
import { Avatar } from './Avatar';
import CalendarFile, { saveIcs } from './CalendarFile';
import CalendarSubs, { type Followed } from './CalendarSubs';
import type { Secret } from '../lib/calendar/follow';
import { AGAIN_MS, STALE_MS, subGot, subs, type Sub } from '../lib/calendar/subs';
import { onToolsArrived } from '../lib/tools/changed';
import { I, Icon } from './icons';
import { convAvatar, convTitle } from './convNames';
import { go, onGo, takeCalendarAt } from './profileBus';
import { dateField, lengthText, momentOf, SchedCard, ScheduleForm, timeField } from './Schedule';
import './calendar.css';

/**
 * The Calendar, a tool in Apps: the scheduled calls of all chats, which come here by themselves, and events of the
 * person's own. A call is not copied: the calendar shows the message in the chat, so a change there is a change here.
 * What an event is and when it takes place is in lib/calendar; this file is the window.
 */
type View = 'month' | 'week' | 'day' | 'list';
interface Item {
  key: string; title: string; start: number; end: number; allDay: boolean; colour: number; off: boolean;
  call?: { conv: Conversation; m: Message };
  event?: CalEvent;
  /** A birthday or another day of a card in Contacts: it leads to the card. */
  card?: { id: string; what: string };
  /** From a calendar of another service that the person follows: read-only. */
  sub?: Sub;
  /** A task with a due day (the Tasks tool): shown on that day, and opened there. */
  task?: Task;
}
type Dialog = { d: 'new'; at: number; allDay?: boolean } | { d: 'chat'; at: number } | { d: 'schedule'; at: number; conv: Conversation } | { d: 'event'; at: number; from?: CalEvent; allDay?: boolean } | { d: 'show'; item: Item } | { d: 'file' } | { d: 'subs' } | { d: 'read'; file: File };

const HOUR = 48, LIST_DAYS = 60;
const VIEW_KEY = () => `${dbName()}.calview`;
const firstDay = weekStart();
const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString([], o);
const longDay = (t: number) => fmt(t, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
/** The next full hour on that day: today it lies ahead, on another day it is 9:00. */
function goodTime(day: number): number {
  const now = new Date();
  if (dayKey(day) !== dayKey(now)) { const d = new Date(day); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9).getTime(); }
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1).getTime();
}
const touches = (i: Item, day: number) => { const next = addDays(day, 1); return i.start < next && (i.end > day || i.start >= day); };
const timeText = (i: Item) => (i.allDay ? 'All day' : i.end > i.start ? `${clock(i.start)} \u2013 ${clock(i.end)}` : clock(i.start));

function useWide(): boolean {
  const q = '(min-width: 761px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), l = () => setWide(m.matches); m.addEventListener('change', l); return () => m.removeEventListener('change', l); }, []);
  return wide;
}

export default function Calendar({ guest = false, onClose }: { /** On the public page, with no account: own events are drafts in the browser; calls and other people's calendars need the account. */ guest?: boolean; onClose: () => void }) {
  const version = useEngine(), wide = useWide();
  const [now, setNow] = useState(Date.now());
  const [picked, setPicked] = useState<View>(() => { const v = localStorage.getItem(VIEW_KEY()); return v === 'week' || v === 'day' || v === 'list' ? v : 'month'; });
  // Seven columns with hours do not fit on a phone.
  const view = picked === 'week' && !wide ? 'day' : picked;
  const [day, setDay] = useState(() => midnight(takeCalendarAt() ?? Date.now()));
  const [calls, setCalls] = useState<{ conv: Conversation; m: Message }[]>([]);
  const [ready, setReady] = useState(false), [tasksIn, setTasksIn] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);
  useEffect(() => onGo((g) => { if (g.to === 'calendar') { const at = takeCalendarAt(); if (at) setDay(midnight(at)); } }), []);
  useEffect(() => { loadCalendar().then(() => engine.askCalendar()).catch((e) => setError(e.message)); }, []);
  // The tasks come through the engine, as in their own tool. Without them the calendar is still a calendar.
  useEffect(() => { let on = true; engine.tasksStore().then(() => loadTasks()).then(() => on && setTasksIn(true)).catch(console.warn); return () => { on = false; }; }, []);
  // Birthdays and other days from Contacts. They are read from the cards each time, never copied into the calendar.
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => { let on = true; loadCards().then((c) => on && setCards(c)).catch(console.warn); return () => { on = false; }; }, [version]);
  useEffect(() => {
    let on = true;
    Promise.all([engine.scheduledCalls(), loadCalendar()]).then(([c]) => { if (on) { setCalls(c); setReady(true); } }).catch((e) => on && setError(e.message));
    return () => { on = false; };
  }, [version]);
  // Calendars followed by address: what this device has of them, and a fresh fetch of the public ones that are old.
  const [followed, setFollowed] = useState<Followed[]>([]), secrets = useRef(new Map<string, Secret>()), fetched = useRef(false);
  const loadSubs = async () => { const list = await subs(); const all = await Promise.all(list.map(async (sub) => ({ sub, got: await subGot(sub.id) }))); setFollowed(all); return all; };
  useEffect(() => {
    let on = true;
    void loadSubs().then(async (all) => {
      if (fetched.current || !on) return;
      fetched.current = true;
      const old = all.filter(({ sub, got }) => sub.address && !sub.off && (!got || Date.now() - got.at > (got.error ? AGAIN_MS : STALE_MS)));
      if (!old.length) return;
      const w = await import('../lib/calendar/follow');
      for (const { sub } of old) { if (!on) return; await w.refresh(sub).catch(() => {}); }
      if (on) await loadSubs();
    }).catch(console.warn);
    const off = onToolsArrived(() => void loadSubs().catch(console.warn));
    return () => { on = false; off(); };
  }, []);
  const choose = (v: View) => { setPicked(v); localStorage.setItem(VIEW_KEY(), v); };

  const gridStart = weekOf(new Date(new Date(day).getFullYear(), new Date(day).getMonth(), 1).getTime(), firstDay);
  const [from, to] = view === 'month' ? [gridStart, addDays(gridStart, 42)] : view === 'week' ? [weekOf(day, firstDay), addDays(weekOf(day, firstDay), 7)] : view === 'day' ? [day, addDays(day, 1)] : [day, addDays(day, LIST_DAYS)];
  const items = useMemo(() => {
    const me = engine.me!.id, out: Item[] = [];
    for (const { conv, m } of calls) {
      const sc = m.sched!, end = sc.when + (sc.mins ?? SCHED_MINS) * 60_000;
      if (sc.when < to && end > from) out.push({ key: m.id, title: sc.topic || convTitle(conv), start: sc.when, end, allDay: false, colour: 0, off: !!sc.cancelled || sc.rsvp[me] === false, call: { conv, m } });
    }
    for (const e of calendarEvents()) for (const o of occurrences(e, from, to)) out.push({ key: `${e.id}:${o.start}`, title: e.title, ...o, allDay: !!e.day, colour: 1 + (e.colour ?? 0), off: false, event: e });
    for (const { sub, got } of followed) if (!sub.off && got) for (const e of got.events) for (const o of occurrences(e, from, to)) out.push({ key: `sub:${sub.id}:${e.id}:${o.start}`, title: e.title, ...o, allDay: !!e.day, colour: 1 + sub.colour, off: false, event: e, sub });
    if (tasksIn) for (const t of taskEntries()) if (!isList(t) && t.due && !t.done) { const start = dayStart(t.due), end = addDays(start, 1); if (start < to && end > from) out.push({ key: `task:${t.id}`, title: t.title, start, end, allDay: true, colour: 6, off: false, task: t }); }
    for (const d of daysIn(cards, from, to)) {
      const who = ownName(d.card) || (d.card.user && engine.contacts.has(d.card.user) ? engine.nameOf(d.card.user) : '') || nameOf(d.card);
      if (who) out.push({ key: `card:${d.card.id}:${d.what}:${d.at}`, title: `${who}: ${d.birthday ? `birthday${d.years ? ` (${d.years})` : ''}` : `${d.what}${d.years ? ` (${d.years} years)` : ''}`}`, start: d.at, end: addDays(d.at, 1), allDay: true, colour: 5, off: false, card: { id: d.card.id, what: d.what } });
    }
    return out.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || b.end - a.end || a.title.localeCompare(b.title));
  }, [calls, version, from, to, tasksIn, cards, followed]);

  const step = (n: number) => setDay((d) => (view === 'month' ? addMonths(d, n) : addDays(d, n * (view === 'week' ? 7 : view === 'list' ? 30 : 1))));
  const today = midnight(now);
  const label = view === 'day' ? longDay(day)
    : view === 'week' ? `${fmt(from, { day: 'numeric', month: 'short' })} \u2013 ${fmt(addDays(to, -1), { day: 'numeric', month: 'short', year: 'numeric' })}`
      : view === 'list' ? `From ${fmt(day, { day: 'numeric', month: wide ? 'long' : 'short', year: 'numeric' })}` : fmt(day, { month: 'long', year: 'numeric' });
  // A computer's keys, while no other window is open over the calendar.
  useEffect(() => {
    if (dialog) return;
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key.toLowerCase() === 't') setDay(midnight(Date.now())); else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [dialog, view]);

  const show = (item: Item) => (item.task ? leave({ to: 'tasks', id: item.task.id }) : item.card ? leave({ to: 'contacts', id: item.card.id }) : setDialog({ d: 'show', item }));
  const add = (at: number, allDay?: boolean) => setDialog({ d: 'new', at, allDay });
  const leave = (g: Parameters<typeof go>[0]) => { onClose(); go(g); };
  const shut = () => setDialog(null);
  const saved = (at: number) => { setDialog(null); setDay(midnight(at)); };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal calendar" data-view={view} data-ready={ready} onClick={(e) => e.stopPropagation()}>
        <header>
          <b>Calendar</b>
          <button name="cal-file" className="calnew secondary" title="Open or save a calendar file" onClick={() => setDialog({ d: 'file' })}><Icon d={I.file} size={18} /> File</button>
          <button name="cal-new" className="calnew" onClick={() => add(goodTime(day))}><Icon d={S.plus} size={18} /> New</button>
          <Full app="calendar" wide />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="calbar">
          <div className="calnav">
            <button className="calday" name="cal-today" disabled={view !== 'month' && day === today} onClick={() => setDay(today)}>Today</button>
            <button className="round flat" name="cal-back" aria-label="Earlier" onClick={() => step(-1)}><Icon d={I.back} size={20} /></button>
            <button className="round flat" name="cal-on" aria-label="Later" onClick={() => step(1)}><Icon d={I.chevron} size={20} /></button>
            <h2 aria-live="polite">{label}</h2>
          </div>
          <div className="seg" role="radiogroup" aria-label="View">
            {(['month', ...(wide ? ['week'] : []), 'day', 'list'] as View[]).map((v) => <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} name={`cal-${v}`} onClick={() => choose(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
          </div>
        </div>
        {error && <p className="error small calerr" role="alert">{error}</p>}
        {view === 'month' && <Month start={gridStart} day={day} today={today} items={items} wide={wide} now={now} onShow={show} onDay={(d, open) => { setDay(d); if (open) choose('day'); }} onAdd={(d) => add(goodTime(d))} />}
        {(view === 'week' || view === 'day') && <Hours key={view} days={view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(from, i)) : [day]} today={today} now={now} items={items} onShow={show} onAdd={add} onDay={(d) => { setDay(d); choose('day'); }} />}
        {view === 'list' && <Agenda from={from} to={to} today={today} items={items} now={now} onShow={show} onAdd={() => add(goodTime(day))} />}
      </div>
      {dialog && <div className="calover" onClick={(e) => e.stopPropagation()}>
        {dialog.d === 'new' && <NewWhat at={dialog.at} allDay={dialog.allDay} onClose={shut} onCall={() => (guest ? void needAccount('A call is scheduled with a person or a group of your chats, and that works with a free GateCape account.') : setDialog({ d: 'chat', at: dialog.at }))} onEvent={() => setDialog({ d: 'event', at: dialog.at, allDay: dialog.allDay })} />}
        {dialog.d === 'chat' && <PickChat onClose={shut} onPick={(conv) => setDialog({ d: 'schedule', at: dialog.at, conv })} />}
        {dialog.d === 'schedule' && <ScheduleForm conv={dialog.conv} video at={Math.max(dialog.at, Date.now() + 60_000)} onClose={shut} onSaved={saved} />}
        {dialog.d === 'event' && <EventForm at={dialog.at} from={dialog.from} allDay={dialog.allDay} onClose={shut} onSaved={saved} />}
        {dialog.d === 'file' && <Files calls={calls} followed={followed.length} onClose={shut} onFile={(file) => setDialog({ d: 'read', file })} onSubs={() => setDialog({ d: 'subs' })} />}
        {dialog.d === 'subs' && <CalendarSubs list={followed} secrets={secrets.current} onChanged={async () => { await loadSubs(); }} onClose={shut} />}
        {dialog.d === 'read' && <CalendarFile mine name={dialog.file.name} file={async () => dialog.file} onClose={shut} onShow={(at) => saved(at)} />}
        {dialog.d === 'show' && <Show item={dialog.item} now={now} calls={calls} onClose={shut} onEdit={(e) => setDialog({ d: 'event', at: e.start, from: e })} onGo={leave} />}
      </div>}
    </div>
  );
}

const S = {
  plus: <path d="M12 5v14M5 12h14" />,
  day: <><rect x="3.500" y="5" width="17" height="15.500" rx="2.500" /><path d="M3.500 10h17M8 3v4M16 3v4" /></>,
  place: <><path d="M12 21c-4.500-4.700-7-8-7-11a7 7 0 0 1 14 0c0 3-2.500 6.300-7 11z" /><circle cx="12" cy="10" r="2.500" /></>,
  repeat: <path d="M4 11V9.500A3.500 3.500 0 0 1 7.500 6H19M16 3l3 3-3 3M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H5M8 21l-3-3 3-3" />,
};
const tone = (i: Item) => ({ '--cal': `var(--cal${i.colour})` }) as CSSProperties;
// A task that is not done is not over when its day is.
const cls = (i: Item, now: number) => `${i.off ? ' off' : ''}${i.task ? ' caltask' : i.card ? ' calcard' : (i.allDay ? i.end : Math.max(i.end, i.start + 60_000)) <= now ? ' past' : ''}`;
const say = (i: Item) => `${i.title}, ${timeText(i)}${i.call ? `, ${i.call.m.sched!.video ? 'video' : 'voice'} call${i.call.m.sched!.cancelled ? ', cancelled' : ''}` : i.task ? ', task' : i.card ? ', from Contacts' : ''}`;
const sign = (i: Item, size = 13) => (i.call ? <Icon d={i.call.m.sched!.video ? I.video : I.phone} size={size} stroke={2.2} /> : i.task ? <Icon d={<circle cx="12" cy="12" r="8.500" />} size={size} stroke={2.2} /> : null);

// ---------- the month ----------
function Month({ start, day, today, items, wide, now, onShow, onDay, onAdd }: { start: number; day: number; today: number; items: Item[]; wide: boolean; now: number; onShow: (i: Item) => void; onDay: (d: number, open: boolean) => void; onAdd: (d: number) => void }) {
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i)), month = new Date(day).getMonth();
  // The last row is left out when it belongs to the next month as a whole.
  const shown = new Date(days[35]).getMonth() === month ? days : days.slice(0, 35), rows = shown.length / 7;
  const grid = useRef<HTMLDivElement>(null), [fits, setFits] = useState(3);
  useEffect(() => {
    if (!wide || !grid.current) return;
    const o = new ResizeObserver(([e]) => setFits(Math.max(1, Math.floor((e.contentRect.height / rows - 36) / 23))));
    o.observe(grid.current);
    return () => o.disconnect();
  }, [wide, rows]);
  const mine = items.filter((i) => touches(i, day));
  return (
    <>
      <div className="calhead" aria-hidden="true">{days.slice(0, 7).map((d) => <span key={d}>{fmt(d, { weekday: wide ? 'short' : 'narrow' })}</span>)}</div>
      <div ref={grid} className="calmonth" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
        {shown.map((d) => {
          const list = items.filter((i) => touches(i, d)), room = list.length > fits ? fits - 1 : fits, on = !wide && d === day;
          return (
            <div key={d} className={`calcell${new Date(d).getMonth() !== month ? ' other' : ''}${d === today ? ' today' : ''}${on ? ' on' : ''}`} data-day={dayKey(d)} onClick={() => (wide ? onAdd(d) : onDay(d, false))}>
              <button className="calnum" aria-label={`${longDay(d)}, ${list.length === 1 ? '1 entry' : `${list.length} entries`}`} aria-current={d === today ? 'date' : undefined} onClick={(e) => { e.stopPropagation(); onDay(d, wide); }}>{new Date(d).getDate()}</button>
              {wide ? <>
                {list.slice(0, room).map((i) => (
                  <button key={i.key} className={`calchip${i.allDay ? ' full' : ''}${cls(i, now)}`} style={tone(i)} title={say(i)} data-item={i.title} onClick={(e) => { e.stopPropagation(); onShow(i); }}>
                    {sign(i)}{!i.allDay && i.start >= d && <time>{clock(i.start)}</time>}<span>{i.title}</span>
                  </button>
                ))}
                {list.length > room && <button className="calmore" onClick={(e) => { e.stopPropagation(); onDay(d, true); }}>+{list.length - room} more</button>}
              </> : <span className="caldots" aria-hidden="true">{list.slice(0, 3).map((i) => <i key={i.key} className={i.off ? 'off' : ''} style={tone(i)} />)}</span>}
            </div>
          );
        })}
      </div>
      {!wide && <div className="calunder"><h3>{longDay(day)}</h3>{mine.length ? mine.map((i) => <Row key={i.key} i={i} now={now} onShow={onShow} />) : <p className="muted small">Nothing planned.</p>}</div>}
    </>
  );
}

/** One line of a list: when, what, and Join when it is time. */
function Row({ i, now, onShow }: { i: Item; now: number; onShow: (i: Item) => void }) {
  return (
    <button className={`calrow${cls(i, now)}`} style={tone(i)} data-item={i.title} onClick={() => onShow(i)}>
      <span className="caltime">{i.allDay ? 'All day' : <>{clock(i.start)}{i.end > i.start && <small>{clock(i.end)}</small>}</>}</span>
      <span className="grow"><span className="calname">{i.title}</span><span className="small muted">{i.call ? `${i.call.m.sched!.cancelled ? 'Cancelled call' : i.call.m.sched!.video ? 'Video call' : 'Voice call'}${i.call.m.sched!.topic ? ` with ${convTitle(i.call.conv)}` : ''}` : i.task ? 'Task' : i.card ? 'From Contacts' : i.event?.place ?? ''}</span></span>
      {sign(i, 20)}
    </button>
  );
}

// ---------- the list ----------
function Agenda({ from, to, today, items, now, onShow, onAdd }: { from: number; to: number; today: number; items: Item[]; now: number; onShow: (i: Item) => void; onAdd: () => void }) {
  const days: number[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) if (items.some((i) => touches(i, d))) days.push(d);
  return (
    <div className="callist">
      {days.map((d) => <section key={d}><h3 className={d === today ? 'today' : ''}>{d === today ? 'Today, ' : ''}{longDay(d)}</h3>{items.filter((i) => touches(i, d)).map((i) => <Row key={i.key} i={i} now={now} onShow={onShow} />)}</section>)}
      {!days.length && <div className="calempty"><p className="muted">Nothing planned until {fmt(addDays(to, -1), { day: 'numeric', month: 'long' })}. Calls you schedule in a chat come here by themselves.</p><button onClick={onAdd}>New</button></div>}
    </div>
  );
}

// ---------- the hours of a day or a week ----------
/** How far down a moment stands. By the clock, not by the time since midnight, which differs when summer time begins or ends. */
const down = (t: number) => { const d = new Date(t); return (d.getHours() + d.getMinutes() / 60) * HOUR; };
function Hours({ days, today, now, items, onShow, onAdd, onDay }: { days: number[]; today: number; now: number; items: Item[]; onShow: (i: Item) => void; onAdd: (at: number, allDay?: boolean) => void; onDay: (d: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Something of a day or longer stands on top, with the all-day events.
  const onTop = (i: Item) => i.allDay || i.end - i.start >= 86_400_000;
  const first = Math.min(...items.filter((i) => !onTop(i) && i.start >= days[0]).map((i) => new Date(i.start).getHours()), 24);
  const goal = days.includes(today) ? new Date().getHours() - 1 : Math.min(first, 9) - 1;
  useEffect(() => { if (box.current) box.current.scrollTop = Math.max(0, goal) * HOUR; }, [days[0]]);
  const press = (e: MouseEvent<HTMLDivElement>, d: number) => {
    const half = Math.max(0, Math.min(47, Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / (HOUR / 2)))), at = new Date(d);
    onAdd(new Date(at.getFullYear(), at.getMonth(), at.getDate(), 0, half * 30).getTime());
  };
  const cols = { '--days': days.length } as CSSProperties;
  return (
    <div className="calhours" ref={box} style={cols}>
      <div className="caltop">
        <span className="calgut" />
        {days.map((d) => (
          <div key={d} className={`caldayhead${d === today ? ' today' : ''}`} onClick={() => onAdd(goodTime(d), true)}>
            {days.length > 1 && <button className="calnum" aria-label={longDay(d)} onClick={(e) => { e.stopPropagation(); onDay(d); }}>{fmt(d, { weekday: 'short' })} <b>{new Date(d).getDate()}</b></button>}
            {items.filter((i) => onTop(i) && touches(i, d)).map((i) => <button key={i.key} className={`calchip full${cls(i, now)}`} style={tone(i)} title={say(i)} data-item={i.title} onClick={(e) => { e.stopPropagation(); onShow(i); }}>{sign(i)}<span>{i.title}</span></button>)}
          </div>
        ))}
      </div>
      <div className="calgrid" style={{ height: 24 * HOUR }}>
        <div className="calgut" aria-hidden="true">{Array.from({ length: 23 }, (_, h) => <span key={h} style={{ top: (h + 1) * HOUR }}>{String(h + 1).padStart(2, '0')}:00</span>)}</div>
        {days.map((d) => {
          const list = items.filter((i) => !onTop(i) && touches(i, d)), next = addDays(d, 1);
          const box = list.map((i) => { const top = i.start < d ? 0 : down(i.start), bottom = i.end >= next ? 24 * HOUR : down(i.end); return { top, height: Math.max(bottom - top, 22) }; });
          // Laid out by the room they take on the screen: two short ones after each other must not cover each other.
          const place = columns(box.map((b) => ({ start: b.top, end: b.top + b.height })));
          return (
            <div key={d} className="calcol" data-day={dayKey(d)} onClick={(e) => press(e, d)}>
              {list.map((i, n) => (
                <button key={i.key} className={`calblock${box[n].height < 36 ? ' low' : box[n].height < 58 ? ' mid' : ''}${cls(i, now)}`} title={say(i)} data-item={i.title} onClick={(e) => { e.stopPropagation(); onShow(i); }}
                  style={{ ...tone(i), top: box[n].top, height: box[n].height - 2, left: `${(place[n].col / place[n].of) * 100}%`, width: `calc(${100 / place[n].of}% - 3px)` }}>
                  <b>{sign(i)}{i.title}</b><time>{timeText(i)}</time>
                </button>
              ))}
              {d === today && <div className="calnow" style={{ top: down(now) }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- windows over the calendar ----------
function Box({ title, name, onClose, children }: { title: string; name: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal caldialog ${name}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header><b>{title}</b><button type="button" className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}

/** Calendar files: the open format (.ics) that other calendars read and write. */
function Files({ calls, followed, onClose, onFile, onSubs }: { calls: { conv: Conversation; m: Message }[]; followed: number; onClose: () => void; onFile: (f: File) => void; onSubs: () => void }) {
  const pick = useRef<HTMLInputElement>(null), n = calendarEvents().length;
  const save = () => {
    const now = Date.now(), mine = calls.filter(({ m }) => !m.sched!.cancelled && m.sched!.when + (m.sched!.mins ?? SCHED_MINS) * 60_000 > now);
    saveIcs('gatecape-calendar.ics', writeIcs(calendarEvents(), { name: 'GateCape', calls: mine.map(({ conv, m }) => ({ id: m.id, when: m.sched!.when, mins: m.sched!.mins ?? SCHED_MINS, title: m.sched!.topic || `Call with ${convTitle(conv)}` })) }));
    onClose();
  };
  return (
    <Box title="Other calendars" name="calwhat" onClose={onClose}>
      <input ref={pick} type="file" name="cal-pick" accept=".ics,.ical,text/calendar" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
      <button className="rowbtn" name="cal-open" onClick={() => pick.current?.click()}><Icon d={I.file} /><span className="grow">Open a calendar file<small className="muted">An .ics file or an invitation from another calendar, such as Google, Outlook or Apple. Opening it again later updates its events.</small></span></button>
      <button className="rowbtn" name="cal-save" disabled={!n && !calls.length} onClick={save}><Icon d={S.day} /><span className="grow">Save the whole calendar<small className="muted">{n || calls.length ? 'As an .ics file that other calendars can open: your events and the calls still to come' : 'There is nothing in your calendar yet'}</small></span></button>
      <button className="rowbtn" name="cal-subs" onClick={onSubs}><Icon d={I.globe} /><span className="grow">Calendars by address<small className="muted">{followed ? `You follow ${followed}. Add, hide or remove one.` : 'Follow a calendar that somebody publishes, such as public holidays or a team\u2019s calendar. Read-only.'}</small></span></button>
    </Box>
  );
}

function NewWhat({ at, allDay, onClose, onCall, onEvent }: { at: number; allDay?: boolean; onClose: () => void; onCall: () => void; onEvent: () => void }) {
  const late = at <= Date.now();
  return (
    <Box title={allDay ? longDay(at) : `${longDay(at)}, ${clock(at)}`} name="calwhat" onClose={onClose}>
      <button className="rowbtn" name="cal-call" disabled={late} onClick={onCall}><Icon d={I.video} /><span className="grow">Schedule a call<small className="muted">{late ? 'Only for a time that is still to come' : 'With a person or a group. Everyone gets it in their calendar.'}</small></span></button>
      <button className="rowbtn" name="cal-event" onClick={onEvent}><Icon d={S.day} /><span className="grow">Add an event<small className="muted">Only for you, on your devices</small></span></button>
    </Box>
  );
}

/** Who the call is with: a chat, or a contact with whom there is no chat yet. */
function PickChat({ onClose, onPick }: { onClose: () => void; onPick: (c: Conversation) => void }) {
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), f = q.trim().toLowerCase();
  const chats = [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !c.saved && !c.isChannel && (c.kind === 'group' || !c.userIds.some((u) => engine.blocked.has(u)))).sort((a, b) => b.lastAt - a.lastAt);
  const known = new Set(chats.filter((c) => c.kind === 'direct').flatMap((c) => c.userIds));
  const people = [...engine.contacts.values()].filter((c) => c.id !== engine.me!.id && !known.has(c.id) && !engine.blocked.has(c.id) && engine.isContact(c.id));
  const start = async (id: string) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { const c = engine.conversations.get(await engine.createConversation('direct', [id])); if (c) onPick(c); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const a = chats.filter((c) => convTitle(c).toLowerCase().includes(f)), b = people.filter((p) => engine.nameOf(p.id).toLowerCase().includes(f));
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal sharepick calpick" onClick={(e) => e.stopPropagation()}>
        <header><b>Call with</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <label className="search"><Icon d={I.search} size={18} /><input name="calsearch" placeholder="Search chats and contacts" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="convlist body">
          {a.map((c) => <li key={c.id} data-chat={convTitle(c)} onClick={() => onPick(c)}><Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} /><div className="meta"><span className="title">{convTitle(c)}</span></div></li>)}
          {b.map((p) => <li key={p.id} data-chat={engine.nameOf(p.id)} onClick={() => void start(p.id)}><Avatar name={engine.nameOf(p.id)} src={engine.avatarOf(p.id)} size={44} /><div className="meta"><span className="title">{engine.nameOf(p.id)}</span></div></li>)}
          {!a.length && !b.length && <li className="muted small">{f ? 'No chats found.' : 'No chats yet. Start one with a person or a group first.'}</li>}
        </ul>
        {error && <p className="error small" role="alert">{error}</p>}
      </div>
    </div>
  );
}

const REPEAT_TEXT: Record<Repeat, string> = { day: 'Every day', workdays: 'Monday to Friday', week: 'Every week', month: 'Every month', year: 'Every year' };
const UNIT: Record<Repeat, string> = { day: 'days', workdays: 'weeks', week: 'weeks', month: 'months', year: 'years' }, NTH = ['', 'first', 'second', 'third', 'fourth'];
const weekday = (d: number, long = false) => new Date(2023, 0, 1 + d).toLocaleDateString([], { weekday: long ? 'long' : 'short' });
/** How an event repeats, also in the ways only a calendar file can bring: every second week on Tuesday and Thursday. */
function repeatText(e: CalEvent): string {
  let t = e.every ? `Every ${e.every} ${UNIT[e.repeat!]}` : REPEAT_TEXT[e.repeat!];
  if (e.on) t += ` on ${e.on.map((d) => weekday(d)).join(', ')}`;
  if (e.nth) t += ` on the ${e.nth < 0 ? 'last' : NTH[e.nth]} ${weekday(new Date(occurrences(e, e.start, e.start + 1)[0]?.start ?? e.start).getDay(), true)}`;
  if (e.zone) t += `, on the clock of ${e.zone.replace(/^.*\//, '').replace(/_/g, ' ')}`;
  return t;
}
/** Minutes before the start. For an all-day event they lead to 9:00 of the day, and to 18:00 or 9:00 of the day before. */
const REMIND: [number, string][] = [[0, 'At the start'], [5, '5 min before'], [10, '10 min before'], [30, '30 min before'], [60, '1 h before'], [1440, '1 day before']];
const REMIND_DAY: [number, string][] = [[-540, 'That day at 9:00'], [360, 'The day before at 18:00'], [900, 'The day before at 9:00']];
const remindText = (e: CalEvent) => (e.day ? REMIND_DAY : REMIND).find(([n]) => n === e.remind)?.[1] ?? (e.remind === undefined ? '' : lengthText(Math.abs(e.remind)));

function EventForm({ at, from, allDay, onClose, onSaved }: { at: number; from?: CalEvent; allDay?: boolean; onClose: () => void; onSaved: (at: number) => void }) {
  const s0 = new Date(from?.day ? goodTime(from.start) : from?.start ?? at), e0 = new Date(from && !from.day ? from.end : s0.getTime() + 3_600_000);
  const [title, setTitle] = useState(from?.title ?? ''), [whole, setWhole] = useState(from ? !!from.day : !!allDay);
  const [d1, setD1] = useState(from?.day ?? dateField(s0)), [t1, setT1] = useState(timeField(s0));
  const [d2, setD2] = useState(from?.day ? dayKey(addDays(dayStart(from.day), (from.days ?? 1) - 1)) : whole ? dateField(s0) : dateField(e0)), [t2, setT2] = useState(timeField(e0));
  const [repeat, setRepeat] = useState<Repeat | ''>(from?.repeat ?? ''), [until, setUntil] = useState(from?.until ?? '');
  const [remind, setRemind] = useState<number | ''>(from ? from.remind ?? '' : allDay ? '' : 10);
  const [place, setPlace] = useState(from?.place ?? ''), [note, setNote] = useState(from?.note ?? ''), [colour, setColour] = useState(from?.colour ?? 0);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  // Moving the beginning moves the end with it.
  const begin = (d: string, t: string) => {
    const was = momentOf(d1, whole ? '00:00' : t1), is = momentOf(d, whole ? '00:00' : t), end = momentOf(d2, whole ? '00:00' : t2);
    setD1(d); setT1(t);
    if (!Number.isFinite(was) || !Number.isFinite(is) || !Number.isFinite(end) || end < was) return;
    if (whole) { setD2(dayKey(addDays(is, Math.round((end - was) / 86_400_000)))); return; }
    const x = new Date(is + end - was); setD2(dateField(x)); setT2(timeField(x));
  };
  const turn = (on: boolean) => { setWhole(on); setRemind(on ? -540 : 10); if (on && d2 < d1) setD2(d1); if (!on && d2 === d1 && momentOf(d2, t2) <= momentOf(d1, t1)) { const x = new Date(momentOf(d1, t1) + 3_600_000); setD2(dateField(x)); setT2(timeField(x)); } };
  const save = async () => {
    const start = momentOf(d1, whole ? '00:00' : t1), end = momentOf(d2, whole ? '00:00' : t2);
    if (!title.trim()) return setError('Give the event a name.');
    if (!Number.isFinite(start) || !Number.isFinite(end)) return setError(whole ? 'Choose the first and the last day.' : 'Choose dates and times, a time as 22:31.');
    if (end < start) return setError('The end is before the start.');
    if (end - start > 366 * 86_400_000) return setError('An event can take up to a year.');
    if (repeat && until && until < d1) return setError('It cannot stop repeating before the first day.');
    setBusy(true); setError(null);
    // Days taken out of a series belong to its old rhythm.
    const same = from && from.repeat === repeat && from.start === start && !!from.day === whole;
    try {
      await putEvent({ id: from?.id ?? crypto.randomUUID(), title, start, end, place, note, colour, ...(whole ? { day: d1, days: Math.round((end - start) / 86_400_000) + 1 } : {}), ...(repeat ? { repeat, ...(until ? { until } : {}), ...(same && from.skip ? { skip: from.skip } : {}), ...(same ? { on: from.on, nth: from.nth } : {}), ...(from && from.repeat === repeat ? { every: from.every, zone: from.zone } : {}) } : {}), ...(from?.uid ? { uid: from.uid } : {}), ...(remind === '' ? {} : { remind }) });
      onSaved(start);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const time = (name: string, v: string, set: (t: string) => void) => <label>Time<input type="text" name={name} inputMode="numeric" autoComplete="off" placeholder="22:31" maxLength={5} value={v} onChange={(e) => set(e.target.value)} /></label>;
  const reminds = whole ? REMIND_DAY : REMIND;
  return (
    <Box title={from ? 'Change event' : 'New event'} name="calform" onClose={onClose}>
      <form className="schedform" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label>Name<input name="ev-title" value={title} maxLength={TITLE_MAX} autoFocus={!from} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="caltick"><input type="checkbox" className="tick" name="ev-allday" checked={whole} onChange={(e) => turn(e.target.checked)} /> All day</label>
        <div className="schedrow"><label>{whole ? 'First day' : 'Starts'}<input type="date" name="ev-d1" value={d1} onChange={(e) => begin(e.target.value, t1)} required /></label>{!whole && time('ev-t1', t1, (t) => begin(d1, t))}</div>
        <div className="schedrow"><label>{whole ? 'Last day' : 'Ends'}<input type="date" name="ev-d2" value={d2} onChange={(e) => setD2(e.target.value)} required /></label>{!whole && time('ev-t2', t2, setT2)}</div>
        <div className="schedrow">
          <label>Repeat<select name="ev-repeat" value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat | '')}><option value="">Never</option>{(Object.keys(REPEAT_TEXT) as Repeat[]).map((r) => <option key={r} value={r}>{from && from.repeat === r && (from.every || from.on || from.nth) ? repeatText({ ...from, zone: undefined }) : REPEAT_TEXT[r]}</option>)}</select></label>
          {repeat && <label>Until (optional)<input type="date" name="ev-until" value={until} min={d1} onChange={(e) => setUntil(e.target.value)} /></label>}
        </div>
        <label>Reminder<select name="ev-remind" value={remind} onChange={(e) => setRemind(e.target.value === '' ? '' : Number(e.target.value))}><option value="">None</option>{reminds.map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select></label>
        <label>Place or link<input name="ev-place" value={place} maxLength={PLACE_MAX} placeholder="An address, or a Zoom or Teams link" onChange={(e) => setPlace(e.target.value)} /></label>
        <label>Note<textarea name="ev-note" rows={3} value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="calcolours" role="radiogroup" aria-label="Colour">{COLOUR_NAMES.map((n, i) => <button key={n} type="button" role="radio" aria-checked={colour === i} aria-label={n} title={n} style={{ '--cal': `var(--cal${i + 1})` } as CSSProperties} onClick={() => setColour(i)} />)}</div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" name="ev-save" disabled={busy}>Save</button>
      </form>
    </Box>
  );
}
const COLOUR_NAMES = ['Blue', 'Green', 'Orange', 'Red', 'Purple', 'Grey'];

function Show({ item, now, calls, onClose, onEdit, onGo }: { item: Item; now: number; calls: { conv: Conversation; m: Message }[]; onClose: () => void; onEdit: (e: CalEvent) => void; onGo: (g: Parameters<typeof go>[0]) => void }) {
  const [error, setError] = useState<string | null>(null), [ask, setAsk] = useState(false);
  const id = item.call?.m.id ?? item.event!.id;
  if (item.call) {
    // The message as it is now, not as it was when the window opened: somebody may answer or move it meanwhile.
    const c = calls.find((x) => x.m.id === id) ?? item.call;
    return (
      <Box title={convTitle(c.conv)} name="calshow" onClose={onClose}>
        <SchedCard m={c.m} conv={c.conv} onJoin={(video) => onGo({ to: 'call', conv: c.conv.id, video })} />
        <button className="secondary" name="cal-chat" onClick={() => onGo({ to: 'message', conv: c.conv.id, id })}><Icon d={I.chats} size={18} /> Open the chat</button>
        {!schedJoinable(c.m.sched!, now) && !c.m.sched!.cancelled && c.m.sched!.when > now && <p className="small muted">Join appears here 5 minutes before the start.</p>}
      </Box>
    );
  }
  if (item.sub && item.event) {
    const e = item.event, link = linkIn(e.place, e.note), lastDay = addDays(item.end, item.allDay ? -1 : 0);
    return (
      <Box title={e.title} name="calshow" onClose={onClose}>
        <div className="calfact"><Icon d={I.clock} size={20} /><span>{item.allDay ? (dayKey(lastDay) === dayKey(item.start) ? longDay(item.start) : `${longDay(item.start)} \u2013 ${longDay(lastDay)}`) : dayKey(item.start) === dayKey(item.end) ? <>{longDay(item.start)}<br />{timeText(item)}</> : <>{longDay(item.start)}, {clock(item.start)}<br />{longDay(item.end)}, {clock(item.end)}</>}</span></div>
        {e.repeat && <div className="calfact"><Icon d={S.repeat} size={20} /><span data-repeat>{repeatText(e)}</span></div>}
        {e.place && <div className="calfact"><Icon d={S.place} size={20} /><span>{e.place}</span></div>}
        {e.note && <p className="calnote">{e.note}</p>}
        {link && <a className="callink" href={link.href} target="_blank" rel="noopener noreferrer" data-callink>Open {link.host}</a>}
        <p className="small muted" data-from={item.sub.name}>From the calendar \u201c{item.sub.name}\u201d, which you follow by its address. It cannot be changed here.</p>
      </Box>
    );
  }
  const e = calendarEvents().find((x) => x.id === id), act = (p: Promise<unknown>) => p.then(onClose, (er: Error) => setError(er.message));
  if (!e) return <Box title={item.title} name="calshow" onClose={onClose}><p className="muted">This event was deleted.</p></Box>;
  const link = linkIn(e.place, e.note), lastDay = addDays(item.end, item.allDay ? -1 : 0);
  return (
    <Box title={e.title} name="calshow" onClose={onClose}>
      <div className="calfact"><Icon d={I.clock} size={20} /><span>{item.allDay ? (dayKey(lastDay) === dayKey(item.start) ? longDay(item.start) : `${longDay(item.start)} \u2013 ${longDay(lastDay)}`) : dayKey(item.start) === dayKey(item.end) ? <>{longDay(item.start)}<br />{timeText(item)}</> : <>{longDay(item.start)}, {clock(item.start)}<br />{longDay(item.end)}, {clock(item.end)}</>}</span></div>
      {e.repeat && <div className="calfact"><Icon d={S.repeat} size={20} /><span data-repeat>{repeatText(e)}{e.until ? ` until ${fmt(dayStart(e.until), { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</span></div>}
      {e.remind !== undefined && <div className="calfact"><Icon d={I.bell} size={20} /><span>{remindText(e)}</span></div>}
      {e.place && <div className="calfact"><Icon d={S.place} size={20} /><span>{e.place}</span></div>}
      {e.note && <p className="calnote">{e.note}</p>}
      {link && <a className="callink" href={link.href} target="_blank" rel="noopener noreferrer" data-callink>Open {link.host}</a>}
      {error && <p className="error small" role="alert">{error}</p>}
      {ask ? (
        <div className="calacts col">
          {e.repeat && <button className="secondary" name="ev-skip" onClick={() => act(putEvent({ ...e, skip: [...(e.skip ?? []), occDay(e, item.start)] }))}>Delete only this day</button>}
          <button className="danger" name="ev-drop" onClick={() => act(dropEvent(e.id))}>{e.repeat ? 'Delete all days' : 'Delete this event'}</button>
          <button className="secondary" onClick={() => setAsk(false)}>Cancel</button>
        </div>
      ) : <div className="calacts"><button className="secondary" name="ev-edit" onClick={() => onEdit(e)}>Change</button><button className="secondary" name="ev-file" title="Save a file for another calendar, such as Outlook or Google" onClick={() => saveIcs('gatecape-event.ics', writeIcs([e]))}>File</button><button className="secondary dangertext" name="ev-delete" onClick={() => setAsk(true)}>Delete</button></div>}
    </Box>
  );
}
