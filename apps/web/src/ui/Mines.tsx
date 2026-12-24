// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { CLOSED, FLAG, LEVELS, MAX_SECS, OPEN, around, fieldFrom, loadMines, minesLeft, newField, open, openAround, saveMines, toggleFlag, type Field, type LevelId, type MinesState } from '../lib/games/mines';
import { seeded, type DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';

/** A finger must rest this long (ms) on a cell to put a flag on it, and may not travel further than this (px). */
const HOLD = 380, SLACK = 10;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const Flag = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21V3.500" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><path d="M8 4.500h10.500l-2.800 4 2.800 4H8z" fill="currentColor" /></svg>;
// A mine is a spiky grump with a burning fuse; our own drawing, like every figure in the games.
const Mine = () => <svg viewBox="0 0 24 24" aria-hidden="true" className="toonmine"><path d="M12 3.500v17M3.500 12.500h17M6 6.500l12 12M18 6.500l-12 12" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" /><circle cx="12" cy="12.500" r="6.600" fill="currentColor" /><path d="M14.500 6.500c.6-2 2-2.800 3.600-2.600" fill="none" stroke="#c98a2b" strokeWidth="1.300" strokeLinecap="round" /><circle cx="18.600" cy="3.800" r="1.500" fill="#ffb02e" /><circle cx="9.500" cy="12" r="2.300" fill="#fff" /><circle cx="14.500" cy="12" r="2.300" fill="#fff" /><circle cx="10" cy="12.300" r="1.100" fill="#1b1410" /><circle cx="14" cy="12.300" r="1.100" fill="#1b1410" /><path d="M7 9l3.600 1.300M17 9l-3.600 1.300" fill="none" stroke="#fff" strokeWidth="1.100" strokeLinecap="round" /><path d="M10 16.300q2-1.400 4 0" fill="none" stroke="#fff" strokeWidth="1.100" strokeLinecap="round" /></svg>;

/**
 * Mines, the mine-clearing game for one player (rules and storage in lib/games/mines.ts). A tap or click opens a
 * cell; holding a finger on it, a right-click, or the "Flag" switch puts a flag. Nothing leaves the device.
 *
 * As a challenge (`duel`): the mines and the first opened cell come from the challenge's seed, so everyone starts
 * from the same field with the same area open. The result is the time when the field is cleared, else the number
 * of cells opened.
 */
export function Mines({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const [st, setSt] = useState<MinesState | null>(null);
  // The bests go to the hall of fame, if the player is in it (lib/fame.ts); never from a challenge.
  useEffect(() => { if (st && !duel) { for (const l of ['small', 'medium', 'large'] as const) fameBest('mines', l, st.best[l]); } }, [st, duel]);
  const [mode, setMode] = useState<'open' | 'flag'>('open');
  const [ask, setAsk] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [cur, setCur] = useState(0);
  const ref = useRef<MinesState | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const skipClick = useRef(false);
  const lastPointer = useRef('mouse');
  const boardEl = useRef<HTMLDivElement>(null);

  // One write after the other, so that an older state can never land on top of a newer one.
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  /** Cells opened without a mine: how far a game that was not won got. */
  const opened = (f: Field) => f.st.reduce((n, x, i) => n + (x === OPEN && !f.mines?.[i] ? 1 : 0), 0);
  const end = (f: Field) => { if (!duel || sent.current) return; sent.current = true; setDone(true); setAsk(false); duel.finish(f.over === 'won' ? { v: Math.max(1, f.secs), done: true } : { v: opened(f) }); };
  const save = () => {
    const s = ref.current; if (!s) return;
    if (duel) { const f = s.fields[s.level]; if (f && !sent.current) { duel.save({ m: f.mines ? f.mines.flatMap((x, i) => (x ? [i] : [])) : undefined, s: f.st.join(''), secs: f.secs }); duel.live?.(opened(f)); } return; }
    saving.current = saving.current.then(() => saveMines(s)).catch(() => {});
  };
  const put = (next: MinesState) => { ref.current = next; setSt(next); setAsk(false); save(); };
  useEffect(() => {
    let live = true;
    if (duel) {
      const lv = (LEVELS.find((l) => l.id === duel.opt) ?? LEVELS[0]).id;
      let f = fieldFrom(lv, duel.saved as { m?: unknown; s?: unknown; secs?: unknown } | undefined);
      if (!f?.mines) {
        // The same start for everyone: the seed picks the first cell and lays the mines around it.
        const r = seeded(duel.seed), blank = newField(lv);
        f = open(blank, Math.min(blank.st.length - 1, Math.floor(r.rnd() * blank.st.length)), r.rnd);
      }
      const s: MinesState = { level: lv, fields: { [lv]: f }, best: { small: 0, medium: 0, large: 0 } };
      ref.current = s; setSt(s);
      if (f.over) end(f); else save();
      return () => { save(); };
    }
    loadMines().then((s) => {
      if (!live) return;
      if (!s.fields[s.level]) s.fields[s.level] = newField(s.level);
      ref.current = s; setSt(s);
    });
    return () => { live = false; save(); };
  }, []);

  // The clock: runs from the first opened cell to the end of the game, only while the app is on screen.
  useEffect(() => {
    const t = window.setInterval(() => {
      const s = ref.current, f = s?.fields[s.level];
      if (!s || !f || !f.mines || f.over || sent.current || f.secs >= MAX_SECS || document.visibilityState !== 'visible') return;
      const secs = f.secs + 1;
      const next = { ...s, fields: { ...s.fields, [s.level]: { ...f, secs } } };
      ref.current = next; setSt(next);
      if (secs % 10 === 0) save();
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const act = (i: number, what: 'open' | 'flag') => {
    const s = ref.current, f = s?.fields[s.level];
    if (!s || !f || f.over || sent.current) return;
    const nf = f.st[i] === OPEN ? openAround(f, i) : what === 'flag' ? toggleFlag(f, i) : open(f, i);
    if (nf === f) return;
    if (nf.over === 'won' && !duel) fameDone('mines', s.level, Math.max(1, nf.secs));
    sfx(nf.over === 'won' ? 'win' : nf.over === 'lost' ? 'boom' : what === 'flag' && f.st[i] !== OPEN ? 'flag' : 'tap');
    const best = { ...s.best };
    let record = false;
    if (nf.over === 'won' && (!best[s.level] || nf.secs < best[s.level])) { best[s.level] = Math.max(1, nf.secs); record = true; }
    setFresh(record && !duel);
    put({ ...s, fields: { ...s.fields, [s.level]: nf }, best });
    if (nf.over) end(nf);
  };
  const again = () => { const s = ref.current; if (s) { sfx('start'); setFresh(false); put({ ...s, fields: { ...s.fields, [s.level]: newField(s.level) } }); } };
  const pick = (lv: LevelId) => { const s = ref.current; if (s && s.level !== lv) { setFresh(false); setCur(0); put({ ...s, level: lv, fields: { ...s.fields, [lv]: s.fields[lv] ?? newField(lv) } }); } };

  const cellOf = (t: EventTarget | null) => { const el = (t as HTMLElement | null)?.closest?.('[data-i]') as HTMLElement | null; return el ? Number(el.dataset.i) : -1; };
  const drop = () => { if (hold.current) { window.clearTimeout(hold.current.timer); hold.current = null; } };
  const onDown = (e: React.PointerEvent) => {
    lastPointer.current = e.pointerType; skipClick.current = false; drop();
    const i = cellOf(e.target);
    if (i < 0 || e.pointerType === 'mouse') return;
    hold.current = {
      x: e.clientX, y: e.clientY,
      timer: window.setTimeout(() => {
        hold.current = null; skipClick.current = true;
        const f = ref.current?.fields[ref.current.level];
        if (f && !f.over && f.st[i] !== OPEN) { act(i, 'flag'); try { navigator.vibrate?.(15); } catch { /* not on this device */ } }
      }, HOLD),
    };
  };
  const onMove = (e: React.PointerEvent) => { const h = hold.current; if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > SLACK) drop(); };
  const onClick = (e: React.MouseEvent) => {
    if (skipClick.current) { skipClick.current = false; return; }
    const i = cellOf(e.target);
    if (i >= 0) act(i, mode);
  };
  // A right-click puts a flag. A phone sends this event for a held finger too; there the timer above has done it already.
  const onMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const i = cellOf(e.target);
    if (i >= 0 && lastPointer.current === 'mouse') act(i, 'flag');
  };
  useEffect(() => drop, []);

  const f = st?.fields[st.level];
  // Arrow keys walk over the field, Enter or Space opens (the cells are buttons), F puts a flag.
  const onKey = (e: React.KeyboardEvent) => {
    if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = cellOf(e.target); if (i < 0) return;
    const x = i % f.w, y = Math.floor(i / f.w);
    const to = e.key === 'ArrowLeft' ? (x > 0 ? i - 1 : i) : e.key === 'ArrowRight' ? (x < f.w - 1 ? i + 1 : i) : e.key === 'ArrowUp' ? (y > 0 ? i - f.w : i) : e.key === 'ArrowDown' ? (y < f.h - 1 ? i + f.w : i) : -1;
    if (to >= 0) { e.preventDefault(); setCur(to); (boardEl.current?.querySelector(`[data-i="${to}"]`) as HTMLElement | null)?.focus(); }
    else if (keyOf(e) === 'f') { e.preventDefault(); act(i, 'flag'); }
  };

  const running = !!f?.mines && !f.over;
  const status = !f ? '' : done && !f.over ? 'You stopped here. Your result is in the chat.' : f.over === 'won' ? `Field cleared in ${mmss(f.secs)}.${fresh ? ' Your best time!' : ''}` : f.over === 'lost' ? `That was a mine.${duel ? ' Your result is in the chat.' : ''}` : mode === 'flag' ? 'Tap a cell to put a flag on it or take it off.' : 'Tap a cell to open it. Hold it, or right-click, to put a flag.';
  const label = (i: number, s: number, n: number, mine: boolean) => {
    const at = `Row ${Math.floor(i / f!.w) + 1}, column ${(i % f!.w) + 1}: `;
    if (s === OPEN) return at + (mine ? 'mine' : n ? `${n}` : 'empty');
    if (f!.over === 'lost' && mine && s !== FLAG) return at + 'mine';
    return at + (s === FLAG ? (f!.over === 'lost' && !mine ? 'flag, no mine here' : 'flag') : 'closed');
  };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal mines" onClick={(e) => e.stopPropagation()} data-mines={st?.level ?? ''} data-over={f?.over ?? '0'} data-laid={f?.mines ? '1' : '0'} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="mines" duel={!!duel} fameOpt={duel ? duel.opt : st?.level} title={duel ? 'Mines challenge' : 'Mines'} about={<>{duel ? 'A challenge: everyone in the chat gets the same field with the same first area open, and the clock runs from the moment you open it. You have one try; your time goes into the chat, end-to-end encrypted.' : 'A number says how many mines touch that cell. Tap a number with all its flags set to open the cells around it. The game and your best times stay on this device. With "Challenge" your friends clear the same field and the chat ranks the times.'}</>} onClose={onClose} />
        <div className="body">
          {st && f && <>
            {!duel && <div className="seg" role="radiogroup" aria-label="Field size">
              {LEVELS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={st.level === l.id} name={`mf-${l.id}`} className={st.level === l.id ? 'on' : ''} onClick={() => pick(l.id)}>{l.name}<span className="small muted">{l.w}×{l.h}</span></button>)}
            </div>}
            <div className="mftop gstats">
              <div className="dblnum gstat"><span className="small muted">Mines</span><b data-left>{minesLeft(f)}</b></div>
              <div className="dblnum gstat"><span className="small muted">Time</span><b data-time>{mmss(f.secs)}</b></div>
              {!duel && <div className="dblnum gstat"><span className="small muted">Best</span><b data-best>{st.best[st.level] ? mmss(st.best[st.level]) : '–'}</b></div>}
              <div className="seg" role="radiogroup" aria-label="What a tap does">
                <button type="button" role="radio" aria-checked={mode === 'open'} name="mf-mode-open" className={mode === 'open' ? 'on' : ''} onClick={() => setMode('open')}>Open</button>
                <button type="button" role="radio" aria-checked={mode === 'flag'} name="mf-mode-flag" className={mode === 'flag' ? 'on' : ''} onClick={() => setMode('flag')}><span className="mfglyph"><Flag /></span>Flag</button>
              </div>
            </div>
            <div className="mfarea garea">
              <div className={`mfboard${f.over ? ` ${f.over}` : ''}`} ref={boardEl} style={{ '--w': f.w, '--h': f.h } as React.CSSProperties} role="group" aria-label={`Field ${f.w} by ${f.h} with ${f.count} mines`}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={drop} onPointerCancel={drop} onPointerLeave={drop} onClick={onClick} onContextMenu={onMenu} onKeyDown={onKey}>
                {f.st.map((s, i) => {
                  const mine = !!f.mines?.[i], n = s === OPEN && !mine ? around(f, i) : 0;
                  const shown = f.over === 'lost' && mine && s !== FLAG;
                  const wrong = f.over === 'lost' && s === FLAG && !mine;
                  return (
                    <button key={i} type="button" data-i={i} tabIndex={i === cur ? 0 : -1} onFocus={() => setCur(i)} aria-label={label(i, s, n, mine)}
                      className={`mfc ${s === OPEN || shown ? 'open' : 'shut'}${f.hit === i ? ' hit' : ''}${wrong ? ' wrong' : ''}`} data-s={s === OPEN ? 'open' : s === FLAG ? 'flag' : 'closed'} data-n={s === OPEN && !mine ? n : undefined} data-mine={s === OPEN && mine || shown ? '1' : undefined}>
                      {s === OPEN && mine || shown ? <Mine /> : s === FLAG ? <Flag /> : n ? n : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="gstatus" data-mfstatus aria-live="polite">{status}</div>
            {duel ? (
              <div className="gameacts">
                {done ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : ask
                  ? <><span className="small">Stop here? You have one try.</span><button name="duel-finish-yes" onClick={() => end(f)}>Stop</button><button name="duel-finish-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                  : <button name="duel-finish" className="secondary" onClick={() => setAsk(true)}><Lbl d={G.flag}>Give up</Lbl></button>}
              </div>
            ) : <div className="gameacts">
              {ask
                ? <><span className="small">Start over? This game will be dropped.</span><button name="mf-new-yes" className="danger" onClick={again}>Start over</button><button name="mf-new-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                : <button name="mf-new" className={f.over ? '' : 'secondary'} onClick={() => (running ? setAsk(true) : again())}><Lbl d={G.again}>New game</Lbl></button>}
              {!ask && onChallenge && <button name="mf-duel" className="secondary" onClick={() => onChallenge(st.level)}><Lbl d={G.duel}>Challenge</Lbl></button>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}
