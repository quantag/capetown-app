// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState } from 'react';
import { NeedAccount } from '../lib/guest';
import { onToolsArrived } from '../lib/tools/changed';
import type { Choice } from '../lib/tuner/choice';
import { listen, type Ear } from '../lib/tuner/listen';
import { A4_MAX, A4_MIN, IN_TUNE, INSTRUMENTS, advice, centsFrom, hzOf, instrument, letter, nearest, octave, range, stringFor, tuning } from '../lib/tuner/notes';
import { steady } from '../lib/tuner/pitch';
import { read, write } from '../lib/tuner/store';
import { hush, pluck, sounding } from '../lib/tuner/tone';
import { Full } from './Full';
import { I, Icon } from './icons';
import './tuner.css';

/**
 * The Tuner, a tool in Apps (folder Music, lib/appGroups.ts): it listens to one string of a guitar, a ukulele or another instrument and shows
 * whether it is too low or too high, and it plays the note of a string to tune by ear.
 *
 * What the microphone hears is looked at on the device (lib/tuner/pitch.ts) and then dropped: nothing is recorded,
 * kept or sent. On the public page a browser may not use the microphone at all, so there the notes can be played and
 * listening asks for the sign-in (lib/tuner/listen.ts).
 */
interface Reading { note: number; /** Which string of the tuning, -1 for a note of no string. */ string: number; cents: number; hz: number }
/** How long a reading stays after the string died away. */
const HOLD_MS = 2500;
/** The dial shows this many cents to each side. */
const SPAN = 50;
const TURN = 62;
const at = (deg: number, r: number): [number, number] => [150 + r * Math.sin((deg * Math.PI) / 180), 150 - r * Math.cos((deg * Math.PI) / 180)];
const arc = (from: number, to: number, r: number) => { const [a, b] = at(from, r), [c, d] = at(to, r); return `M${a.toFixed(1)} ${b.toFixed(1)}A${r} ${r} 0 0 1 ${c.toFixed(1)} ${d.toFixed(1)}`; };
const TICKS = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50];
const SAY = { ok: 'In tune', up: 'Too low', down: 'Too high' } as const, DO = { ok: '', up: 'Tighten the string', down: 'Loosen the string' } as const;

