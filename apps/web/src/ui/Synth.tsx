// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type PointerEvent as Ptr, type ReactNode } from 'react';
import { encryptAndUpload } from '../lib/attachments';
import { engine } from '../lib/engine';
import { bars } from '../lib/recorder';
import { dateTime } from '../lib/time';
import { Machine } from '../lib/synth/machine';
import { recordMic, type MicTake } from '../lib/synth/mic';
import { echoSteps, loudness, render, wav } from '../lib/synth/sound';
import {
  BPM_MAX, BPM_MIN, ENGINES, KITS, MAX_BARS, MIC, NAME_MAX, PADS, PAD_NAMES, STEPS, TRACKS, blank, demo, double, isEmpty, lengthOf, setBars, setStep, stepTime, withDrums, withTrack,
  type Channel, type Song,
} from '../lib/synth/song';
import { deleteTape, listTapes, loadTape, saveTape, type TapeInfo } from '../lib/synth/store';
import { Avatar } from './Avatar';
import { convAvatar, convTitle } from './Main';
import { Screen, type Look, type Page } from './synthScreen';
import { I, Icon } from './icons';
import './synth.css';

/**
 * The Pocket Synth, a tool in Apps, drawn after the person's own picture ("FORM 01"): eight sounds, drums, a tape of
 * four tracks and a mixer. The buttons stay where they are and mean something else on each page, as their labels
 * say. What a tape is lives in lib/synth/song, how it sounds in lib/synth/sound, playing and recording in
 * lib/synth/machine; this file is the front of the box. Tapes stay on this device until one is sent.
 */
export default function Synth({ onClose }: { onClose: () => void }) {
  const [song, setSong] = useState<Song | null>(null);
  const [shelf, setShelf] = useState(false);
  // The tape used last lies in the machine; the very first time it is a short tune, so that Play plays something.
  useEffect(() => {
    let live = true;
    listTapes().then(async (l) => (l[0] && (await loadTape(l[0].id))) || demo()).catch(() => demo()).then((s) => { if (live) setSong(s); });
    return () => { live = false; };
  }, []);
  return (
    <div className="backdrop top pxback" onClick={onClose}>
      <div className="modal pocket" onClick={(e) => e.stopPropagation()}>
        {song && <Box key={song.id} start={song} asleep={shelf} onShelf={() => setShelf(true)} onClose={onClose} />}
      </div>
      {shelf && song && <Shelf now={song.id} onOpen={(s) => { setSong(s); setShelf(false); }} onClose={() => setShelf(false)} />}
    </div>
  );
}

const S = {
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />, redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  tapes: <><rect x="3" y="6" width="18" height="12.500" rx="2.500" /><circle cx="8.500" cy="12" r="2" /><circle cx="15.500" cy="12" r="2" /><path d="M8.500 14h7" /></>,
  home: <path d="M7 6v12M18 6v12l-8-6z" fill="currentColor" strokeLinejoin="round" />, stop: <rect x="6.500" y="6.500" width="11" height="11" rx="1" fill="currentColor" stroke="none" />, rec: <circle cx="12" cy="12" r="6.500" fill="currentColor" stroke="none" />,
};
const PAGES: Page[] = ['synth', 'drum', 'tape', 'mix'];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const NOTES = ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B'];
const isBlack = (n: number) => [1, 3, 6, 8, 10].includes(n % 12);
/** The keys of a computer, laid out like the keys of a piano. */
const TYPED = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'];

/** Turns by pulling up or to the right, by the wheel and by the arrow keys; a double click puts it back. */
function useTurn(value: number, set: (v: number, fine?: boolean) => void, back: number, done: () => void, travel = 170) {
  const drag = useRef<{ x: number; y: number; v: number } | null>(null), el = useRef<HTMLDivElement>(null);
  const now = useRef({ value, set, done }); now.current = { value, set, done };
  useEffect(() => {
    const e = el.current; if (!e) return;
    let t: ReturnType<typeof setTimeout>;
    const on = (w: WheelEvent) => { w.preventDefault(); now.current.set(clamp(now.current.value - Math.sign(w.deltaY) * 0.03)); clearTimeout(t); t = setTimeout(() => now.current.done(), 500); };
    e.addEventListener('wheel', on, { passive: false }); return () => { clearTimeout(t); e.removeEventListener('wheel', on); };
  }, []);
  return {
    ref: el, tabIndex: 0, role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(value * 100),
    onPointerDown: (e: Ptr) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, v: value }; set(value); },
    onPointerMove: (e: Ptr) => { const d = drag.current; if (d) set(clamp(d.v + (d.y - e.clientY + (e.clientX - d.x)) / travel)); },
    onPointerUp: () => { drag.current = null; done(); }, onPointerCancel: () => { drag.current = null; done(); },
    onDoubleClick: () => { set(back); done(); },
    onKeyDown: (e: React.KeyboardEvent) => { const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key]; if (d) { e.preventDefault(); set(clamp(value + d)); done(); } },
  };
}

interface KnobSpec { label: string; value: number; back: number; set: (v: number) => void; show?: (v: number) => string }
function Knob({ k, i, onSay, onDone }: { k: KnobSpec; i: number; onSay: (s: string) => void; onDone: () => void }) {
  const say = (v: number) => onSay(`${k.label} ${k.show ? k.show(v) : Math.round(v * 99)}`);
  const turn = useTurn(k.value, (v) => { k.set(v); say(v); }, k.back, onDone);
  return (
    <div className="pxknob" data-knob={i}>
      <div className="pxturn" {...turn} aria-label={k.label} aria-valuetext={k.show?.(k.value)}>
        <svg viewBox="-50 -50 100 100" aria-hidden="true">{Array.from({ length: 15 }, (_, d) => { const a = ((-135 + d * (270 / 14)) * Math.PI) / 180; return <circle key={d} cx={Math.sin(a) * 47} cy={-Math.cos(a) * 47} r="1.35" />; })}</svg>
        <i className="pxbase" /><i className="pxcap"><b style={{ transform: `rotate(${-135 + k.value * 270}deg)` }} /></i>
      </div>
      <span>{k.label}</span>
    </div>
  );
}

