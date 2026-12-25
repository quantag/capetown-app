// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { seeded, type DuelRun } from '../lib/games/duel';
import { DRAWS, anyMove, bestTarget, canFinish, cardName, deviceRandom, drawCards, finishStep, gameFrom, gameKept, gameTime, home, loadSolitaire, move, newGame, deal, red, saveSolitaire, taken, withWin, won, type Draw, type Game, type Place, type SolState } from '../lib/games/solitaire';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { CardBack, CardBackArt, CardFace, SuitMark, preloadCourts } from './SolitaireCards';

/** How many moves Undo can take back (kept in memory only). */
const UNDO = 500;
/** How far a column is fanned, in card heights: a face-down card shows this much, a face-up card at most FAN_UP. */
const FAN_DOWN = 0.11, FAN_UP = 0.3, PILE_H = 3.6;
/** The table's measures as parts of its width: a card's height, and the rims and the gap between the rows together. */
const CARD_H = 0.1765, RIMS = 0.07;
/** A finger or the mouse must travel this far (px) before a press becomes a drag. */
const DRAG_FROM = 7;


interface Drag { from: Place; n: number; dx: number; dy: number }
interface Press { from: Place; n: number; x: number; y: number; moved: boolean }

/**
 * Solitaire, the card patience for one player (rules and storage in lib/games/solitaire.ts). Tap a card and it goes
 * where it can; or drag it, with the mouse or a finger. Nothing leaves the device.
 */