export default function Tuner({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [ear, setEar] = useState<Ear | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** The string the person chose; null: whichever string sounds. */
  const [lock, setLock] = useState<number | null>(null);
  const [got, setGot] = useState<Reading | null>(null);
  const [live, setLive] = useState(false);
  const here = useRef(true), latest = useRef<Choice | null>(null), earNow = useRef<Ear | null>(null);

  useEffect(() => {
    here.current = true;
    const load = () => read().then((c) => { if (here.current) { latest.current = c; setChoice(c); } });
    void load();
    // What another device of mine chose meanwhile.
    const off = onToolsArrived(() => void load());
    return () => { here.current = false; off(); earNow.current?.stop(); earNow.current = null; hush(); };
  }, []);
  const change = useCallback((f: (c: Choice) => Choice) => { const c = f(latest.current!); latest.current = c; setChoice(c); void write(c).catch(() => {}); }, []);

  const ins = instrument(choice?.instrument), tun = tuning(ins, choice?.tunings[ins.id]), a4 = choice?.a4 ?? 440;
  const strings = tun.strings, key = `${ins.id}/${tun.id}`;
  // Another instrument has other strings.
  useEffect(() => { setLock(null); setGot(null); }, [key]);

  const stop = useCallback(() => { earNow.current?.stop(); earNow.current = null; setEar(null); setLive(false); }, []);
  const start = async () => {
    if (busy || earNow.current) return;
    setBusy(true); setErr(null); hush();
    try {
      const e = await listen();
      if (!here.current) { e.stop(); return; }
      earNow.current = e; setEar(e); setGot(null);
    } catch (e: any) { if (here.current && !(e instanceof NeedAccount)) setErr(e?.message ?? String(e)); }
    finally { if (here.current) setBusy(false); }
  };
  // A window that is out of sight gives the microphone back.
  useEffect(() => { const hid = () => { if (document.hidden) stop(); }; document.addEventListener('visibilitychange', hid); return () => document.removeEventListener('visibilitychange', hid); }, [stop]);
  // The screen stays on while listening: both hands are on the instrument.
  useEffect(() => {
    if (!ear) return;
    let lockOn: { release(): Promise<void> } | null = null, over = false;
    (navigator as any).wakeLock?.request?.('screen').then((l: any) => { if (over) void l.release().catch(() => {}); else lockOn = l; }).catch(() => {});
    return () => { over = true; void lockOn?.release().catch(() => {}); };
  }, [ear]);

  useEffect(() => {
    if (!ear) return;
    const { low, high } = range(tun, a4), list: number[] = [];
    let frame = 0, next = 0, now: Reading | null = null, heardAt = 0, want = '', wanted = 0;
    const tick = (t: number) => {
      frame = requestAnimationFrame(tick);
      if (t < next) return;
      const began = performance.now(), h = sounding() ? null : ear.hear(low, high);
      // Slow devices listen less often, so that the window stays quick.
      next = t + Math.max(55, (performance.now() - began) * 3);
      if (h) {
        const s = lock ?? (strings.length ? stringFor(tun, h.hz, a4) : -1), note = s >= 0 ? strings[s] : nearest(h.hz, a4), k = `${s}/${note}`;
        // Another string or note only when it is heard twice in a row: one stray reading moves nothing.
        if (now && k !== `${now.string}/${now.note}`) { if (k !== want) { want = k; wanted = 1; return; } if (++wanted < 2) return; list.length = 0; }
        want = '';
        list.push(centsFrom(h.hz, note, a4)); if (list.length > 5) list.shift();
        now = { note, string: s, cents: steady(list), hz: h.hz }; heardAt = t;
        setGot(now); setLive(true);
      } else if (now && t - heardAt > HOLD_MS) { now = null; list.length = 0; setGot(null); setLive(false); }
      else if (now && t - heardAt > 300) { list.length = 0; setLive(false); }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ear, key, a4, lock]);

  const press = (i: number) => {
    setLock((l) => (l === i ? null : i)); setGot(null);
    if (choice?.sound) pluck(hzOf(strings[i], a4));
  };
  const shown = got && (ear || live) ? got : null, how = shown ? advice(shown.cents) : null;
  const turn = shown ? (Math.max(-SPAN, Math.min(SPAN, shown.cents)) / SPAN) * TURN : 0;
  const target = shown ? shown.note : lock !== null ? strings[lock] : null, cents = shown ? Math.round(shown.cents) : null;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal tuner" role="dialog" aria-label="Tuner" data-tuner={!choice ? 'wait' : ear ? 'listening' : 'idle'} data-note={shown ? `${letter(shown.note)}${octave(shown.note)}` : ''} data-cents={cents ?? ''} data-advice={how ?? ''} onClick={(e) => e.stopPropagation()}>
        <header>
          <b>Tuner</b>
          {choice && <button className="round flat" name="tuner-sound" aria-pressed={choice.sound} aria-label="Play the note of a string when it is pressed" title={choice.sound ? 'The strings play their note' : 'The strings are silent'} onClick={() => { if (choice.sound) hush(); change((c) => ({ ...c, sound: !c.sound })); }}><Icon d={choice.sound ? I.speaker : <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="m16.500 9.500 5 5M21.500 9.500l-5 5" /></>} /></button>}
          <Full app="tuner" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        {choice && <div className="body">
          <div className="tnpick">
            <label><span className="small muted">Instrument</span>
              <select name="tuner-instrument" value={ins.id} onChange={(e) => change((c) => ({ ...c, instrument: e.target.value }))}>{INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
            {ins.tunings.length > 1 && <label><span className="small muted">Tuning</span>
              <select name="tuner-tuning" value={tun.id} onChange={(e) => change((c) => ({ ...c, tunings: { ...c.tunings, [ins.id]: e.target.value } }))}>{ins.tunings.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
          </div>

          <div className={`tndial${how ? ` tn-${how}` : ''}${shown && !live ? ' tnold' : ''}`} aria-live="polite">
            <svg viewBox="0 0 300 172" role="img" aria-label={shown ? `${letter(shown.note)}, ${cents === 0 ? 'in tune' : `${Math.abs(cents!)} cents ${cents! < 0 ? 'too low' : 'too high'}`}` : 'Nothing heard yet'}>
              <path className="tnarc" d={arc(-TURN, TURN, 122)} />
              <path className="tngood" d={arc((-IN_TUNE / SPAN) * TURN - 1.5, (IN_TUNE / SPAN) * TURN + 1.5, 122)} />
              {TICKS.map((c) => { const d = (c / SPAN) * TURN, [x1, y1] = at(d, c % 50 === 0 ? 100 : 108), [x2, y2] = at(d, 114); return <line key={c} className="tntick" x1={x1} y1={y1} x2={x2} y2={y2} />; })}
              <text className="tnside" x="34" y="148" textAnchor="middle">♭</text>
              <text className="tnside" x="266" y="148" textAnchor="middle">♯</text>
              <g className="tnneedle" style={{ transform: `rotate(${turn.toFixed(2)}deg)` }}><path d="M150 84 150 36" /></g>
            </svg>
            <div className="tnnote" data-tuner-note>{target !== null ? <>{letter(target)}<sub>{octave(target)}</sub></> : <span className="tnnone">–</span>}</div>
            <p className="tnsay" data-tuner-say>{shown ? <><b>{SAY[how!]}</b>{how !== 'ok' && <> {cents! > 0 ? '+' : '−'}{Math.abs(cents!)} cents{strings.length ? `. ${DO[how!]}` : ''}</>}</> : ear ? 'Play one string and let it ring.' : guest ? 'Press a string to hear its note and tune by ear.' : 'Press Start and play one string.'}</p>
            <p className="small muted tnhz">{shown ? `${shown.hz.toFixed(1)} Hz, the note is ${hzOf(shown.note, a4).toFixed(1)} Hz` : '\u00a0'}</p>
          </div>

          {strings.length > 0 ? <div className="tnstrings" role="group" aria-label="Strings">
            {strings.map((s, i) => <button key={i} name={`tuner-string-${i + 1}`} data-note={`${letter(s)}${octave(s)}`} aria-pressed={lock === i} className={shown?.string === i ? `on${how === 'ok' ? ' good' : ''}` : ''} title={lock === i ? 'Listen to every string again' : `Only this string${choice.sound ? ', and hear its note' : ''}`} onClick={() => press(i)}>{letter(s)}<sub>{octave(s)}</sub></button>)}
          </div> : <div className="tnstrings"><button name="tuner-a" className="tnref" onClick={() => pluck(a4)}><Icon d={I.speaker} size={18} /> Hear A, {a4} Hz</button></div>}
          {strings.length > 0 && !guest && <p className="small muted tnhint">{lock !== null ? `Only the string ${letter(strings[lock])}${octave(strings[lock])} is listened for. Press it again for all strings.` : `Any string is found by itself. Press one to ${choice.sound ? 'hear its note and ' : ''}listen for it alone.`}</p>}

          {err && <p className="error small" role="alert">{err}</p>}
          <div className="tnacts">
            <button name="tuner-listen" className={ear ? 'secondary' : ''} aria-pressed={!!ear} disabled={busy} onClick={() => (ear ? stop() : void start())}><Icon d={I.mic} size={20} /> {ear ? 'Stop' : busy ? 'Starting…' : 'Start'}</button>
            <div className="tna4" role="group" aria-label="The pitch of A">
              <button className="round flat" name="tuner-a4-down" aria-label="A lower" disabled={a4 <= A4_MIN} onClick={() => change((c) => ({ ...c, a4: Math.max(A4_MIN, c.a4 - 1) }))}>−</button>
              <button className="link" name="tuner-a4" title="Back to 440 Hz" onClick={() => change((c) => ({ ...c, a4: 440 }))}>A = <b>{a4}</b> Hz</button>
              <button className="round flat" name="tuner-a4-up" aria-label="A higher" disabled={a4 >= A4_MAX} onClick={() => change((c) => ({ ...c, a4: Math.min(A4_MAX, c.a4 + 1) }))}>+</button>
            </div>
          </div>
          <p className="small muted tnprivate">{guest ? 'Here the notes of the strings can be played. With a free account the Tuner also listens to your instrument.' : 'What the microphone hears is looked at on your device only. Nothing is recorded or sent.'}</p>
        </div>}
      </div>
    </div>
  );
}