function Btn({ on, children, className = '', ...p }: { on?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`pxb ${on ? 'on' : ''} ${className}`} aria-pressed={on} {...p}>{children}</button>;
}

const useMedia = (q: string) => { const [m, set] = useState(() => matchMedia(q).matches); useEffect(() => { const l = matchMedia(q), f = () => set(l.matches); f(); l.addEventListener('change', f); return () => l.removeEventListener('change', f); }, [q]); return m; };

function Box({ start, asleep, onShelf, onClose }: { start: Song; asleep: boolean; onShelf: () => void; onClose: () => void }) {
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const box = useRef<Machine | null>(null); const m = (box.current ??= new Machine(start));
  const [page, setPage] = useState<Page>('synth');
  const [shift, setShift] = useState(false);
  const [pad, setPad] = useState(0), [strip, setStrip] = useState(0), [bar, setBar] = useState<number | null>(null), [roll, setRoll] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [mic, setMic] = useState<MicTake | null>(null), [waiting, setWaiting] = useState(false);
  const [dialog, setDialog] = useState<'send' | 'help' | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const s = m.song, small = useMedia('(max-width: 760px) and (orientation: portrait)');
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), micRef = useRef<MicTake | null>(null);
  const tell = (text: string, bad = false) => setNote({ text, bad });
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), note.bad ? 7000 : 3500); return () => clearTimeout(t); }, [note]);

  // ---------- keeping ----------
  const saved = useRef(start);
  const flush = useCallback(() => { const now = m.song; if (now === saved.current) return; saved.current = now; saveTape(now).catch((e) => { if (saved.current === now) saved.current = start; tell(`Could not save: ${e.message}`, true); }); }, [m, start]);
  useEffect(() => { const t = setTimeout(flush, 500); return () => clearTimeout(t); }, [s, flush]);
  useEffect(() => {
    m.onChange = redraw;
    const away = () => { if (document.hidden) { m.hush(); micRef.current?.cancel(); micRef.current = null; setMic(null); flush(); } };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', flush); micRef.current?.cancel(); m.close(); flush(); };
  }, [m, flush]);
  useEffect(() => { if (asleep || dialog) m.hush(); }, [asleep, dialog]);
  useEffect(() => { m.drumPage = page === 'drum'; if (page !== 'synth') m.letAll(); setBar(null); }, [page]);

  // ---------- the lights: the screen, the meters, where the tape stands ----------
  const look = useRef<Look>(null!); look.current = { page, shift, pad, strip, say, mic: mic ? { level: mic.level(), time: mic.time() } : null };
  useEffect(() => {
    if (say === null) return; const t = setTimeout(() => setSay(null), 1300); return () => clearTimeout(t);
  }, [say]);
  useEffect(() => {
    const screen = new Screen(); let raf = 0, odd = false;
    const seen = [0, 0];
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if ((odd = !odd)) return;
      const r = root.current, l = look.current; if (!r || !canvas.current) return;
      screen.draw(canvas.current, m, micRef.current ? { ...l, mic: { level: micRef.current.level(), time: micRef.current.time() } } : l);
      m.loud().forEach((v, i) => { seen[i] = Math.max(Math.min(1, Math.pow(v, 0.6) * 1.05), seen[i] - 0.04); const el = r.querySelectorAll<HTMLElement>('.pxmeter i')[i]; if (el) el.style.width = `${Math.round(seen[i] * 10) * 10}%`; });
      const at = m.place(), run = m.playing && m.now() >= 0, step = run ? Math.floor(at) % STEPS : -1;
      const line = r.querySelector<HTMLElement>('.pxline'); if (line) line.style.left = `${(at / lengthOf(m.song)) * 100}%`;
      if (l.page === 'drum') {
        r.querySelectorAll<HTMLElement>('.pxstep').forEach((e, i) => e.classList.toggle('now', i === step));
        const t = performance.now(); r.querySelectorAll<HTMLElement>('.pxpad').forEach((e, i) => e.classList.toggle('lit', t >= m.lit[i] && t - m.lit[i] < 110));
      }
      if (l.page === 'mix') r.querySelectorAll<HTMLElement>('.pxstrip .pxlevel').forEach((e, i) => { e.style.height = `${Math.min(100, Math.pow(m.loudOf(i), 0.6) * 110)}%`; });
    };
    frame(); return () => cancelAnimationFrame(raf);
  }, [m]);

  // ---------- the microphone ----------
  const micStop = useCallback(async () => {
    const t = micRef.current; if (!t) return; micRef.current = null; setMic(null); setWaiting(true);
    try { const data = await t.stop(); m.apply({ ...withTrack(m.song, m.track, { p: m.song.tracks[m.track].p.map((p, i) => (i === MIC ? [...ENGINES[MIC].preset] : p)) }), mics: m.song.mics.map((x, i) => (i === m.track ? data : x)) }); tell('Play it on the keys.'); } catch (e: any) { tell(e.message, true); } finally { setWaiting(false); }
  }, [m]);
  const micStart = async () => {
    m.hush(); setWaiting(true); setNote(null);
    try { const t = await recordMic(() => void micStop()); if (!root.current || document.hidden) return t.cancel(); micRef.current = t; setMic(t); } catch (e: any) { tell(e.message, true); } finally { setWaiting(false); }
  };

  // ---------- keys of a computer ----------
  const base = (small ? 60 : 48) + m.octave * 12;
  const octave = (d: number) => { m.letAll(); m.octave = clamp(m.octave + d, -2, 3); setSay(`Octave ${m.octave > 0 ? '+' : ''}${m.octave}`); redraw(); };
  const live = useRef({ base, page, pad, octave }); live.current = { base, page, pad, octave };
  const busy = asleep || !!dialog || !!mic || name !== null;
  useEffect(() => {
    if (busy) return;
    const down = new Map<string, number>();
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (el.closest?.('input, textarea')) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) m.redo(); else m.undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const l = live.current;
      if (e.code === 'Space') { if (el.closest?.('button:focus-visible')) return; e.preventDefault(); if (m.playing) m.stop(); else m.play(); return; }
      if (l.page === 'drum') { const i = e.code.startsWith('Digit') ? Number(e.code.slice(5)) - 1 : -1; if (i >= 0 && i < PADS) { m.pad(i); setPad(i); } return; }
      if (e.code === 'KeyZ') return l.octave(-1); if (e.code === 'KeyX') return l.octave(1);
      const i = TYPED.indexOf(e.code); if (i < 0 || down.has(e.code)) return;
      e.preventDefault(); down.set(e.code, l.base + i); m.down(l.base + i);
    };
    const off = (e: KeyboardEvent) => { const n = down.get(e.code); if (n !== undefined) { down.delete(e.code); m.up(n); } };
    const lost = () => { for (const n of down.values()) m.up(n); down.clear(); };
    window.addEventListener('keydown', on); window.addEventListener('keyup', off); window.addEventListener('blur', lost);
    return () => { lost(); window.removeEventListener('keydown', on); window.removeEventListener('keyup', off); window.removeEventListener('blur', lost); };
  }, [m, busy]);

  // ---------- what the knobs and buttons mean on this page ----------
  const t = s.tracks[m.track], gesture = useRef(0);
  const knobs: KnobSpec[] = useMemo(() => {
    const go = (key: string, f: (s: Song) => Song) => m.apply(f(m.song), `${key}/${gesture.current}`);
    const chan = (i: number): KnobSpec[] => {
      const c: Channel = i < TRACKS ? m.song.tracks[i] : m.song.drums, put = (k: 'level' | 'pan' | 'echo' | 'room') => (v: number) => go(`c${i}${k}`, (x) => (i < TRACKS ? withTrack(x, i, { [k]: v }) : withDrums(x, { [k]: v })));
      return [
        { label: 'LEVEL', value: c.level, back: 0.7, set: put('level') },
        { label: 'PAN', value: c.pan, back: 0.5, set: (v) => put('pan')(Math.abs(v - 0.5) < 0.025 ? 0.5 : v), show: (v) => { const x = Math.round((v - 0.5) * 100); return Math.abs(x) < 3 ? 'middle' : x < 0 ? `left ${-x}` : `right ${x}`; } },
        { label: 'ECHO', value: c.echo, back: 0, set: put('echo') }, { label: 'ROOM', value: c.room, back: 0.1, set: put('room') },
      ];
    };
    if (page === 'synth') {
      const e = ENGINES[t.slot], from = shift ? 4 : 0;
      return [0, 1, 2, 3].map((k) => {
        const i = from + k, sw = t.slot === MIC && i > 5;
        return { label: e.labels[i], value: t.p[t.slot][i], back: e.preset[i], set: (v: number) => go(`p${m.track}/${t.slot}/${i}`, (x) => withTrack(x, m.track, { p: x.tracks[m.track].p.map((p, q) => (q === t.slot ? p.map((o, z) => (z === i ? v : o)) : p)) })), show: sw ? (v: number) => (v > 0.5 ? 'on' : 'off') : undefined };
      });
    }
    if (page === 'drum') {
      if (shift) return chan(TRACKS);
      return ['TUNE', 'TONE', 'LEVEL', 'DECAY'].map((label, i) => ({ label, value: s.drums.pads[pad][i], back: i === 2 ? 0.75 : 0.5, set: (v: number) => go(`d${pad}/${i}`, (x) => withDrums(x, { pads: x.drums.pads.map((p, q) => (q === pad ? p.map((o, z) => (z === i ? v : o)) : p)) })) }));
    }
    if (page === 'tape') return [
      { label: 'TEMPO', value: (s.bpm - BPM_MIN) / (BPM_MAX - BPM_MIN), back: (120 - BPM_MIN) / (BPM_MAX - BPM_MIN), set: (v: number) => go('bpm', (x) => ({ ...x, bpm: Math.round(BPM_MIN + v * (BPM_MAX - BPM_MIN)) })), show: (v: number) => String(Math.round(BPM_MIN + v * (BPM_MAX - BPM_MIN))) },
      { label: 'SWING', value: s.swing, back: 0, set: (v: number) => go('swing', (x) => ({ ...x, swing: v })) },
      { label: 'CLICK', value: s.click, back: 0.5, set: (v: number) => go('click', (x) => ({ ...x, click: v < 0.02 ? 0 : v })), show: (v: number) => (v < 0.02 ? 'off' : String(Math.round(v * 99))) },
      { label: 'WEAR', value: s.wear, back: 0.1, set: (v: number) => go('wear', (x) => ({ ...x, wear: v })) },
    ];
    if (!shift) return chan(strip);
    return ['TIME', 'REPEAT', 'SIZE', 'MASTER'].map((label, i) => ({ label, value: s.fx[i], back: [0.45, 0.4, 0.4, 0.75][i], set: (v: number) => go(`fx${i}`, (x) => ({ ...x, fx: x.fx.map((o, z) => (z === i ? v : o)) })), show: i === 0 ? (v: number) => `${echoSteps(v)}/16` : undefined }));
  }, [s, page, shift, pad, strip, m.track]);
  const done = () => { gesture.current++; m.seal(); };

  const pickSlot = (i: number) => {
    if (page === 'synth') { m.letAll(); m.apply(withTrack(s, m.track, { slot: i })); }
    if (page === 'drum') { m.pat = i + 1; redraw(); }
    if (page === 'tape') m.apply(setBars(s, i + 1));
    if (page === 'mix' && i <= TRACKS) setStrip(i);
  };
  const slotOn = (i: number) => (page === 'synth' ? t.slot === i : page === 'drum' ? m.pat === i + 1 : page === 'tape' ? i < s.bars && s.bars <= 8 : strip === i);
  const slotName = (i: number) => (page === 'synth' ? ENGINES[i].name : page === 'drum' ? `Pattern ${i + 1}` : page === 'tape' ? `${i + 1} ${i ? 'bars' : 'bar'}` : i < TRACKS ? `Track ${i + 1}` : i === TRACKS ? 'Drums' : '');
  const step = (d: 1 | -1) => {
    if (page === 'synth') octave(d);
    if (page === 'drum') m.apply(withDrums(s, { kit: (s.drums.kit + d + KITS.length) % KITS.length }));
    if (page === 'tape') { const n = d > 0 ? double(s) : setBars(s, Math.ceil(s.bars / 2)); m.apply(n); setSay(`${n.bars} bar${n.bars > 1 ? 's' : ''}`); }
    if (page === 'mix') { const v = clamp(s.fx[3] + d * 0.05); m.apply({ ...s, fx: s.fx.map((o, i) => (i === 3 ? v : o)) }, 'master'); setSay(`MASTER ${Math.round(v * 99)}`); }
  };
  const stepName = { synth: ['Octave down', 'Octave up'], drum: ['Kit before', 'Next kit'], tape: ['Half as long', 'Twice as long, with a copy'], mix: ['Quieter', 'Louder'] }[page];
  const channel = strip < TRACKS ? s.tracks[strip] : s.drums;
  const mute = (i: number) => m.apply(i < TRACKS ? withTrack(s, i, { mute: !s.tracks[i].mute }) : withDrums(s, { mute: !s.drums.mute }));
  const four = page === 'synth' ? { label: 'HOLD', on: m.hold, title: 'Keys go on sounding', go: () => m.setHold(!m.hold) }
    : page === 'drum' ? { label: 'ROLL', on: roll, title: 'A pad kept down repeats', go: () => setRoll(!roll) }
      : page === 'tape' ? { label: 'SNAP', on: s.snap, title: 'Recorded notes go to the nearest step', go: () => { m.apply({ ...s, snap: !s.snap }); setSay(s.snap ? 'As played' : 'To the step'); } }
        : { label: 'MUTE', on: channel.mute, title: 'This channel is quiet', go: () => mute(strip) };
  const clearTrack = () => { if (!t.notes.length) return; m.apply(withTrack(s, m.track, { notes: [] })); tell(`Track ${m.track + 1} is empty. Undo brings it back.`); };
  const clearPat = () => { m.apply(withDrums(s, { pats: s.drums.pats.map((p, i) => (i === m.pat - 1 ? p.map(() => 0) : p)) })); };

  // The tempo: pull it up and down, or tap the beat.
  const taps = useRef<number[]>([]), moved = useRef(false);
  const tempo = useTurn((s.bpm - BPM_MIN) / (BPM_MAX - BPM_MIN), (v) => { const b = Math.round(BPM_MIN + v * (BPM_MAX - BPM_MIN)); if (b !== m.song.bpm) { moved.current = true; m.apply({ ...m.song, bpm: b }, `bpm/${gesture.current}`); } }, (s.bpm - BPM_MIN) / (BPM_MAX - BPM_MIN), done, 420);
  const tap = () => {
    if (moved.current) { moved.current = false; return; }
    const now = performance.now(); taps.current = [...taps.current.filter((x, i, a) => now - a[a.length - 1] < 1500), now].slice(-5);
    const a = taps.current; if (a.length < 3) { setSay('Tap the beat'); return; }
    m.apply({ ...m.song, bpm: Math.round(clamp(60000 / ((now - a[0]) / (a.length - 1)), BPM_MIN, BPM_MAX)) }, `tap${gesture.current}`);
  };

  return (
    <>
      <header className="pxhead">
        <button className="round flat" name="synth-tapes" aria-label="Your tapes" title="Your tapes" onClick={onShelf}><Icon d={S.tapes} /></button>
        {name === null
          ? <button className="pxname" name="synth-name" title="Rename" onClick={() => setName(s.name)}><b>{s.name}</b></button>
          : <input className="pxname" name="synth-rename" aria-label="Name of the tape" autoFocus maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()}
            onBlur={() => { const n = name.trim(); if (n && n !== s.name) m.apply({ ...m.song, name: n }); setName(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(null); } }} />}
        <button className="round flat" name="synth-undo" aria-label="Undo" title="Undo" disabled={!m.canUndo} onClick={() => m.undo()}><Icon d={S.undo} /></button>
        <button className="round flat pxredo" name="synth-redo" aria-label="Redo" title="Redo" disabled={!m.canRedo} onClick={() => m.redo()}><Icon d={S.redo} /></button>
        <button className="round flat" name="synth-help" aria-label="How it works" title="How it works" onClick={() => setDialog('help')}><Icon d={I.info} /></button>
        <button className="pxsend" name="synth-send" aria-label="Send" onClick={() => (isEmpty(s) ? tell('There is nothing on the tape yet.', true) : setDialog('send'))}><Icon d={I.send} size={17} /> <span>Send</span></button>
        <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
      </header>
      <div className="pxstage">
        <div className="pxdev" ref={root} onClick={(e) => { /* a button pressed with the mouse lets go of the keyboard, or Space would press it again */ if (e.detail) (document.activeElement as HTMLElement | null)?.blur?.(); }} data-page={page} data-playing={m.playing || undefined} data-rec={m.recording || undefined}>
          <div className="pxtop">
            <div className="pxbrand" aria-hidden="true">FORM <span>01</span></div>
            <div className="pxmodes" role="group" aria-label="Pages">{PAGES.map((p) => <Btn key={p} on={page === p} name={`px-${p}`} onClick={() => { setPage(p); setShift(false); }}>{p.toUpperCase()}</Btn>)}</div>
            <div className="pxgo" role="group" aria-label="Tape">
              <Btn name="px-home" aria-label="To the beginning" onClick={() => m.seek(0)}><Icon d={S.home} /></Btn>
              <Btn name="px-stop" aria-label="Stop" onClick={() => { if (m.playing) m.stop(); else { m.setHold(false); m.seek(0); } }}><Icon d={S.stop} /></Btn>
              <Btn name="px-play" aria-label="Play" on={m.playing} onClick={() => m.play()}><Icon d={I.play} /></Btn>
              <Btn name="px-rec" aria-label="Record" className="rec" on={m.recording} onClick={() => m.record()}><Icon d={S.rec} /></Btn>
            </div>
            <div className="pxbpm" {...tempo} aria-label="Tempo" aria-valuetext={`${s.bpm}`} title="Pull up or down, or tap the beat" onClick={tap}><b>{s.bpm}</b> BPM</div>
            <div className="pxmeter" aria-hidden="true"><span>L</span><u><i /></u><span>R</span><u><i /></u></div>
          </div>
          <div className="pxscreen">
            <canvas ref={canvas} aria-label="Screen" role="img" />
            {page === 'synth' && !mic && <div className="pxtracks" role="group" aria-label="The keys play this track">{s.tracks.map((_, i) => <button key={i} type="button" name={`px-track-${i + 1}`} className={i === m.track ? 'on' : ''} style={{ '--c': `var(--k${i})` } as CSSProperties} aria-pressed={i === m.track} aria-label={`Track ${i + 1}`} title={`Track ${i + 1}`} onClick={() => { m.letAll(); m.track = i; redraw(); }}>{i + 1}</button>)}</div>}
            {page === 'synth' && t.slot === MIC && <button type="button" className={`pxmic ${mic ? 'on' : ''}`} name="px-mic" disabled={waiting} onClick={() => (mic ? void micStop() : void micStart())}><i />{mic ? 'Done' : s.mics[m.track] ? 'Record again' : 'Record'}</button>}
            {note && <div className={`pxnote ${note.bad ? 'bad' : ''}`} role={note.bad ? 'alert' : 'status'}>{note.text}</div>}
          </div>
          <div className="pxknobs">{knobs.map((k, i) => <Knob key={`${page}${shift}${k.label}${i}`} k={k} i={i} onSay={setSay} onDone={done} />)}</div>
          <div className="pxslots">
            <div className="pxeight" role="group" aria-label={{ synth: 'Sounds', drum: 'Patterns', tape: 'Bars', mix: 'Channels' }[page]}>{Array.from({ length: 8 }, (_, i) => <Btn key={i} name={`px-slot-${i + 1}`} on={slotOn(i)} disabled={page === 'mix' && i > TRACKS} title={slotName(i)} aria-label={slotName(i) || undefined} onClick={() => pickSlot(i)}>{page === 'mix' && i === TRACKS ? 'D' : i + 1}</Btn>)}</div>
            <div className="pxmore">
              <Btn name="px-minus" aria-label={stepName[0]} title={stepName[0]} disabled={page === 'tape' && s.bars === 1} onClick={() => step(-1)}><em>−</em></Btn><Btn name="px-plus" aria-label={stepName[1]} title={stepName[1]} disabled={page === 'tape' && s.bars * 2 > MAX_BARS} onClick={() => step(1)}><em>+</em></Btn>
              <Btn className="word" name="px-four" on={four.on} title={four.title} onClick={four.go}>{four.label}</Btn>
              {page === 'tape' ? <Btn className="word" name="px-clear" title="Empty the chosen track" disabled={!t.notes.length} onClick={clearTrack}>CLEAR</Btn> : <Btn className="word" name="px-shift" on={shift} title="The knobs do four more things" onClick={() => setShift(!shift)}>SHIFT</Btn>}
            </div>
          </div>
          <div className="pxlow">
            {page === 'synth' && <Keys m={m} base={base} whites={small ? 8 : 14} />}
            {page === 'drum' && <Drum m={m} pad={pad} roll={roll} onPad={setPad} onClear={clearPat} />}
            {page === 'tape' && <Lanes m={m} bar={bar} onBar={setBar} onTrack={(i) => { m.letAll(); m.track = i; redraw(); }} />}
            {page === 'mix' && <Mixer m={m} strip={strip} onStrip={setStrip} onMute={mute} onDone={done} gesture={gesture} />}
          </div>
        </div>
      </div>
      {dialog === 'send' && <SendTrack song={s} onClose={() => setDialog(null)} onSent={(to) => { setDialog(null); tell(`Sent to ${to}.`); }} />}
      {dialog === 'help' && <Help onClose={() => setDialog(null)} />}
    </>
  );
}

