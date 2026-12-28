// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import { engine } from '../lib/host';
import { dayStart, type CalEvent } from '../lib/calendar/dates';
import { ICS_MAX, callOf, planIcs, readIcs, type IcsFound, type IcsPlan, type NewEvent } from '../lib/calendar/ics';
import { calendarEvents, dropEvent, loadCalendar, putEvents } from '../lib/calendar/store';
import { clock } from '../lib/time';
import { I, Icon } from './icons';
import './calendar.css';

/**
 * A calendar file (.ics) that the person opened: in the Calendar, on a file in a chat, or on a file of a letter. It
 * says what the file holds and what taking it would change, and takes it only when asked. The file is read on this
 * device and goes nowhere; the events then travel to the person's other devices like any event of their own.
 */
const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const whenText = (e: NewEvent) => (e.day ? day(dayStart(e.day)) : `${day(e.start)}, ${clock(e.start)}`);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SHOWN = 6;

/** The text of a calendar file. Refuses a file that is too large before it is read. */
export async function icsText(file: Blob): Promise<string> {
  if (file.size > ICS_MAX) throw new Error('This calendar file is too large. A file can have up to 5 MB.');
  return new TextDecoder().decode(await file.arrayBuffer());
}
/** Hands the person a calendar file to keep or to open in another calendar. */
export function saveIcs(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function CalendarFile({ name, file, mine = false, onClose, onShow }: { name?: string; file: () => Promise<Blob>; /** Opened by the person in the calendar itself: it may be their own calendar coming back. A file out of a chat or a letter never is. */ mine?: boolean; onClose: () => void; /** Leads to the calendar at a moment, where the window is not the calendar itself. */ onShow?: (at: number) => void }) {
  const [got, setGot] = useState<{ found: IcsFound; have: CalEvent[]; calls: number } | null>(null);
  // What a file of somebody else asks for beyond new events is the person's to tick: calling events off, and reminders.
  const [off, setOff] = useState(mine), [remind, setRemind] = useState(mine);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [done, setDone] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    (async () => {
      const [found, calls] = await Promise.all([file().then(icsText).then((t) => readIcs(t, mine)), engine.scheduledCalls(), loadCalendar()]);
      // A scheduled call of a chat is in the calendar by itself; its file must not put it there a second time.
      const known = new Set(calls.map((c) => c.m.id)), events = found.events.filter((e) => !known.has(callOf(e.uid) ?? ''));
      return { found: { ...found, events }, have: calendarEvents(), calls: found.events.length - events.length };
    })().then((g) => on && setGot(g), (e: Error) => on && setError(e.message || 'This file could not be read.'));
    return () => { on = false; };
  }, []);

  const reminders = got ? got.found.events.filter((e) => e.remind !== undefined).length : 0;
  const plan = useMemo<IcsPlan | null>(() => {
    if (!got) return null;
    const held = new Map(got.have.map((e) => [e.id, e]));
    // Without the tick an event keeps the reminder it has here, or gets none.
    const events = remind ? got.found.events : got.found.events.map((e) => { const { remind: _r, ...rest } = e, had = held.get(e.id)?.remind; return had === undefined ? rest : { ...rest, remind: had }; });
    const p = planIcs({ ...got.found, events }, got.have, mine);
    return off ? p : { ...p, drop: [] };
  }, [got, off, remind]);
  const offered = useMemo(() => (got ? planIcs(got.found, got.have, mine).drop : []), [got]);
  const take = async () => {
    if (!got || !plan || busy) return;
    setBusy(true); setError(null);
    try {
      await putEvents([...plan.add, ...plan.change]);
      for (const id of plan.drop) await dropEvent(id);
      const all = [...plan.add, ...plan.change], now = Date.now(), at = (e: NewEvent) => (e.day ? dayStart(e.day) : e.start);
      // Where to look afterwards: the next one still to come, else the first.
      const ahead = all.filter((e) => at(e) >= now).sort((a, b) => at(a) - at(b))[0] ?? all.sort((a, b) => at(a) - at(b))[0];
      setDone(ahead ? at(ahead) : now);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const p = plan, todo = p ? p.add.length + p.change.length + p.drop.length : 0, first = (e: NewEvent) => (e.day ? dayStart(e.day) : e.start), list = got ? [...got.found.events].sort((a, b) => first(a) - first(b)) : [];
  const repeats = (e: NewEvent) => !!(e as CalEvent).repeat;
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal caldialog calfile" role="dialog" aria-label="Calendar file" data-ready={!!got || !!error} onClick={(e) => e.stopPropagation()}>
        <header><b>{got?.found.name || name || 'Calendar file'}</b><button type="button" className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {!got && !error && <p className="muted">Reading the file…</p>}
          {got && done === null && <>
            {list.length > 0 && <ul className="icslist">
              {list.slice(0, SHOWN).map((e) => <li key={e.id} data-ics={e.title}><b>{e.title || 'Event'}</b><span className="muted small">{whenText(e)}{repeats(e) ? ' · repeats' : ''}</span></li>)}
              {list.length > SHOWN && <li className="muted small">and {count(list.length - SHOWN, 'more event')}</li>}
            </ul>}
            <p className="icssum" data-new={p!.add.length} data-changed={p!.change.length} data-same={p!.same} data-off={p!.drop.length}>
              {!list.length && !got.found.cancelled.length && !got.found.days.length ? 'There are no events in this file.'
                : !todo ? (offered.length ? 'Nothing new in this file.' : 'Everything in this file is in your calendar already.')
                  : [p!.add.length && `${count(p!.add.length, 'new event')}`, p!.change.length && `${count(p!.change.length, 'event')} in your calendar ${p!.change.length === 1 ? 'changes' : 'change'}`, p!.drop.length && `${count(p!.drop.length, 'event')} called off and removed`, p!.same && `${p!.same} already there`].filter(Boolean).join(', ') + '.'}
            </p>
            {(p!.change.length > 0 || offered.length > 0) && <ul className="icslist" data-touched>
              {p!.change.map((e) => { const had = got.have.find((x) => x.id === e.id)!; return <li key={e.id} data-ics-change={had.title}><b>{had.title}</b><span className="muted small">{whenText(had)} · in your calendar now, changes</span></li>; })}
              {offered.map((id) => { const had = got.have.find((x) => x.id === id)!; return <li key={id} data-ics-off={had.title}><b>{had.title}</b><span className="muted small">{whenText(had)} · in your calendar now, called off by this file</span></li>; })}
            </ul>}
            {offered.length > 0 && <label className="caltick"><input type="checkbox" className="tick" name="ics-off" checked={off} onChange={(e) => setOff(e.target.checked)} /> Remove what this file calls off</label>}
            {reminders > 0 && <label className="caltick"><input type="checkbox" className="tick" name="ics-remind" checked={remind} onChange={(e) => setRemind(e.target.checked)} /> Take {reminders === 1 ? 'its reminder' : `its ${reminders} reminders`}</label>}
            {p!.kept > 0 && <p className="small muted" data-kept>{count(p!.kept, 'event')} you made yourself {p!.kept === 1 ? 'is' : 'are'} left as {p!.kept === 1 ? 'it is' : 'they are'}: a file from somebody else does not change them.</p>}
            {got.calls > 0 && <p className="small muted">{count(got.calls, 'scheduled call')} of your chats left out: {got.calls === 1 ? 'it is' : 'they are'} in the calendar already.</p>}
            {got.found.rough > 0 && <p className="small muted" data-rough>{count(got.found.rough, 'event')} {got.found.rough === 1 ? 'repeats' : 'repeat'} in a way this calendar does not know. Only the first day is taken.</p>}
            {got.found.lost > 0 && <p className="small muted">{count(got.found.lost, 'entry', 'entries')} could not be read.</p>}
            <p className="small muted">The file is read on this device. The events are only for you, on your devices.</p>
          </>}
          {done !== null && <p className="icsdone" role="status">Your calendar is up to date.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="calacts">
            {got && done === null && todo > 0 && <button className="primary" name="ics-add" disabled={busy} onClick={() => void take()}>{p!.add.length ? 'Add to Calendar' : 'Update the Calendar'}</button>}
            {done !== null && onShow && <button className="primary" name="ics-show" onClick={() => onShow(done)}>Open the Calendar</button>}
            <button className="secondary" name="ics-close" onClick={onClose}>{done !== null || (got && !todo) ? 'Done' : 'Cancel'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
