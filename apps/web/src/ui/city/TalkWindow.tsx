// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LINE_MAX, type Line, type TalkState, type Talks } from '../../lib/city/talk';
import { REASONS } from '../../lib/reasons';
import { I, Icon } from '../icons';

/**
 * The windows of a talk in the village (lib/city/talk.ts): somebody asks, I wait for an answer, and the talk itself. Never
 * translated by the browser: that would send what two people write to the maker of the browser.
 */
export interface TalkTools {
  /** With an account: report somebody by the id of their seat, and never meet them again. */
  report?: (id: string, reason: string, note: string, lines: { text: string; at: number; mine: boolean }[]) => Promise<void>;
  block?: (id: string) => Promise<void>;
  /** No talks with guests, and with people who show no name, from now on. */
  never: () => void;
}
export const called = (name: string) => name || 'Somebody with no name';
const PICKED = 5;

export function TalkWindow({ state, talks, tools }: { state: TalkState; talks: Talks; tools: TalkTools }) {
  const [line, setLine] = useState(''), [form, setForm] = useState(false), [reason, setReason] = useState(''), [note, setNote] = useState(''), [picked, setPicked] = useState<Line[]>([]), [said, setSaid] = useState('');
  const list = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null);
  const { ask, asked, talk } = state, id = talk?.id ?? '', count = talk?.lines.length ?? 0;
  useEffect(() => { setLine(''); setForm(false); setReason(''); setNote(''); setPicked([]); setSaid(''); if (id && !matchMedia('(pointer: coarse)').matches) field.current?.focus(); }, [id]);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [count, form]);
  const block = async (who: string) => { talks.block(who); try { await tools.block?.(who); } catch { /* not heard any more on this device at least */ } };
  const send = (e: FormEvent) => { e.preventDefault(); if (talks.say(line)) setLine(''); };
  // What is ticked is the line itself, not its place: the list moves on while the form is open.
  const report = async () => {
    if (!talk || !tools.report) return;
    setSaid('Sending…');
    try { await tools.report(talk.id, reason, note.trim(), [...picked].sort((a, b) => a.at - b.at).map((l) => ({ text: l.text, at: l.at, mine: l.mine }))); setForm(false); setSaid('Thank you. A moderator will look at it. The other person is not told.'); }
    catch (e) { setSaid(e instanceof Error ? e.message : 'That did not work. Please try again.'); }
  };

  if (ask && !talk) return (
    <div className="cynote cytold cyask" role="alertdialog" aria-label="Somebody wants to talk" data-ask={ask.name || 'no name'} translate="no">
      <p><b>{called(ask.name)}</b> wants to talk to you.</p>
      <p><button type="button" name="talkyes" onClick={() => void talks.answer(true)}>Talk</button><button type="button" name="talkno" className="quiet" onClick={() => void talks.answer(false)}>Not now</button></p>
      <p className="cysmallrow"><button type="button" name="talkblock" onClick={() => void block(ask.id)}>Block</button><button type="button" name="talknever" onClick={() => { void talks.answer(false); tools.never(); }}>No talks with guests</button></p>
    </div>
  );
  if (asked && !talk) return (
    <div className="cynote cytold cyask" role="status" data-asked={asked.none ? 'none' : 'waiting'} translate="no">
      <p>{asked.none ? <>No answer from <b>{called(asked.name)}</b>.</> : <>Asking <b>{called(asked.name)}</b>…</>}</p>
      <p><button type="button" name="talkdrop" className="quiet" onClick={() => talks.drop()}>{asked.none ? 'OK' : 'Cancel'}</button></p>
    </div>
  );
  if (!talk) return null;
  return (
    <section className="cytalk notranslate" translate="no" aria-label={`Talk with ${called(talk.name)}`} data-talk={talk.over ?? 'on'}>
      <header>
        <b>{called(talk.name)}</b>
        {tools.report && <button type="button" name="talkreport" onClick={() => { setForm(!form); setSaid(''); }}>Report</button>}
        <button type="button" name="talkblock" onClick={() => void block(talk.id)}>Block</button>
        <button type="button" name="talkend" aria-label="End the talk" title="End the talk" onClick={() => talks.end()}><Icon d={I.close} size={18} stroke={2.4} /></button>
      </header>
      {form ? (
        <div className="cyreport">
          <b>What is wrong?</b>
          {REASONS.map((r) => <label key={r.id}><input type="radio" name="talkreason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} /> {r.label}</label>)}
          <input name="talknote" aria-label="A note for the moderators" placeholder="A note for the moderators (optional)" maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
          {count > 0 && <><b>Lines to show them, up to {PICKED}</b>{talk.lines.map((l, i) => <label key={i}><input type="checkbox" name="talkline" checked={picked.includes(l)} disabled={!picked.includes(l) && picked.length >= PICKED} onChange={() => setPicked(picked.includes(l) ? picked.filter((x) => x !== l) : [...picked, l])} /> <span>{l.mine ? 'You: ' : ''}{l.text}</span></label>)}</>}
          <p><button type="button" name="talkreportsend" disabled={!reason || said === 'Sending…'} onClick={() => void report()}>Send the report</button><button type="button" className="quiet" onClick={() => setForm(false)}>Back</button></p>
        </div>
      ) : (
        <div className="cylines" ref={list} role="log" aria-live="polite">
          <p className="cywarn">You don’t know who this is. Don’t give your address, school or phone number.</p>
          {talk.lines.map((l, i) => <p key={i} data-line={l.mine ? 'mine' : 'theirs'}>{l.text}</p>)}
          {talk.over && <p className="cyover">{called(talk.name)} left. When you close this window, the talk is gone.</p>}
        </div>
      )}
      {said && <p className="cysaid" role="status">{said}</p>}
      {!form && !talk.over && <form onSubmit={send}><input ref={field} name="talkline" aria-label="Write a message" placeholder="Write a message" autoComplete="off" maxLength={LINE_MAX} value={line} onChange={(e) => setLine(e.target.value)} /><button type="submit" name="talksend" disabled={!line.trim()}>Send</button></form>}
      <small>GateCape does not save this talk. If one of you reports it, the lines they choose go to our moderators. The other person can copy what you write.</small>
    </section>
  );
}