// ---------- the keys ----------
function Keys({ m, base, whites }: { m: Machine; base: number; whites: number }) {
  const at = useRef(new Map<number, number>());
  const all: number[] = []; for (let n = base, w = 0; w < whites; n++) { all.push(n); if (!isBlack(n)) w++; }
  const light = all.filter((n) => !isBlack(n));
  const find = (e: Ptr) => { const k = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-n]'); if (!k) return null; const r = k.getBoundingClientRect(); return { n: Number(k.dataset.n), v: 0.5 + 0.5 * clamp((e.clientY - r.top) / r.height / 0.8) }; };
  // One finger per key, and a finger that slides over the keys plays each of them.
  const press = (e: Ptr) => { if (e.button) return; e.preventDefault(); const k = find(e); if (k) { at.current.set(e.pointerId, k.n); m.down(k.n, k.v); } };
  const slide = (e: Ptr) => { const was = at.current.get(e.pointerId); if (was === undefined || m.hold) return; const k = find(e); if (k && k.n !== was) { m.up(was); at.current.set(e.pointerId, k.n); m.down(k.n, k.v); } };
  const lift = (e: Ptr) => { const n = at.current.get(e.pointerId); if (n === undefined) return; at.current.delete(e.pointerId); if (![...at.current.values()].includes(n)) m.up(n); };
  useEffect(() => { const c = (e: PointerEvent) => lift(e as unknown as Ptr); window.addEventListener('pointerup', c); window.addEventListener('pointercancel', c); return () => { window.removeEventListener('pointerup', c); window.removeEventListener('pointercancel', c); }; }, [m]);
  const key = (n: number, style?: CSSProperties) => <div key={n} role="button" aria-label={`${NOTES[n % 12]} ${Math.floor(n / 12) - 1}`} data-n={n} className={`${isBlack(n) ? 'black' : 'white'} ${m.held.has(n) ? 'down' : ''}`} style={style}>{n % 12 === 0 && <small>C{n / 12 - 1}</small>}</div>;
  return (
    <div className="pxkeys" onPointerDown={press} onPointerMove={slide} onContextMenu={(e) => e.preventDefault()}>
      {light.map((n) => key(n))}
      {all.filter(isBlack).map((n) => key(n, { left: `${((light.indexOf(n - 1) + 1) / whites) * 100}%`, width: `${58 / whites}%` }))}
    </div>
  );
}

