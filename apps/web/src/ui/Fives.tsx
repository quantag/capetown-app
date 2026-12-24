// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { DROP, N, NEED, gameFrom, loadFives, move, newGame, saveFives, toKept, type Coming, type FivesState, type Game } from '../lib/games/fives';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';

/** A sign for every colour, for players who cannot tell the colours apart. Off at the start; the Signs button shows them. */
const SIGNS: Record<number, ReactNode> = {
  1: <circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none" />,
  2: <circle cx="12" cy="12" r="4.6" />,
  3: <path d="M6.500 12h11" />,
  4: <path d="M12 7.200l4.800 8.300H7.200z" />,
  5: <rect x="7.700" y="7.700" width="8.600" height="8.600" rx="1" />,
  6: <path d="M12 6.500v11M6.500 12h11" />,
  7: <path d="M8 8l8 8M16 8l-8 8" />,
};
export const COLOUR_NAMES = ['', 'red', 'blue', 'green', 'yellow', 'purple', 'cyan', 'pink'];
/** One ball: a shadow on the floor (drawn by CSS on the outer box) and the ball itself, which may bounce above it. */
const Bead = ({ c, cls = '', sign = false }: { c: number; cls?: string; sign?: boolean }) => (
  <span className={`fvbead fv${c}${cls}`}><i className="fvball">{sign && <svg viewBox="0 0 24 24" aria-hidden="true">{SIGNS[c]}</svg>}</i></span>
);
const SIGNS_KEY = 'capetown.fives.signs';
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -N, ArrowDown: N, a: -1, d: 1, w: -N, s: N };
/** A bead's whole run to its new cell takes at most this long (ms), however long the way is. */
const RUN = 240;
const where = (p: number) => `row ${Math.floor(p / N) + 1}, column ${(p % N) + 1}`;

/**
 * Fives, the bead puzzle for one player (rules and storage in lib/games/fives.ts). Tap a bead, then a free cell.
 * Nothing leaves the device, so it also works with no connection.
 */