/** As a challenge (`duel`): the deck is shuffled from the challenge's seed, so everyone gets the same deal. The result is the time when all cards are home, else the number of cards home. */
function SolitaireGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const [st, setSt] = useState<SolState | null>(null);
  // The bests go to the hall of fame, if the player is in it (lib/fame.ts); never from a challenge.
  useEffect(() => { if (st && !duel) { for (const d of [1, 3] as const) fameBest('solitaire', d, st.best[d].t); } }, [st, duel]);
  const [ask, setAsk] = useState<'new' | 'again' | Draw | null>(null);
  const [undoN, setUndoN] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [nope, setNope] = useState<number | null>(null);
  const ref = useRef<SolState | null>(null);
  const undo = useRef<Game[]>([]);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const press = useRef<Press | null>(null);
  /** Until this moment (performance.now) a click made with a pointer is the echo of a press that was already handled. */
  const quiet = useRef(0);
  const finishing = useRef(0);

  // One write after the other, so that an older state can never land on top of a newer one.
  const sent = useRef(false);
  const [gone, setGone] = useState(false);
  const end = (g: Game) => { if (!duel || sent.current) return; sent.current = true; setGone(true); setAsk(null); duel.finish(won(g) ? { v: Math.max(1, g.seconds), done: true } : { v: Math.min(51, home(g)) }); };
  const save = () => {
    const s = ref.current; if (!s) return;
    if (duel) { if (s.game && !sent.current) { duel.save(gameKept(s.game)); duel.live?.(Math.min(51, home(s.game))); } return; }
    saving.current = saving.current.then(() => saveSolitaire(s)).catch(() => {});
  };
  /** A new state. `keep` is the game before the move (for Undo); null empties Undo; undefined leaves it. */
  const put = (next: SolState, keep?: Game | null) => {
    if (keep === null) undo.current = [];
    else if (keep) undo.current = [...undo.current.slice(-(UNDO - 1)), keep];
    ref.current = next;
    setSt(next); setUndoN(undo.current.length); setAsk(null);
    save();
  };
  const stopFinish = () => { clearInterval(finishing.current); finishing.current = 0; };

  useEffect(() => {
    let live = true;
    if (duel) {
      const d: Draw = duel.opt === '3' ? 3 : 1;
      const old = gameFrom(duel.saved as Parameters<typeof gameFrom>[0]);
      const g = old && old.draw === d ? old : newGame(seeded(duel.seed).rnd, d);
      const s: SolState = { draw: d, game: g, best: { 1: { t: 0, m: 0 }, 3: { t: 0, m: 0 } }, won: { 1: 0, 3: 0 } };
      ref.current = s; setSt(s);
      if (import.meta.env.DEV) (window as unknown as { __solitaire?: unknown }).__solitaire = { get: () => ref.current?.game, set: (x: Game) => put({ ...ref.current!, draw: x.draw, game: x }, null) };
      if (won(g)) end(g); else save();
      return () => { stopFinish(); save(); };
    }
    loadSolitaire().then((s) => {
      if (!live) return;
      if (!s.game) s.game = newGame(deviceRandom, s.draw);
      ref.current = s; setSt(s); save();
      if (import.meta.env.DEV) (window as unknown as { __solitaire?: unknown }).__solitaire = { get: () => ref.current?.game, set: (g: Game) => put({ ...ref.current!, draw: g.draw, game: g }, null) };
    });
    return () => { live = false; stopFinish(); save(); };
  }, []);

  /** Apply a move to the running game; the move that wins it is counted. */
  const change = (f: (g: Game) => Game): boolean => {
    const s = ref.current, g = s?.game; if (!s || !g || sent.current) return false;
    const ng = f(g);
    if (ng === g) return false;
    if (won(ng) && !duel) fameDone('solitaire', ng.draw, Math.max(1, ng.seconds));
    sfx(won(ng) ? 'win' : home(ng) > home(g) ? 'score' : 'card');
    let next: SolState = { ...s, game: ng };
    if (won(ng)) { if (!duel) next = withWin(next, ng); stopFinish(); put(next, null); end(ng); } else put(next, g);
    return true;
  };
  const shake = (c: number) => { sfx('nope'); setNope(c); setTimeout(() => setNope((x) => (x === c ? null : x)), 320); };
  /** A tap on a card: it goes to the best place it may go to. */
  const tap = (from: Place, n: number) => {
    if (finishing.current || from[0] === 'f') return;
    const g = ref.current?.game; if (!g) return;
    const to = bestTarget(g, from, n), c = taken(g, from, n)?.[0];
    if (to) change((x) => move(x, from, to, n)); else if (c !== undefined) shake(c);
  };
  const turnStock = () => { if (!finishing.current) change(drawCards); };
  const back = () => {
    const s = ref.current, u = undo.current[undo.current.length - 1];
    if (!s?.game || !u || finishing.current) return;
    undo.current = undo.current.slice(0, -1);
    sfx('undo');
    // Undo gives back the cards; the clock and the count of moves do not run backwards.
    put({ ...s, game: { ...u, moves: s.game.moves + 1, seconds: s.game.seconds } });
  };
  const fresh = (draw?: Draw) => { const s = ref.current; if (!s) return; stopFinish(); sfx('start'); const d = draw ?? s.draw; put({ ...s, draw: d, game: newGame(deviceRandom, d) }, null); };
  // In a challenge the deal can be started again too, but the clock and the count of moves go on.
  const again = () => { const s = ref.current; if (!s?.game || sent.current) return; stopFinish(); sfx('start'); const g = deal(s.game.deck, s.draw); put({ ...s, game: duel ? { ...g, moves: s.game.moves, seconds: s.game.seconds } : g }, null); };
  const finish = () => {
    if (finishing.current) return;
    finishing.current = window.setInterval(() => { if (!change(finishStep)) stopFinish(); }, 70);
  };
  const running = (g: Game) => g.moves > 0 && !won(g);

  // The clock runs from the first move, while the game is on screen and not won. Written down every ten seconds and on leaving.
  useEffect(() => {
    const t = setInterval(() => {
      const s = ref.current, g = s?.game; if (!s || !g || document.hidden || sent.current || !(duel ? !won(g) : running(g))) return;
      const ng = { ...g, seconds: g.seconds + 1 };
      const next = { ...s, game: ng };
      ref.current = next; setSt(next);
      if (ng.seconds % 10 === 0) save();
    }, 1000);
    const hide = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', hide); };
  }, []);

  // On a computer: D or Space turns the stock, Ctrl+Z or U takes a move back. Cards are buttons, so Tab and Enter work too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = keyOf(e);
      if (e.ctrlKey || e.metaKey) { if (k === 'z') { e.preventDefault(); back(); } return; }
      if (k === 'd' || (k === ' ' && t?.tagName !== 'BUTTON')) { e.preventDefault(); turnStock(); }
      else if (k === 'u') { e.preventDefault(); back(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Dragging, with the mouse or a finger. The press starts on a card; the card follows from the first few pixels on.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = press.current; if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (!p.moved && Math.hypot(dx, dy) < DRAG_FROM) return;
      p.moved = true;
      if (p.from !== 's') setDrag({ from: p.from, n: p.n, dx, dy });
    };
    const onUp = (e: PointerEvent) => {
      const p = press.current; press.current = null;
      if (!p) return;
      // The press is dealt with here, as a tap or as a drag. A browser may or may not send a click after it
      // (after a drag with a finger some do not, for the next tap either), so that click is not waited for.
      quiet.current = performance.now() + 450;
      if (!p.moved) { if (e.type === 'pointerup') { if (p.from === 's') turnStock(); else tap(p.from, p.n); } return; }
      setDrag(null);
      if (e.type === 'pointercancel') return;
      if (p.from === 's') return;
      const g = ref.current?.game, c = g && taken(g, p.from, p.n)?.[0];
      const el = c !== undefined ? document.querySelector<HTMLElement>(`.solcard[data-c="${c}"]`) : null;
      if (!g || !el) return;
      // The place under the middle of the dragged card; a column counts all the way down.
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      for (const d of document.querySelectorAll<HTMLElement>('.solitaire [data-drop]')) {
        const q = d.getBoundingClientRect(), to = d.dataset.drop!;
        if (x < q.left || x > q.right || y < q.top || (to[0] !== 't' && y > q.bottom)) continue;
        if (to !== p.from && !change((x2) => move(x2, p.from, to, p.n))) shake(c!);
        break;
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); };
  }, []);

  useEffect(() => { preloadCourts(); }, []);
  // The table takes the room the window leaves it. Its width is the room's width, or less when the room is not
  // high enough for the two rows of cards; whatever height is left over lets long columns lie more loosely.
  const roomRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, rows: PILE_H });
  const shown = !!st?.game;
  useEffect(() => {
    const el = roomRef.current; if (!el) return;
    const measure = () => {
      const W = el.clientWidth, Hh = el.clientHeight; if (!W || !Hh) return;
      const w = Math.floor(Math.min(W, Hh / (RIMS + CARD_H * (1 + PILE_H))));
      const rows = (Hh - RIMS * w) / (CARD_H * w) - 1.02;
      setSize((o) => (o.w === w && Math.abs(o.rows - rows) < 0.01 ? o : { w, rows }));
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [shown]);
  const g = st?.game;
  const done = !!g && won(g);
  const stuck = !!g && !done && !anyMove(g);
  const top = (f: number): CSSProperties => ({ top: `calc(var(--ch) * ${f.toFixed(3)})` });
  /** A card lying face up. `from` and `n` say what a tap or a drag takes with it; without them the card cannot be played. */
  const face = (c: number, style: CSSProperties, from?: Place, n = 1, lift = false) => {
    const play = !!from && !done;
    const st2: CSSProperties = lift && drag ? { ...style, transform: `translate(${drag.dx}px, ${drag.dy}px)`, zIndex: 60 } : style;
    return (
      <button key={c} type="button" className={`solcard ${red(c) ? 'red' : 'black'}${play ? ' can' : ''}${lift ? ' lift' : ''}${nope === c ? ' nope' : ''}`} data-c={c} style={st2} tabIndex={play ? 0 : -1}
        aria-label={cardName(c)} aria-disabled={!play}
        onPointerDown={play ? (e) => { if (e.button === 0 && !finishing.current) press.current = { from: from!, n, x: e.clientX, y: e.clientY, moved: false }; } : undefined}
        onClick={play ? (e) => { if (e.detail === 0 || performance.now() > quiet.current) tap(from!, n); } : undefined}>
        <CardFace c={c} />
      </button>
    );
  };
  const lifted = (from: Place, k: number) => !!drag && drag.from === from && k < drag.n;
  const pile = (i: number) => {
    const p = g!.piles[i], from = `t${i}`;
    const room = Math.max(PILE_H, size.rows) - 1 - p.down.length * FAN_DOWN;
    const step = p.up.length > 1 ? Math.min(FAN_UP, room / (p.up.length - 1)) : 0;
    return (
      <div key={i} className="solpile" data-drop={from} data-pile={i} data-down={p.down.length} data-up={p.up.join(' ')} role="group" aria-label={`Column ${i + 1}: ${p.down.length ? `${p.down.length} face down, ` : ''}${p.up.length ? p.up.map(cardName).join(', ') : p.down.length ? '' : 'empty'}`}>
        <span className="solslot" />
        {p.down.map((_, k) => <span key={`d${k}`} className="solcard back" style={top(k * FAN_DOWN)}><CardBack /></span>)}
        {p.up.map((c, k) => face(c, top(p.down.length * FAN_DOWN + k * step), from, p.up.length - k, lifted(from, p.up.length - 1 - k)))}
      </div>
    );
  };
  const wasteShown = g ? g.waste.slice(-(g.draw === 3 ? 3 : 2)) : [];
  const status = !g ? ''
    : gone && !done ? 'You stopped here. Your result is in the chat.'
    : done ? `Solved in ${gameTime(g.seconds)} and ${g.moves} moves. ${duel ? 'Your time is in the chat.' : 'Well done!'}`
    : stuck ? (duel ? 'No useful move in sight. Take a move back, start this deal again or give up.' : 'No useful move in sight. Take a move back, start this deal again or take a new deal.')
    : canFinish(g) ? 'Every card is face up: the rest plays out by itself.'
    : 'Build the columns down in alternating colours, and each suit up from its ace.';
  const best = st?.best[st.draw];
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal solitaire" onClick={(e) => e.stopPropagation()} data-solitaire={st?.draw ?? ''} data-done={done ? '1' : '0'} data-home={g ? home(g) : ''} data-moves={g?.moves ?? ''} data-stuck={stuck ? '1' : '0'} data-duel={duel ? (gone ? 'done' : 'play') : undefined}>
        <GameHead game="solitaire" duel={!!duel} fameOpt={duel ? duel.opt : st?.draw} title={duel ? 'Solitaire challenge' : 'Solitaire'} about={<>{duel ? 'A challenge: everyone in the chat gets this same deal, and the clock runs from the moment you open it. You have one try; your time goes into the chat, end-to-end encrypted. ' : ''}Tap a card and it goes where it can, or drag it. Only a king may start an empty column. The cards are shuffled on this device, and not every deal can be solved. The game and your best results stay on this device; nothing is sent, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {st && g && <>
            <div className="soltop gstats">
              {duel ? <b>{st.draw === 1 ? 'Turn 1' : 'Turn 3'}</b> : <div className="seg" role="radiogroup" aria-label="Cards turned from the stock">
                {DRAWS.map((d) => <button key={d} type="button" role="radio" aria-checked={st.draw === d} name={`draw-${d}`} className={st.draw === d ? 'on' : ''} onClick={() => { if (st.draw !== d) (running(g) ? setAsk(d) : fresh(d)); }}>{d === 1 ? 'Turn 1' : 'Turn 3'}</button>)}
              </div>}
              <span className="grow" />
              <div className="solnum gstat" aria-label={`Moves ${g.moves}`}><b data-moves>{g.moves}</b><span className="small muted">Moves</span></div>
              <div className="solnum gstat" aria-label={`Time ${gameTime(g.seconds)}`}><b data-time>{gameTime(g.seconds)}</b>{duel ? <span className="small muted">Time</span> : <span className="small muted">Best <span data-best>{best?.t ? gameTime(best.t) : '–'}</span></span>}</div>
            </div>
            <div className="solroom" ref={roomRef}>
            <div className="solarea" style={{ width: size.w ? `${size.w}px` : undefined }}>
              <div className={`solboard${drag ? ' dragging' : ''}`}>
                <CardBackArt />
                <div className="solplace">
                  <button type="button" className={`solstock${g.stock.length ? ' solcard back' : ''}`} name="sol-stock" disabled={done || (!g.stock.length && !g.waste.length)} data-stock={g.stock.length}
                    aria-label={g.stock.length ? `Stock, ${g.stock.length} cards. Turn ${g.draw === 1 ? 'a card' : 'three cards'}` : g.waste.length ? 'Stock is empty. Turn the waste over' : 'Stock is empty'} onPointerDown={(e) => { if (e.button === 0) press.current = { from: 's', n: 0, x: e.clientX, y: e.clientY, moved: false }; }} onClick={(e) => { if (e.detail === 0 || performance.now() > quiet.current) turnStock(); }}>
                    {g.stock.length ? <><CardBack /><i>{g.stock.length}</i></> : g.waste.length ? <Icon d={I.solTurn} /> : null}
                  </button>
                </div>
                <div className="solplace solwaste" data-waste={g.waste.length} data-wastetop={g.waste.length ? g.waste[g.waste.length - 1] : ''}>
                  <span className="solslot" />
                  {wasteShown.map((c, k) => {
                    const isTop = k === wasteShown.length - 1;
                    const shift = g.draw === 3 ? k : 0;
                    return face(c, { left: `${shift * 34}%` }, isTop ? 'w' : undefined, 1, isTop && lifted('w', 0));
                  })}
                </div>
                <div className="solplace" />
                {g.found.map((f, s) => (
                  <div key={s} className="solplace solfound" data-drop={`f${s}`} data-found={f.length} role="group" aria-label={`Foundation of ${['spades', 'hearts', 'diamonds', 'clubs'][s]}: ${f.length ? cardName(f[f.length - 1]) : 'empty'}`}>
                    <span className={`solslot ${s === 1 || s === 2 ? 'red' : 'black'}`}><SuitMark s={s} /></span>
                    {f.slice(-2).map((c, k, a) => face(c, {}, k === a.length - 1 ? `f${s}` : undefined, 1, k === a.length - 1 && lifted(`f${s}`, 0)))}
                  </div>
                ))}
                {g.piles.map((_, i) => pile(i))}
              </div>
            </div>
            </div>
            <div className="gstatus" data-solstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel && gone ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : duel && ask === 'new'
                ? <><span className="small">Stop here? You have one try.</span><button name="duel-finish-yes" onClick={() => end(g)}>Stop</button><button name="duel-finish-no" className="secondary" onClick={() => setAsk(null)}>Keep playing</button></>
                : ask !== null
                ? <><span className="small">{ask === 'again' ? 'Start this deal again?' : 'Take a new deal? This game is lost.'}</span><button name="sol-yes" className="danger" onClick={() => (ask === 'again' ? again() : fresh(ask === 'new' ? undefined : ask))}>{ask === 'again' ? 'Start again' : 'New deal'}</button><button name="sol-no" className="secondary" onClick={() => setAsk(null)}>Keep playing</button></>
                : <>
                  {!done && canFinish(g) && <button name="sol-finish" onClick={finish}>Finish</button>}
                  {!done && <button name="sol-undo" className="secondary" disabled={!undoN} onClick={back}><Lbl d={G.undo}>Undo</Lbl></button>}
                  {!done && <button name="sol-again" className="secondary" disabled={!g.moves} onClick={() => setAsk('again')}><Lbl d={G.again}>Start again</Lbl></button>}
                  {duel ? <button name="duel-finish" className="secondary" onClick={() => setAsk('new')}><Lbl d={G.flag}>Give up</Lbl></button> : <button name="sol-new" className={done ? '' : 'secondary'} onClick={() => (running(g) ? setAsk('new') : fresh())}><Lbl d={G.again}>New deal</Lbl></button>}
                  {!duel && onChallenge && <button name="sol-duel" className="secondary" onClick={() => onChallenge(String(st.draw))}><Lbl d={G.duel}>Challenge</Lbl></button>}
                  {st.won[st.draw] > 0 && <span className="small muted" data-won>Solved: {st.won[st.draw]}{best?.m ? `, fewest moves ${best.m}` : ''}</span>}
                </>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Solitaire = withRules('solitaire', SolitaireGame);