// ---------- the drums ----------
function Drum({ m, pad, roll, onPad, onClear }: { m: Machine; pad: number; roll: boolean; onPad: (i: number) => void; onClear: () => void }) {
  const s = m.song, pat = s.drums.pats[m.pat - 1], again = useRef<ReturnType<typeof setInterval> | null>(null), paint = useRef<boolean | null>(null);
  const end = () => { if (again.current) clearInterval(again.current); again.current = null; paint.current = null; };
  useEffect(() => { window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); return () => { end(); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); }; }, []);
  const strike = (i: number) => { onPad(i); m.pad(i); if (roll) { if (again.current) clearInterval(again.current); again.current = setInterval(() => m.pad(i), stepTime(m.song) * 1000); } };
  const put = (i: number, on: boolean) => m.apply(setStep(m.song, m.pat, pad, i, on), 'steps');
  // A finger drawn over the steps sets, or clears, all of them.
  const over = (e: Ptr) => { if (paint.current === null) return; const k = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-step]'); if (k) put(Number(k.dataset.step), paint.current); };
  return (
    <div className="pxdrum">
      <div className="pxpads">{PAD_NAMES.map((n, i) => (
        <button key={n} type="button" className={`pxpad ${i === pad ? 'on' : ''}`} name={`px-pad-${i + 1}`} aria-pressed={i === pad} onPointerDown={(e) => { if (!e.button) strike(i); }} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); strike(i); } }}>
          <span>{n}</span><i aria-hidden="true">{Array.from({ length: STEPS }, (_, k) => <u key={k} className={pat[i] & (1 << k) ? 'on' : ''} />)}</i>
        </button>
      ))}</div>
      <div className="pxrow"><span><b>{PAD_NAMES[pad]}</b> in pattern {m.pat}</span><button type="button" className="pxtext" name="px-clear-pattern" disabled={!pat.some(Boolean)} onClick={onClear}>Clear pattern</button></div>
      <div className="pxsteps" onPointerMove={over}>{Array.from({ length: STEPS }, (_, i) => (
        <button key={i} type="button" data-step={i} className={`pxstep ${pat[pad] & (1 << i) ? 'on' : ''} ${i % 4 === 0 ? 'beat' : ''}`} aria-pressed={!!(pat[pad] & (1 << i))} aria-label={`Step ${i + 1}`}
          onPointerDown={(e) => { if (e.button) return; m.seal(); paint.current = !(pat[pad] & (1 << i)); put(i, paint.current); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); m.seal(); put(i, !(pat[pad] & (1 << i))); } }}>{i + 1}</button>
      ))}</div>
    </div>
  );
}