/** As a challenge (`duel`): the first beads and every bead that lands come from the challenge's seed. The score at the end is the result. */
export function Fives({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [st, setSt] = useState<FivesState | null>(null);
  // The bests go to the hall of fame, if the player is in it (lib/fame.ts); never from a challenge.
  useEffect(() => { if (st && !duel) { fameBest('fives', '', st.best); } }, [st, duel]);
  const [sel, setSel] = useState<number | null>(null);
  const [cur, setCur] = useState<number | null>(null);
  const [fly, setFly] = useState<{ from: number; at: number } | null>(null);
  const [fx, setFx] = useState<{ gone: Coming[]; fresh: number[] }>({ gone: [], fresh: [] });
  const [nope, setNope] = useState<number | null>(null);
  const [ask, setAsk] = useState(false);
  const [signs, setSigns] = useState(() => { try { return localStorage.getItem(SIGNS_KEY) === '1'; } catch { return false; } });
  const flipSigns = () => setSigns((on) => { try { on ? localStorage.removeItem(SIGNS_KEY) : localStorage.setItem(SIGNS_KEY, '1'); } catch { /* private mode: only for this window */ } return !on; });
  const ref = useRef<FivesState | null>(null);
  const selRef = useRef<number | null>(null);
  const curRef = useRef<number | null>(null);
  const busy = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const later = (f: () => void, ms: number) => { timers.current.push(setTimeout(f, ms)); };

  /** The new state counts and is stored at once; the screen may follow a moment later, when a bead has arrived. */
  const rng = useRef<Seeded | null>(null);
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = (g: Game) => { if (!duel || sent.current) return; sent.current = true; setDone(true); setAsk(false); duel.finish({ v: g.score }); };
  const keep = (next: FivesState) => {
    ref.current = next;
    if (duel) { if (next.game && !sent.current) { duel.save({ ...toKept(next.game), rn: rng.current?.n ?? 0 }); duel.live?.(next.game.score); if (next.game.over) end(next.game); } return; }
    // One write after the other, so that an older state can never land on top of a newer one.
    saving.current = saving.current.then(() => saveFives(next)).catch(() => {});
  };
  const choose = (p: number | null) => { selRef.current = p; setSel(p); };
  useEffect(() => {
    let live = true;
    if (duel) {
      const sv = duel.saved as (Parameters<typeof gameFrom>[0] & { rn?: unknown }) | undefined;
      const old = gameFrom(sv);
      rng.current = seeded(duel.seed, old ? Number(sv?.rn) : 0);
      const s: FivesState = { best: 0, game: old ?? newGame(rng.current.rnd) };
      ref.current = s; setSt(s);
      if (s.game!.over) end(s.game!);
      return () => { for (const t of timers.current) clearTimeout(t); };
    }
    loadFives().then((s) => {
      if (!live) return;
      if (!s.game) s.game = newGame();
      ref.current = s; setSt(s);
    });
    return () => { live = false; for (const t of timers.current) clearTimeout(t); };
  }, []);

  const fresh = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = []; busy.current = false;
    sfx('start');
    const s: FivesState = { best: ref.current?.best ?? 0, game: newGame() };
    keep(s); setSt(s); choose(null); setFly(null); setFx({ gone: [], fresh: [] }); setAsk(false); setNope(null);
  };
  const tap = (p: number) => {
    const s = ref.current, g = s?.game;
    if (!s || !g || g.over || busy.current || sent.current) return;
    setAsk(false); setNope(null);
    if (g.cells[p]) { sfx('pick'); choose(selRef.current === p ? null : p); return; }
    const from = selRef.current;
    if (from === null) return;
    const r = rng.current ? move(g, from, p, rng.current.rnd) : move(g, from, p);
    if (!r) { sfx('nope'); setNope(p); later(() => setNope((x) => (x === p ? null : x)), 900); return; }
    const next: FivesState = { game: r.game, best: Math.max(s.best, r.game.score) };
    keep(next); choose(null); busy.current = true;
    const land = () => {
      busy.current = false;
      const gone = [...r.cleared, ...r.cleared2];
      if (r.game.over && !duel) fameDone('fives', '', r.game.score);
      sfx(r.game.over ? 'over' : gone.length ? 'line' : 'place', gone.length - 3);
      setFly(null); setSt(next);
      setFx({ gone, fresh: r.landed.map((b) => b.p).filter((q) => r.game.cells[q]) });
      later(() => setFx({ gone: [], fresh: [] }), 320);
    };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || r.way.length < 2) { land(); return; }
    const step = Math.min(34, RUN / (r.way.length - 1));
    setFly({ from, at: r.way[1] });
    r.way.slice(2).forEach((at, i) => later(() => setFly({ from, at }), step * (i + 1)));
    later(land, step * (r.way.length - 1));
  };
  const tapRef = useRef(tap); tapRef.current = tap;

  // On a computer: the arrow keys (or W A S D) walk over the board, Enter or Space takes a bead and puts it down.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = keyOf(e);
      if (k in ARROWS) {
        e.preventDefault();
        const at = curRef.current ?? selRef.current ?? (N * N - 1) / 2, d = ARROWS[k];
        let to = at + d;
        if (curRef.current === null && selRef.current === null) to = at;
        else if (to < 0 || to >= N * N || (Math.abs(d) === 1 && Math.floor(to / N) !== Math.floor(at / N))) to = at;
        curRef.current = to; setCur(to);
      } else if ((k === 'Enter' || k === ' ') && curRef.current !== null && !(t?.tagName === 'BUTTON' && !t.classList.contains('fvcell') && t.closest('.fives'))) {
        e.preventDefault();
        tapRef.current(curRef.current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const g: Game | undefined = st?.game;
  const gone = new Map(fx.gone.map((b) => [b.p, b.c]));
  const soon = new Map((g?.next ?? []).map((b) => [b.p, b.c]));
  const flying = fly && g ? g.cells[fly.from] : 0;
  const beads = g ? g.cells.filter((v) => v).length : 0;
  const status = !g ? '' : done ? 'Your result is in the chat.' : g.over ? 'The board is full.'
    : nope !== null ? 'No free way to that cell.'
    : sel !== null ? 'Now choose a free cell for it.'
    : `Choose a ball, then a free cell. ${NEED} of one colour in a line leave the board.`;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal fives" onClick={(e) => e.stopPropagation()} data-fives={g ? (g.over ? 'over' : 'play') : ''} data-busy={fly ? '1' : '0'} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="fives" duel={!!duel} title={duel ? 'Fives challenge' : 'Fives'} about={<>{duel ? 'A challenge: everyone in the chat gets the same start and, move for move, the same new balls. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}A move that clears a line is free. After any other move three new balls land where the small dots show. For one player; the game and your best score stay on this device, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {st && g && <>
            <div className="dbltop gstats fvtop">
              <div className="dblnum gstat"><span className="small muted">Score</span><b data-score>{g.score}</b></div>
              {!duel && <div className="dblnum gstat"><span className="small muted">Best</span><b data-best>{st.best}</b></div>}
              <span className="grow" />
              <div className="dblnum gstat fvnext" aria-label={`Next: ${g.next.map((b) => COLOUR_NAMES[b.c]).join(', ')}`}>
                <span className="small muted">Next</span>
                <span className="fvnextrow">{Array.from({ length: DROP }, (_, i) => (g.next[i] ? <Bead key={i} c={g.next[i].c} sign={signs} /> : <span key={i} className="fvbead none" />))}</span>
              </div>
            </div>
            <div className="fvarea garea">
              <div className="fvboard" role="group" aria-label={`Board ${N} by ${N}, ${beads} balls.`}>
                {g.cells.map((v, p) => {
                  const c = fly ? (p === fly.from ? 0 : p === fly.at ? flying : v) : v;
                  const label = c ? `${COLOUR_NAMES[c]} ball, ${where(p)}${sel === p ? ', chosen' : ''}` : `Free cell, ${where(p)}${soon.has(p) ? `, ${COLOUR_NAMES[soon.get(p)!]} comes next` : ''}`;
                  return (
                    <button key={p} type="button" className={`fvcell${sel === p && !fly ? ' sel' : ''}${cur === p ? ' cur' : ''}${nope === p ? ' nope' : ''}`} data-p={p} data-c={c || undefined} data-soon={!c && soon.has(p) ? soon.get(p) : undefined} aria-label={label} aria-pressed={c ? sel === p : undefined} onClick={() => { curRef.current = null; setCur(null); tap(p); }}>
                      {c ? <Bead c={c} sign={signs} cls={fx.fresh.includes(p) ? ' fresh' : fly && p === fly.at ? ' run' : ''} />
                        : gone.has(p) ? <Bead c={gone.get(p)!} sign={signs} cls=" gone" />
                        : soon.has(p) ? <span className={`fvsoon fv${soon.get(p)}`}><i className="fvball" /></span> : null}
                    </button>
                  );
                })}
                {(g.over || done) && (
                  <div className="dblover gover fvover">
                    <b>{g.over ? 'The board is full' : 'Finished'}</b>
                    <span>Score {g.score}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="fv-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-fvstatus aria-live="polite">{status}</div>
            {duel ? (
              <div className="gameacts">
                {done ? null : ask
                  ? <><span className="small">Finish with {g.score}? You have one try.</span><button name="duel-finish-yes" onClick={() => end(g)}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                  : <button name="duel-finish" className="secondary" onClick={() => setAsk(true)}><Lbl d={G.flag}>Finish now</Lbl></button>}
              </div>
            ) : <div className="gameacts">
              {ask
                ? <><span className="small">Start over? This game is lost.</span><button name="fv-new-yes" className="danger" onClick={fresh}>Start over</button><button name="fv-new-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                : <button name="fv-new" className="secondary" onClick={() => (g.moves > 0 && !g.over ? setAsk(true) : fresh())}><Lbl d={G.again}>New game</Lbl></button>}
              {!ask && <button name="fv-signs" className="secondary" aria-pressed={signs} title="A sign on every ball, to tell the colours apart" onClick={flipSigns}><Lbl d={<><circle cx="12" cy="12" r="8" /><path d="M12 8.500l3.500 6h-7z" /></>}>Signs</Lbl></button>}
              {!ask && onChallenge && <button name="fv-duel" className="secondary" onClick={onChallenge}><Lbl d={G.duel}>Challenge</Lbl></button>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}
