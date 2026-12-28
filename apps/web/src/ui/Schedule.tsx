// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import type { Conversation, LaterMsg, Message } from '../lib/engine';
import { engine } from '../lib/host';
import { SCHED_MINS, SCHED_TOPIC_MAX, schedJoinable, schedOver } from '../lib/sched';
import { I, Icon } from './icons';

export const pad = (n: number) => String(n).padStart(2, '0');
export const dateField = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** The time field is plain text in 24-hour form: the browser's own time field shows AM and PM in some languages. */
export const TIME_OK = /^([01]?\d|2[0-3]):[0-5]\d$/;
export const timeField = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** What the two fields mean on this device's clock; NaN while they are not filled in properly. */
export function momentOf(date: string, time: string): number {
  if (!date || !TIME_OK.test(time)) return NaN;
  const [y, mo, d] = date.split('-').map(Number), [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi).getTime();
}
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];
/** 45 min, 1 h, 1 h 30 min */
export const lengthText = (min: number) => [min >= 60 && `${Math.floor(min / 60)} h`, min % 60 && `${min % 60} min`].filter(Boolean).join(' ');
/** The moment in the reader's own time zone, with the zone named, so nobody has to convert. */
export function fmtWhen(when: number): string {
  const d = new Date(when);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' }).format(d);
}
function untilText(when: number, now: number): string {
  const min = Math.round((when - now) / 60_000);
  if (min <= -1) return 'Started';
  if (min < 1) return 'Starts now';
  if (min < 60) return `In ${min} min`;
  if (min < 48 * 60) return `In ${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
  return `In ${Math.round(min / 1440)} days`;
}

/**
 * A calendar file made on this device. It holds the time, the topic and a reminder, and no link: a file that is
 * passed on cannot let anyone into the call.
 */
export function icsFor(id: string, when: number, video: boolean, topic: string | undefined, withWhom: string, mins = SCHED_MINS): string {
  const z = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const fold = (l: string) => l.replace(/(.{1,73})/g, '$1\r\n ').replace(/\r\n $/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GateCape//Scheduled call//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${id}@capetown`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(when)}`, `DTEND:${z(when + mins * 60_000)}`,
    fold(`SUMMARY:${esc(`GateCape ${video ? 'video' : 'voice'} call with ${withWhom}${topic ? `: ${topic}` : ''}`)}`),
    fold(`DESCRIPTION:${esc('Open GateCape at this time and press Join in the chat.')}`),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:GateCape call', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

/** Form for a new scheduled call, or for changing one (author only). */
export function ScheduleForm({ conv, edit, video: videoInit, at, onClose, onSaved }: { conv: Conversation; edit?: Message; video?: boolean; /** The time to begin with, chosen in the calendar. */ at?: number; onClose: () => void; onSaved?: (when: number) => void }) {
  const start = edit?.sched ? new Date(edit.sched.when) : at ? new Date(at) : (() => { const d = new Date(Date.now() + 3_600_000); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return d; })();
  const [date, setDate] = useState(dateField(start));
  const [time, setTime] = useState(timeField(start));
  const [video, setVideo] = useState(edit?.sched ? edit.sched.video : !!videoInit);
  const [mins, setMins] = useState(edit?.sched?.mins ?? SCHED_MINS);
  const [topic, setTopic] = useState(edit?.sched?.topic ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The fields are read in this device's time zone; the result is one exact moment for everybody.
  const when = momentOf(date, time), valid = Number.isFinite(when);
  const save = async () => {
    if (!valid) return setError('Choose a date and a time, the time as 22:31.');
    if (when <= Date.now()) return setError('Choose a time in the future.');
    setBusy(true);
    try {
      if (edit) await engine.changeScheduled(conv.id, edit.id, { when, mins, video, topic: topic.trim() || null });
      else await engine.scheduleCall(conv.id, when, video, topic, mins);
      onClose();
      onSaved?.(when);
    } catch (e: any) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="backdrop" onClick={onClose}>
      <form className="modal schedform" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <header><b>{edit ? 'Change Scheduled Call' : 'Schedule Call'}</b><button type="button" className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="schedrow">
            <label>Date<input type="date" name="date" value={date} min={dateField(new Date())} onChange={(e) => setDate(e.target.value)} required /></label>
            <label>Time<input type="text" name="time" inputMode="numeric" autoComplete="off" placeholder="22:31" maxLength={5} pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]" title="Time as 22:31 (24 hours)" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
            <label>Length<select name="mins" value={mins} onChange={(e) => setMins(Number(e.target.value))}>{[...new Set([...LENGTHS, mins])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{lengthText(n)}</option>)}</select></label>
          </div>
          <div className="seg" role="radiogroup" aria-label="Call type">
            <button type="button" role="radio" aria-checked={!video} className={!video ? 'on' : ''} name="voice" onClick={() => setVideo(false)}><Icon d={I.phone} size={18} /> Voice</button>
            <button type="button" role="radio" aria-checked={video} className={video ? 'on' : ''} name="video" onClick={() => setVideo(true)}><Icon d={I.video} size={18} /> Video</button>
          </div>
          <label>Topic (optional)<input name="topic" value={topic} maxLength={SCHED_TOPIC_MAX} placeholder="What is it about?" onChange={(e) => setTopic(e.target.value)} /></label>
          {valid && <p className="muted small schedwhen">{fmtWhen(when)}. Everyone sees it in their own time zone.</p>}
          {error && <p className="error">{error}</p>}
          <button className="primary" name="schedsave" disabled={busy}>{edit ? 'Save Changes' : 'Schedule'}</button>
          <p className="groupnote">The time and topic are in the encrypted chat, and in the Calendar of everyone in it. People are reminded 10 minutes before and at the start; it does not ring like a call.</p>
        </div>
      </form>
    </div>
  );
}

/** The card of a scheduled call inside the chat. */
export function SchedCard({ m, conv, onJoin }: { m: Message; conv: Conversation; onJoin: (video: boolean) => void }) {
  const sc = m.sched!;
  const [now, setNow] = useState(Date.now());
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);
  const me = engine.me!.id;
  const going = Object.entries(sc.rsvp).filter(([u, v]) => v && conv.userIds.includes(u)).map(([u]) => u);
  const cant = Object.entries(sc.rsvp).filter(([u, v]) => !v && conv.userIds.includes(u)).map(([u]) => u);
  const over = schedOver(sc, now);
  const names = (ids: string[]) => ids.map((u) => (u === me ? 'You' : engine.nameOf(u))).join(', ');
  const withWhom = conv.kind === 'group' ? conv.title ?? 'group' : engine.nameOf(conv.userIds.find((u) => u !== me) ?? me);
  const act = (p: Promise<unknown>) => p.catch((e) => setError(e.message));
  const download = () => {
    const url = URL.createObjectURL(new Blob([icsFor(m.id, sc.when, sc.video, sc.topic, withWhom, sc.mins)], { type: 'text/calendar' }));
    const a = document.createElement('a'); a.href = url; a.download = 'capetown-call.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  return (
    <div className={`schedcard ${sc.cancelled ? 'cancelled' : ''}`} data-when={sc.when}>
      <div className="schedtop">
        <span className="cardicon"><Icon d={sc.video ? I.video : I.phone} size={22} /></span>
        <div>
          <b>{sc.cancelled ? 'Cancelled call' : `Scheduled ${sc.video ? 'video' : 'voice'} call`}</b>
          <div className="schedtime">{fmtWhen(sc.when)}</div>
          {sc.mins && !sc.cancelled && <div className="muted small schedmins">{lengthText(sc.mins)}</div>}
          {!sc.cancelled && <div className="muted small scheduntil">{over ? 'Finished' : untilText(sc.when, now)}{sc.changed ? ' · changed' : ''}</div>}
        </div>
      </div>
      {sc.topic && <div className="schedtopic">{sc.topic}</div>}
      {!sc.cancelled && !over && (
        <>
          {(going.length > 0 || cant.length > 0) && (
            <div className="muted small schedwho">
              {going.length > 0 && <div>Going: {names(going)}</div>}
              {cant.length > 0 && <div>Can't: {names(cant)}</div>}
            </div>
          )}
          {schedJoinable(sc, now) && !conv.left && <button className="primary schedjoin" name="schedjoin" onClick={() => onJoin(sc.video)}><Icon d={sc.video ? I.video : I.phone} size={18} /> Join</button>}
          <div className="schedbtns">
            <button name="going" className={sc.rsvp[me] === true ? 'on' : ''} onClick={() => act(engine.rsvpScheduled(conv.id, m.id, true))}>Going</button>
            <button name="cant" className={sc.rsvp[me] === false ? 'on' : ''} onClick={() => act(engine.rsvpScheduled(conv.id, m.id, false))}>Can't</button>
            <button name="ics" onClick={download} title="Save a file for another calendar, such as Outlook or Google">Calendar File</button>
          </div>
          {m.mine && (
            <div className="schedbtns author">
              <button name="schedchange" onClick={() => setEditing(true)}>Change</button>
              <button name="schedcancel" className="dangertext" onClick={() => confirm('Cancel this scheduled call for everyone?') && act(engine.changeScheduled(conv.id, m.id, { cancel: true }))}>Cancel Call</button>
            </div>
          )}
        </>
      )}
      {error && <div className="error small">{error}</div>}
      {editing && <ScheduleForm conv={conv} edit={m} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** Scheduled messages of one chat: write now, this device sends at the chosen time. */
export function LaterForm({ conv, text: textInit, edit, onClose, onDone }: { conv: Conversation; text?: string; edit?: LaterMsg; onClose: () => void; onDone?: () => void }) {
  const start = edit ? new Date(Math.max(edit.when, Date.now() + 60_000)) : (() => { const d = new Date(Date.now() + 3_600_000); d.setSeconds(0, 0); return d; })();
  const [date, setDate] = useState(dateField(start));
  const [time, setTime] = useState(timeField(start));
  const [text, setText] = useState(edit?.text ?? textInit ?? '');
  const [error, setError] = useState<string | null>(null);
  const [y, mo, d] = date.split('-').map(Number), [h, mi] = time.split(':').map(Number);
  const when = new Date(y, (mo || 1) - 1, d || 1, h || 0, mi || 0, 0, 0).getTime();
  const save = async () => {
    try {
      if (!date || !TIME_OK.test(time) || !Number.isFinite(when)) throw new Error('Choose a date and a time, the time as 22:31.');
      if (edit) await engine.changeLater(edit.id, { when, text });
      else await engine.scheduleMessage(conv.id, text, when);
      onDone?.();
      onClose();
    } catch (e: any) { setError(e.message); }
  };
  return (
    <div className="backdrop" onClick={onClose}>
      <form className="modal schedform laterform" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <header><b>{edit ? 'Change Scheduled Message' : 'Schedule Message'}</b><button type="button" className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <textarea name="latertext" rows={3} value={text} maxLength={16000} placeholder="Message" onChange={(e) => setText(e.target.value)} />
          <div className="schedrow">
            <label>Date<input type="date" name="date" value={date} min={dateField(new Date())} onChange={(e) => setDate(e.target.value)} required /></label>
            <label>Time<input type="text" name="time" inputMode="numeric" autoComplete="off" placeholder="22:31" maxLength={5} pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]" title="Time as 22:31 (24 hours)" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
          </div>
          {Number.isFinite(when) && <p className="muted small schedwhen">{fmtWhen(when)}</p>}
          {error && <p className="error">{error}</p>}
          <button className="primary" name="latersave">{edit ? 'Save Changes' : 'Schedule'}</button>
          <p className="groupnote">The message waits on this device and nobody sees it before. This device sends it at that time, so GateCape must be open here then. If it is closed you get a reminder. Opened within 30 minutes, the app sends it; later than that it waits here for you to send or delete.</p>
        </div>
      </form>
    </div>
  );
}

export function LaterList({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const list = engine.laterFor(conv.id);
  const [edit, setEdit] = useState<LaterMsg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = (p: Promise<unknown>) => p.catch((e) => setError(e.message));
  useEffect(() => { if (!list.length && !edit) onClose(); }, [list.length, !!edit]);
  if (edit) return <LaterForm conv={conv} edit={edit} onClose={() => setEdit(null)} />;
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal laterlist" onClick={(e) => e.stopPropagation()}>
        <header><b>Scheduled Messages</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {list.map((x) => (
            <div key={x.id} className={`lateritem ${x.missed ? 'missed' : ''}`}>
              <div className="muted small"><Icon d={I.clock} size={13} stroke={2.2} /> {fmtWhen(x.when)}{x.missed ? (x.error ? ` · not sent: ${x.error}` : ' · not sent, the app was closed at the time') : ''}</div>
              <div className="latertext">{x.text}</div>
              <div className="schedbtns">
                <button name="laternow" onClick={() => act(engine.sendLaterNow(x.id))}>Send Now</button>
                <button name="laterchange" onClick={() => setEdit(x)}>Change</button>
                <button name="laterdelete" className="dangertext" onClick={() => act(engine.cancelLater(x.id))}>Delete</button>
              </div>
            </div>
          ))}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  );
}