// ---------- the tape ----------
function Lanes({ m, bar, onBar, onTrack }: { m: Machine; bar: number | null; onBar: (b: number | null) => void; onTrack: (i: number) => void }) {
  const s = m.song, L = lengthOf(s);
  const rows = useMemo(() => s.tracks.map((t) => {
    const ns = t.notes.filter((n) => n.at < L), lo = Math.min(...ns.map((n) => n.n)), span = Math.max(12, Math.max(...ns.map((n) => n.n)) - lo);
    return ns.map((n, i) => <i key={i} style={{ left: `${(n.at / L) * 100}%`, width: `${(Math.min(n.len, L - n.at) / L) * 100}%`, bottom: `${8 + ((n.n - lo) / span) * 74}%`, opacity: 0.45 + n.v * 0.55 }} />);
  }), [s.tracks, L]);
  const go = (e: Ptr, i: number) => { const r = e.currentTarget.getBoundingClientRect(); onTrack(i); m.seek(Math.floor((clamp((e.clientX - r.left) / r.width) * L) / 4) * 4); };
  return (
    <div className="pxtape">
      {s.tracks.map((t, i) => (
        <div key={i} className={`pxlane ${i === m.track ? 'on' : ''} ${t.mute ? 'mute' : ''}`} style={{ '--c': `var(--k${i})` } as CSSProperties} data-lane={i + 1}>
          <button type="button" className="pxwho" name={`px-lane-${i + 1}`} aria-pressed={i === m.track} onClick={() => onTrack(i)}><b>{i + 1}</b><span>{ENGINES[t.slot].name}</span></button>
          <div className="pxfield" onPointerDown={(e) => { if (!e.button) go(e, i); }} style={{ '--bars': s.bars } as CSSProperties}>{rows[i]}</div>
        </div>
      ))}
      <div className={`pxlane ${s.drums.mute ? 'mute' : ''}`} style={{ '--c': 'var(--k4)' } as CSSProperties}>
        <span className="pxwho"><b>D</b><span>Drums</span></span>
        <div className="pxcells">{s.lane.map((p, i) => <button key={i} type="button" name={`px-bar-${i + 1}`} className={`${p ? 'full' : ''} ${bar === i ? 'on' : ''}`} aria-label={`Bar ${i + 1}: ${p ? `pattern ${p}` : 'no drums'}`} onClick={() => onBar(bar === i ? null : i)}>{p || '·'}</button>)}</div>
      </div>
      <div className="pxrow">
        {bar === null || bar >= s.bars ? <span>Press a bar of the drums to choose its pattern.</span>
          : <><span>Bar {bar + 1}</span><span className="pxpick">{Array.from({ length: 9 }, (_, p) => <button key={p} type="button" name={`px-pick-${p}`} className={s.lane[bar] === p ? 'on' : ''} aria-label={p ? `Pattern ${p}` : 'No drums'} onClick={() => m.apply({ ...s, lane: s.lane.map((x, i) => (i === bar ? p : x)) })}>{p || 'none'}</button>)}</span></>}
      </div>
      <div className="pxover" aria-hidden="true"><div className="pxline" /></div>
    </div>
  );
}

