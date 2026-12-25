// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { LEVELS, LEVEL_NAMES, conflicts, digitCounts, gameTime, hint, loadSudoku, newPuzzle, puzzleFrom, saveSudoku, setCell, solved, started, toggleNote, withWin, type Level, type Puzzle, type SudokuState } from '../lib/games/sudoku';
import { seeded, type DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
/** How many moves Undo can take back (kept in memory only). */
const UNDO = 300;
/** The cells in the order they are drawn: box after box, so that each 3×3 box is one block of the page. */
const BOXES = Array.from({ length: 9 }, (_, b) => Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)));

/**
 * Sudoku, the number puzzle for one player (rules, puzzle maker and storage in lib/games/sudoku.ts). Tap a cell,
 * then a digit; on a computer the digit keys and the arrow keys work too. Nothing leaves the device.
 *
 * As a challenge (`duel`): the puzzle is made from the challenge's seed, so everyone gets the same one. There are
 * no hints. The result is the time when it is solved, else the number of cells filled in rightly.
 */
function SudokuGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const [st, setSt] = useState<SudokuState | null>(null);
  // The bests go to the hall of fame, if the player is in it (lib/fame.ts); never from a challenge.
  useEffect(() => { if (st && !duel) { for (const l of ['easy', 'medium', 'hard'] as const) fameBest('sudoku', l, st.best[l]); } }, [st, duel]);
  const [sel, setSel] = useState<number | null>(null);
  const [noting, setNoting] = useState(false);
  const [ask, setAsk] = useState(false);
  const [undoN, setUndoN] = useState(0);
  const ref = useRef<SudokuState | null>(null);
  const selRef = useRef<number | null>(null);
  const notingRef = useRef(false);
  const undo = useRef<Puzzle[]>([]);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const sent = useRef(false);
  const [gone, setGone] = useState(false);
  /** Cells the player filled in rightly: how far a puzzle that was not solved got. */
  const right = (p: Puzzle) => p.cells.reduce((n, v, i) => n + (v && !p.given[i] && v === p.solution[i] ? 1 : 0), 0);
  const end = (p: Puzzle) => { if (!duel || sent.current) return; sent.current = true; setGone(true); setAsk(false); duel.finish(solved(p) ? { v: Math.max(1, p.seconds), done: true } : { v: right(p) }); };
  const save = () => {
    const s = ref.current; if (!s) return;
    if (duel) { const p = s.puzzles[s.level]; if (p && !sent.current) { duel.save({ g: p.given, c: p.cells, n: p.notes, t: p.seconds, h: 0 }); duel.live?.(p.cells.reduce((n, v, i) => n + (v && !p.given[i] ? 1 : 0), 0)); } return; }
    saving.current = saving.current.then(() => saveSudoku(s)).catch(() => {});
  };
  /** A new state. `keep` is the puzzle before the move (for Undo); null empties Undo; undefined leaves it. */
  const put = (next: SudokuState, keep?: Puzzle | null) => {
    if (keep === null) undo.current = [];
    else if (keep) undo.current = [...undo.current.slice(-(UNDO - 1)), keep];
    ref.current = next;
    setSt(next); setUndoN(undo.current.length); setAsk(false);
    // One write after the other, so that an older state can never land on top of a newer one.
    save();
  };
  const pick = (i: number | null) => { selRef.current = i; setSel(i); };
  const setNotes = (on: boolean) => { notingRef.current = on; setNoting(on); };

  useEffect(() => {
    let live = true;
    if (duel) {
      const lv = (LEVELS.find((l) => l === duel.opt) ?? LEVELS[0]) as Level;
      const p = puzzleFrom(lv, duel.saved as { g?: unknown; c?: unknown; n?: unknown; t?: unknown } | undefined) ?? newPuzzle(lv, seeded(duel.seed).rnd);
      const s: SudokuState = { level: lv, puzzles: { [lv]: { ...p, hints: 0 } }, best: { easy: 0, medium: 0, hard: 0 }, won: { easy: 0, medium: 0, hard: 0 } };
      ref.current = s; setSt(s);
      if (solved(p)) end(p); else save();
      return () => { save(); };
    }
    loadSudoku().then((s) => {
      if (!live) return;
      if (!s.puzzles[s.level]) { s.puzzles[s.level] = newPuzzle(s.level); ref.current = s; save(); }
      ref.current = s; setSt(s);
    });
    return () => { live = false; save(); };
  }, []);

  /** Apply a change to the running puzzle; the move that solves it is counted. */
  const change = (f: (p: Puzzle) => Puzzle) => {
    const s = ref.current; if (!s || sent.current) return;
    const p = s.puzzles[s.level]!, np = f(p);
    if (np === p) return;
    if (solved(np) && !duel && np.hints === 0) fameDone('sudoku', s.level, Math.max(1, np.seconds));
    sfx(solved(np) ? 'win' : np.cells.some((v, i) => v && v !== p.cells[i]) ? 'place' : 'tap');
    let next: SudokuState = { ...s, puzzles: { ...s.puzzles, [s.level]: np } };
    if (solved(np)) { if (!duel) next = withWin(next, np); put(next, null); end(np); } else put(next, p);
  };
  const enter = (v: number) => {
    const i = selRef.current; if (i === null) return;
    change((p) => (notingRef.current && v ? toggleNote(p, i, v) : setCell(p, i, p.cells[i] === v ? 0 : v)));
  };
  const erase = () => {
    const i = selRef.current; if (i === null) return;
    change((p) => (p.cells[i] ? setCell(p, i, 0) : p.notes[i] && !p.given[i] ? { ...p, notes: p.notes.map((n, k) => (k === i ? 0 : n)) } : p));
  };
  const back = () => {
    const s = ref.current, u = undo.current[undo.current.length - 1];
    if (!s || !u || u.level !== s.level) return;
    undo.current = undo.current.slice(0, -1);
    sfx('undo');
    const now = s.puzzles[s.level]!;
    // Undo gives back the digits and notes; the clock and the count of hints do not run backwards.
    put({ ...s, puzzles: { ...s.puzzles, [s.level]: { ...u, seconds: now.seconds, hints: now.hints } } });
  };
  const help = () => change((p) => { const h = hint(p, selRef.current ?? undefined); if (!h) return p; pick(h.at); return h.puzzle; });
  const fresh = () => { const s = ref.current; if (!s) return; sfx('start'); pick(null); put({ ...s, puzzles: { ...s.puzzles, [s.level]: newPuzzle(s.level) } }, null); };
  const level = (l: Level) => { const s = ref.current; if (!s || s.level === l) return; pick(null); put({ ...s, level: l, puzzles: { ...s.puzzles, [l]: s.puzzles[l] ?? newPuzzle(l) } }, null); };

  // The clock runs while the puzzle is on screen and not solved. It is written down every ten seconds and on leaving.
  useEffect(() => {
    const t = setInterval(() => {
      const s = ref.current; if (!s || document.hidden || sent.current) return;
      const p = s.puzzles[s.level]!;
      if (solved(p)) return;
      const np = { ...p, seconds: p.seconds + 1 };
      const next = { ...s, puzzles: { ...s.puzzles, [s.level]: np } };
      ref.current = next; setSt(next);
      if (np.seconds % 10 === 0) save();
    }, 1000);
    const hide = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', hide); };
  }, []);

  // On a computer: digits, arrows, Backspace, N for notes, Ctrl+Z for Undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.ctrlKey || e.metaKey) { if (keyOf(e) === 'z') { e.preventDefault(); back(); } return; }
      if (e.key in STEP) {
        const i = selRef.current, d = STEP[e.key];
        // The arrows stop at the edge of the board.
        const to = i === null ? 40 : (d === -1 && i % 9 === 0) || (d === 1 && i % 9 === 8) || i + d < 0 || i + d > 80 ? i : i + d;
        e.preventDefault(); pick(to);
        document.querySelector<HTMLElement>(`.sdkcell[data-i="${to}"]`)?.focus();
      } else if (/^[1-9]$/.test(e.key)) { e.preventDefault(); enter(Number(e.key)); }
      else if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); erase(); }
      else if (keyOf(e) === 'n') { e.preventDefault(); setNotes(!notingRef.current); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const p = st?.puzzles[st.level];
  const done = !!p && solved(p);
  const bad = p ? conflicts(p.cells) : [];
  const counts = p ? digitCounts(p.cells) : [];
  const selV = p && sel !== null ? p.cells[sel] : 0;
  const near = (i: number) => sel !== null && (i % 9 === sel % 9 || Math.floor(i / 9) === Math.floor(sel / 9) || (Math.floor(i / 27) === Math.floor(sel / 27) && Math.floor((i % 9) / 3) === Math.floor((sel % 9) / 3)));
  const left = p ? p.cells.filter((v) => !v).length : 0;
  const status = !p ? ''
    : gone && !done ? 'You stopped here. Your result is in the chat.'
    : done ? (p.hints ? `Solved in ${gameTime(p.seconds)}, with ${p.hints} ${p.hints === 1 ? 'hint' : 'hints'}.` : `Solved in ${gameTime(p.seconds)}. ${duel ? 'Your time is in the chat.' : 'Well done!'}`)
    : bad.some(Boolean) ? 'A digit stands twice in a row, column or box.'
    : 'Fill every row, column and box with 1 to 9.';
  const cell = (i: number) => {
    const v = p!.cells[i], given = !!p!.given[i], n = p!.notes[i];
    const cls = `sdkcell${given ? ' given' : ''}${sel === i ? ' sel' : near(i) ? ' near' : ''}${v && selV === v && sel !== i ? ' same' : ''}${bad[i] ? ' bad' : ''}`;
    return (
      <button key={i} type="button" role="gridcell" className={cls} data-i={i} data-v={v} data-notes={n || undefined} tabIndex={sel === i || (sel === null && i === 40) ? 0 : -1}
        aria-selected={sel === i} aria-label={`Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}: ${v ? `${v}${given ? ', given' : ''}${bad[i] ? ', stands twice' : ''}` : n ? `empty, notes ${DIGITS.filter((d) => n & (1 << (d - 1))).join(' ')}` : 'empty'}`}
        onClick={() => pick(i)}>
        {v ? v : n ? <span className="sdknotes" aria-hidden="true">{DIGITS.map((d) => <i key={d}>{n & (1 << (d - 1)) ? d : ''}</i>)}</span> : null}
      </button>
    );
  };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal sudoku" onClick={(e) => e.stopPropagation()} data-sudoku={st?.level ?? ''} data-done={done ? '1' : '0'} data-left={p ? left : ''} data-duel={duel ? (gone ? 'done' : 'play') : undefined}>
        <GameHead game="sudoku" duel={!!duel} fameOpt={duel ? duel.opt : st?.level} title={duel ? 'Sudoku challenge' : 'Sudoku'} about={<>{duel ? 'A challenge: everyone in the chat gets this same puzzle, without hints, and the clock runs from the moment you open it. You have one try; your time goes into the chat, end-to-end encrypted.' : 'Every puzzle is made on this device and has exactly one solution. Puzzles and best times stay on this device; nothing is sent, so it works with no connection too. A time with hints is not kept as a best time. With "Challenge" your friends solve the same puzzle and the chat ranks the times.'}</>} onClose={onClose} />
        <div className="body">
          {st && p && <>
            <div className="sdktop gstats">
              {duel ? <b>{LEVEL_NAMES[st.level]}</b> : <div className="seg" role="radiogroup" aria-label="Level">
                {LEVELS.map((l) => <button key={l} type="button" role="radio" aria-checked={st.level === l} name={`level-${l}`} className={st.level === l ? 'on' : ''} onClick={() => level(l)}>{LEVEL_NAMES[l]}</button>)}
              </div>}
              <span className="grow" />
              <div className="sdknum gstat" aria-label={`Time ${gameTime(p.seconds)}`}><b data-time>{gameTime(p.seconds)}</b>{!duel && <span className="small muted">Best <span data-best>{st.best[st.level] ? gameTime(st.best[st.level]) : '–'}</span></span>}</div>
            </div>
            <div className="sdkarea garea">
              <div className="sdkboard" role="grid" aria-label={`Sudoku, ${LEVEL_NAMES[st.level]}. ${left} cells empty.`}>
                {BOXES.map((cells, b) => <div key={b} className="sdkbox" role="presentation">{cells.map(cell)}</div>)}
              </div>
            </div>
            <div className="gstatus" data-sdkstatus aria-live="polite">{status}</div>
            {!done && !gone && <>
              <div className="sdkpad" role="group" aria-label="Digits">
                {DIGITS.map((d) => <button key={d} type="button" name={`sdk-${d}`} className={selV === d ? 'on' : ''} disabled={!noting && counts[d] >= 9} aria-label={`${d}, ${Math.max(0, 9 - counts[d])} left`} onClick={() => enter(d)}><b>{d}</b><span>{Math.max(0, 9 - counts[d])}</span></button>)}
              </div>
              <div className="gameacts sdkacts">
                <button name="sdk-notes" className={noting ? 'on' : 'secondary'} aria-pressed={noting} onClick={() => setNotes(!noting)}>Notes{noting ? ' ✓' : ''}</button>
                <button name="sdk-erase" className="secondary" onClick={erase}>Erase</button>
                <button name="sdk-undo" className="secondary" disabled={!undoN} onClick={back}><Lbl d={G.undo}>Undo</Lbl></button>
                {!duel && <button name="sdk-hint" className="secondary" onClick={help}>Hint</button>}
              </div>
            </>}
            {duel ? (
              <div className="gameacts">
                {gone ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : ask
                  ? <><span className="small">Stop here? You have one try.</span><button name="duel-finish-yes" onClick={() => end(p)}>Stop</button><button name="duel-finish-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                  : <button name="duel-finish" className="secondary" onClick={() => setAsk(true)}><Lbl d={G.flag}>Give up</Lbl></button>}
              </div>
            ) : <div className="gameacts">
              {ask
                ? <><span className="small">Start over? This puzzle is lost.</span><button name="sdk-new-yes" className="danger" onClick={fresh}>Start over</button><button name="sdk-new-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                : <button name="sdk-new" className={done ? '' : 'secondary'} onClick={() => (started(p) && !done ? setAsk(true) : fresh())}><Lbl d={G.again}>New puzzle</Lbl></button>}
              {!ask && onChallenge && <button name="sdk-duel" className="secondary" onClick={() => onChallenge(st.level)}><Lbl d={G.duel}>Challenge</Lbl></button>}
              {!ask && st.won[st.level] > 0 && <span className="small muted" data-won>Solved on {LEVEL_NAMES[st.level]}: {st.won[st.level]}</span>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Sudoku = withRules('sudoku', SudokuGame);