// ---------- the mixer ----------
function Mixer({ m, strip, onStrip, onMute, onDone, gesture }: { m: Machine; strip: number; onStrip: (i: number) => void; onMute: (i: number) => void; onDone: () => void; gesture: { current: number } }) {
  return <div className="pxmix">{[0, 1, 2, 3, 4].map((i) => <Strip key={i} m={m} i={i} on={strip === i} onPick={() => onStrip(i)} onMute={() => onMute(i)} onDone={onDone} gesture={gesture} />)}</div>;
}
function Strip({ m, i, on, onPick, onMute, onDone, gesture }: { m: Machine; i: number; on: boolean; onPick: () => void; onMute: () => void; onDone: () => void; gesture: { current: number } }) {
  const c: Channel = i < TRACKS ? m.song.tracks[i] : m.song.drums, name = i < TRACKS ? ENGINES[m.song.tracks[i].slot].name : 'Drums';
  const turn = useTurn(c.level, (v) => { onPick(); m.apply(i < TRACKS ? withTrack(m.song, i, { level: v }) : withDrums(m.song, { level: v }), `f${i}/${gesture.current}`); }, 0.7, onDone, 190);
  return (
    <div className={`pxstrip ${on ? 'on' : ''} ${c.mute ? 'mute' : ''}`} style={{ '--c': `var(--k${i})` } as CSSProperties} data-strip={i + 1}>
      <button type="button" className="pxwho" onClick={onPick} aria-pressed={on}><b>{i < TRACKS ? i + 1 : 'D'}</b><span>{name}</span></button>
      <div className="pxfader" {...turn} aria-label={`Level of ${i < TRACKS ? `track ${i + 1}` : 'the drums'}`}><i className="pxslit"><i className="pxlevel" /></i><i className="pxthumb" style={{ bottom: `${c.level * 100}%` }} /></div>
      <button type="button" className={`pxmute ${c.mute ? 'on' : ''}`} name={`px-mute-${i + 1}`} aria-pressed={c.mute} onClick={onMute}>Mute</button>
    </div>
  );
}

// ---------- the tapes ----------
function Shelf({ now, onOpen, onClose }: { now: string; onOpen: (s: Song) => void; onClose: () => void }) {
  const [list, setList] = useState<TapeInfo[] | null>(null), [err, setErr] = useState<string | null>(null), [gone, setGone] = useState<TapeInfo | null>(null);
  const load = () => listTapes().then(setList).catch((e) => { setList([]); setErr(e.message); });
  useEffect(() => { void load(); }, []);
  const free = () => { const names = new Set(list?.map((x) => x.name)); let n = 1; while (names.has(`Tape ${n}`)) n++; return `Tape ${n}`; };
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal shshelf" onClick={(e) => e.stopPropagation()}>
        <header><b>Your tapes</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="shnew"><button name="tape-new" disabled={!list} onClick={() => { const s = blank(free()); saveTape(s).then(() => onOpen(s)).catch((e) => setErr(e.message)); }}><Icon d={<path d="M12 5v14M5 12h14" />} size={18} /> New tape</button><button className="secondary" name="tape-demo" onClick={() => onOpen(demo())}>Demo</button></div>
          {err && <p className="error small" role="alert">{err}</p>}
          {list?.map((x) => (
            <div key={x.id} className="shrow" data-tape={x.name}>
              <button className="rowbtn" name="tape-item" onClick={() => (x.id === now ? onClose() : loadTape(x.id).then((s) => (s ? onOpen(s) : setErr('This tape could not be opened.'))).catch((e) => setErr(e.message)))}>
                <span className="shmark pxmark" aria-hidden="true"><Icon d={S.tapes} size={22} /></span><span className="grow"><span className="rowtitle">{x.name}</span><span className="small muted">{x.id === now ? 'In the synthesizer now' : `Changed ${dateTime(x.at)}`}</span></span>
              </button>
              {x.id !== now && <button className="round flat" aria-label={`Delete ${x.name}`} title="Delete" onClick={() => setGone(x)}><Icon d={I.trash} size={20} /></button>}
            </div>
          ))}
          <p className="small muted">Tapes are kept encrypted on this device only: they do not go to the server, and not to your other devices. Send one to a chat to share it.</p>
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Delete "{gone.name}"?</b><p className="small muted">It is only on this device and cannot be brought back.</p>
            <button className="danger" name="tape-delete" onClick={() => { deleteTape(gone.id).then(load).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button><button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- sending ----------
/** A track is sent as sound that everybody can play, never as the tape itself. Longer than this it gets too large. */
const LONGEST = 150;
function SendTrack({ song, onClose, onSent }: { song: Song; onClose: () => void; onSent: (to: string) => void }) {
  const once = lengthOf(song) * stepTime(song), [times, setTimes] = useState(once < 12 ? 2 : 1), [to, setTo] = useState<string | null>(null), [q, setQ] = useState(''), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const chats = [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !engine.isSpareSaved(c) && convTitle(c).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.lastAt - a.lastAt), saved = [...engine.conversations.values()].some((c) => c.saved);
  const chosen = to ? engine.conversations.get(to) : undefined, fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
  const make = async () => { setErr(null); setBusy('Making the track…'); await new Promise((r) => setTimeout(r, 30)); const b = await render(song, times); return { b, file: new File([wav(b)], `${song.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Track'}.wav`, { type: 'audio/wav' }) }; };
  const fail = (e: any) => { if (alive.current) { setErr(e?.message ?? 'That did not work.'); setBusy(null); } };
  const send = async () => {
    if (!chosen) return;
    try {
      const { b, file } = await make();
      const ref = await encryptAndUpload(file, (p) => alive.current && setBusy(`Sending ${Math.round(p * 100)}%`), engine.uploadTtl(chosen.id), !!chosen.saved);
      await engine.sendFile(chosen.id, ref, `🎹 ${song.name}`, false, { voice: { dur: b.duration, wave: bars(loudness(b), 48) } });
      if (alive.current) onSent(convTitle(chosen));
    } catch (e) { fail(e); }
  };
  const save = async () => {
    try {
      const { file } = await make(), url = URL.createObjectURL(file), a = document.createElement('a');
      a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000); if (alive.current) setBusy(null);
    } catch (e) { fail(e); }
  };
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal sharepick forwardpick pxsendto" onClick={(e) => e.stopPropagation()}>
        <header><b>Send "{song.name}"</b><button className="round flat" aria-label="Close" disabled={!!busy} onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="pxtimes"><span>Play it</span><div className="seg">{[1, 2, 4].map((n) => <button key={n} type="button" name={`times-${n}`} className={times === n ? 'on' : ''} disabled={!!busy || (n > 1 && once * n > LONGEST)} onClick={() => setTimes(n)}>{n === 1 ? 'once' : `${n} times`}</button>)}</div><span className="muted">{fmt(once * times)}</span></div>
        <label className="search"><Icon d={I.search} size={18} /><input name="sendsearch" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="convlist body">{chats.map((c) => (
          <li key={c.id} className={c.id === to ? 'active' : ''} data-chat={convTitle(c)} onClick={() => !busy && setTo(c.id)}>
            {c.saved ? <span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span> : <Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} />}
            <div className="meta"><span className="title">{convTitle(c)}</span></div>{c.id === to && <Icon d={I.tick} size={22} />}
          </li>
        ))}
          {/* Saved Messages has no chat yet before its first use: this row makes it. */}
          {!saved && 'saved messages'.includes(q.trim().toLowerCase()) && <li data-chat="Saved Messages" onClick={() => { if (!busy) engine.openSaved().then(setTo).catch(fail); }}><span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span><div className="meta"><span className="title">Saved Messages</span></div></li>}
          {!chats.length && saved && <li className="muted small">No chats found.</li>}</ul>
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="pxsendacts"><button name="track-send" disabled={!chosen || !!busy} onClick={send}>{busy ?? (chosen ? `Send to ${convTitle(chosen)}` : 'Choose a chat')}</button><button className="secondary" name="track-save" disabled={!!busy} onClick={save}>Save as a file</button></div>
      </div>
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal shshelf pxhelp" onClick={(e) => e.stopPropagation()}>
        <header><b>How it works</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <p><b>SYNTH.</b> 1 to 8 choose a sound, the knobs change it, SHIFT gives four more knobs, − and + move the keys by an octave, HOLD lets keys go on sounding. The four small numbers on the screen choose the track you play. Sound 8 is your microphone: record a word or a clap and play it on the keys.</p>
          <p><b>DRUM.</b> Hit the pads, or choose one and set its 16 steps. 1 to 8 are patterns, − and + change the kit, ROLL repeats a pad you keep down.</p>
          <p><b>TAPE.</b> Four tracks and the drums, running round and round. 1 to 8 set how many bars; + doubles the tape with a copy of what is on it.</p>
          <p><b>MIX.</b> How loud each track is, left or right, echo and room.</p>
          <p><b>Record</b> counts one bar in and then adds what you play to the chosen track, round after round. Undo takes back the last recording.</p>
          <p className="muted small">On a computer: A to ' are the keys, Z and X change the octave, Space starts and stops, 1 to 8 are the pads on the DRUM page.</p>
        </div>
      </div>
    </div>
  );
}
