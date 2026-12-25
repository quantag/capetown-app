// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import { seeded, type DuelRun } from '../lib/games/duel';
import { MAX_SECS, SIZES, allowed, best, gameFrom, home, keptFrom, least, loadHanoi, move, newGame, saveHanoi, scattered, solved, topOf, undo, type Game, type HanoiState, type Peg } from '../lib/games/hanoi';
import { keyOf } from '../lib/games/keys';
import { G, GameHead, Lbl } from './GameKit';
import { HanoiView, W, pegAt, type Hand } from './hanoiView';
import { I } from './icons';
import { withRules } from './Rules';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
interface Hud { n: number; moves: number; secs: number; hints: number; home: number; pegs: string; best?: number; solved: boolean; record: boolean; sel: number }

/**
 * Hanoi, the puzzle of the tower for one player (rules and storage in lib/games/hanoi.ts, the picture in
 * hanoiView.ts). A tap on a peg takes its top disc, a tap on another peg puts it there; a disc can also be dragged,
 * or moved with the keys. Nothing leaves the device except a result for the hall of fame, when the player joined it.
 *
 * As a challenge (`duel`): the seed scatters the discs, the same way for everyone. The result is the time when the
 * tower stands, else the number of discs that already lie where they have to stay.
 */
function HanoiGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState<{ text: string; yes: string; go: () => void } | null>(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState(false);
  const st = useRef<HanoiState | null>(null);
  const game = useRef<Game | null>(null);
  const hand = useRef<Hand>({ sel: -1, drag: null, at: -1, no: 0 });
  const record = useRef(false);
  const sent = useRef(false);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // One write after the other, so that an older state can never land on top of a newer one.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => {
    const g = game.current, s = st.current; if (!g || !s) return;
    setHud({ n: g.n, moves: g.moves.length, secs: g.secs, hints: g.hints, home: home(g), pegs: g.pegs.map((p) => p.join('')).join('|'), best: s.best[g.n]?.secs, solved: solved(g), record: record.current, sel: hand.current.sel });
  };
  const keep = () => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (duel) { if (!sent.current) { duel.save(keptFrom(g)); duel.live?.(home(g)); } return; }
    s.games[g.n] = solved(g) ? undefined : g; s.size = g.n;
    saving.current = saving.current.then(() => saveHanoi(s)).catch(() => {});
  };
  const end = () => {
    const g = game.current; if (!duel || !g || sent.current) return;
    sent.current = true; hand.current.sel = -1; hand.current.drag = null; setDone(true); setAsk(null);
    duel.finish(solved(g) ? { v: Math.max(1, g.secs), done: true } : { v: home(g) });
    show();
  };
  const over = () => { const g = game.current; return !g || sent.current || solved(g); };
  /** Puts the disc in the hand onto peg `b`, or says no. */
  const put = (a: Peg, b: Peg) => {
    const g = game.current, s = st.current, h = hand.current; if (!g || !s || over()) return;
    if (a === b) { h.sel = -1; h.drag = null; sfx('tap'); show(); return; }
    if (!move(g, a, b)) {
      // The disc stays in the hand after a tap, and goes back to its peg after a drag.
      if (h.drag) h.sel = -1;
      h.drag = null; h.no = 0.35; sfx('nope'); setNote('A disc never goes onto a smaller one.'); show(); return;
    }
    h.sel = -1; h.drag = null; setNote('');
    if (solved(g)) {
      sfx('win');
      if (duel) { end(); return; }
      if (!g.hints) {
        const secs = Math.max(1, g.secs), was = s.best[g.n];
        record.current = !was || secs < was.secs;
        s.best[g.n] = { secs: Math.min(secs, was?.secs ?? secs), moves: Math.min(g.moves.length, was?.moves ?? g.moves.length) };
        fameDone('hanoi', String(g.n), secs);
      }
    } else sfx('place');
    keep(); show();
  };
  const take = (p: Peg) => { const g = game.current; if (!g || over() || !topOf(g, p)) return false; hand.current.sel = p; setNote(''); sfx('pick'); show(); return true; };
  /** A tap on a peg, or its key. */
  const press = (p: Peg) => { if (over()) return; const s = hand.current.sel; if (s < 0) take(p); else put(s as Peg, p); };
  const open = (g: Game) => { game.current = g; hand.current = { sel: -1, drag: null, at: -1, no: 0 }; record.current = false; setAsk(null); setNote(''); keep(); show(); canvas.current?.focus(); };
  const size = (n: number) => { const s = st.current; if (!s || duel || game.current?.n === n) return; sfx('tap'); open(s.games[n] ?? newGame(n)); };
  const back = () => { const g = game.current; if (!g || over()) return; hand.current.sel = -1; hand.current.drag = null; if (undo(g)) { sfx('undo'); setNote(''); keep(); } show(); };
  const again = () => { const g = game.current; if (!g || sent.current) return; sfx('start'); const f = newGame(g.n, g.from); if (duel) f.secs = g.secs; open(f); };
  const restart = () => { const g = game.current; if (!g || sent.current) return; if (g.moves && !solved(g)) setAsk({ text: 'Start again? Your moves here are dropped.', yes: 'Start again', go: again }); else again(); };
  /** Makes the best next move for the player. */
  const hint = () => {
    const g = game.current; if (!g || duel || over()) return;
    const b = best(g); if (!b || !allowed(g, b.a, b.b)) return;
    hand.current.sel = -1; g.hints++; put(b.a, b.b);
    if (!solved(g)) setNote(`${b.left - 1} more ${b.left === 2 ? 'move is' : 'moves are'} enough from here.`);
  };
  // The effects below live as long as the window; they call what the latest render made.
  const act = useRef({ press, put, take, back, restart, hint }); act.current = { press, put, take, back, restart, hint };

  useEffect(() => {
    let live = true;
    if (import.meta.env.DEV) (window as unknown as { __hanoi?: unknown }).__hanoi = game;
    if (duel) {
      const n = Number(duel.opt), from = scattered(n, seeded(duel.seed).rnd), old = gameFrom(duel.saved);
      st.current = { size: n, games: {}, best: {} };
      game.current = old && old.n === n && old.from === from ? old : newGame(n, from);
      if (solved(game.current)) end(); else show();
    } else loadHanoi().then((s) => { if (!live) return; st.current = s; game.current = s.games[s.size] ?? newGame(s.size); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The clock runs from the first disc that is taken, only while the app is on screen.
  useEffect(() => {
    const t = window.setInterval(() => {
      const g = game.current;
      if (!g || over() || (!g.moves && !g.secs && hand.current.sel < 0) || g.secs >= MAX_SECS || document.visibilityState !== 'visible') return;
      g.secs++;
      if (g.secs % 10 === 0) keep();
      show();
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    const view = new HanoiView();
    let raf = 0, last = 0, h = 300;
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1); cv.width = Math.max(1, Math.round(cv.clientWidth * dpr)); cv.height = Math.max(1, Math.round(cv.clientHeight * dpr)); h = W * cv.height / cv.width; };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) return;
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      hand.current.no = Math.max(0, hand.current.no - dt);
      view.tick(dt, g, h, hand.current);
      const k = cv.width / W; c.setTransform(k, 0, 0, k, 0, 0);
      view.draw(c, g, h, hand.current, t);
    };
    raf = requestAnimationFrame(frame);

    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const key = keyOf(e), H = hand.current;
      if (key === '1' || key === '2' || key === '3') { e.preventDefault(); if (!e.repeat) { H.at = -1; act.current.press((Number(key) - 1) as Peg); } }
      else if (key === 'ArrowLeft' || key === 'a' || key === 'ArrowRight' || key === 'd') { e.preventDefault(); H.at = (H.at < 0 ? (H.sel >= 0 ? H.sel : 0) : (H.at + (key === 'ArrowLeft' || key === 'a' ? 2 : 1)) % 3) as Peg; }
      else if (key === 'ArrowUp' || key === 'w' || key === 'ArrowDown' || key === 's' || ((key === ' ' || key === 'Enter') && t?.tagName !== 'BUTTON')) {
        e.preventDefault(); if (e.repeat) return;
        if (H.at < 0) H.at = 0;
        const up = key === 'ArrowUp' || key === 'w', dn = key === 'ArrowDown' || key === 's';
        if ((up && H.sel >= 0) || (dn && H.sel < 0)) return;
        act.current.press(H.at as Peg);
      } else if (key === 'z' || key === 'u' || key === 'Backspace') { e.preventDefault(); act.current.back(); }
      else if (key === 'h' && !e.repeat) { e.preventDefault(); act.current.hint(); }
      else if (key === 'r' && !e.repeat) { e.preventDefault(); act.current.restart(); }
    };
    window.addEventListener('keydown', onKey);

    // A tap takes a disc or puts it down; a finger that moves on carries the disc along. The area keeps the whole
    // gesture (touch-action: none), so it neither scrolls the page nor goes back in the browser.
    let from: { id: number; x: number; y: number; peg: Peg; had: boolean; carry: boolean } | null = null;
    const at = (e: PointerEvent) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * W, y: (e.clientY - b.top) / b.height * h }; };
    const down = (e: PointerEvent) => {
      if (from || (e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      const q = at(e), peg = pegAt(q.x), had = hand.current.sel >= 0; hand.current.at = -1;
      if (!had && !act.current.take(peg)) return;
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, peg, had, carry: false };
      try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    };
    const mv = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      if (!from.carry && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 10) return;
      if (!from.carry) { from.carry = true; if (from.had && hand.current.sel !== from.peg) act.current.take(from.peg); }
      if (hand.current.sel >= 0) hand.current.drag = at(e);
    };
    const up = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const f = from; from = null;
      const s = hand.current.sel;
      if (s < 0) return;
      if (e.type === 'pointercancel') { hand.current.sel = -1; hand.current.drag = null; act.current.put(s as Peg, s as Peg); return; }
      if (f.carry) act.current.put(s as Peg, pegAt(at(e).x));
      else if (f.had) act.current.put(s as Peg, f.peg);
    };
    const block = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', block, { passive: false }); el.addEventListener('touchmove', block, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect(); window.removeEventListener('keydown', onKey);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', block); el.removeEventListener('touchmove', block);
    };
  }, [!hud]);

  const focus = () => canvas.current?.focus();
  const status = !hud ? '' : done ? (hud.solved ? `The tower stands, in ${mmss(hud.secs)}. Your result is in the chat.` : 'You stopped here. Your result is in the chat.')
    : hud.solved ? '' : note || (hud.sel >= 0 ? 'Now tap the peg it goes to.' : hud.moves ? `${hud.home} of ${hud.n} discs are home.` : duel ? 'Build the whole tower on peg III.' : 'Move the tower to peg III.');
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal hanoi" onClick={(e) => e.stopPropagation()} data-hanoi={hud ? (hud.solved ? 'solved' : 'play') : ''} data-size={hud?.n ?? ''} data-moves={hud?.moves ?? ''} data-pegs={hud?.pegs ?? ''} data-sel={hud?.sel ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="hanoi" duel={!!duel} fameOpt={hud?.n} title={duel ? 'Hanoi challenge' : 'Tower of Hanoi'} about={<>{duel ? 'A challenge: the discs are scattered the same way for everyone in the chat, and the clock runs from your first disc. You have one try; your time goes into the chat, end-to-end encrypted. ' : ''}Bring the whole tower to peg III, on the right. One disc at a time, only the top one of a peg, and never onto a smaller disc. Tap a peg to take its disc and tap another to put it there, or drag it. On a computer the keys 1, 2 and 3 are the pegs, the arrow keys work too, Z takes a move back. {duel ? '' : 'A tower of 4 discs needs 15 moves, every disc more doubles that. Hint makes the best next move for you, but a game with hints gets no best time and no place in the hall of fame. Your games and best times stay on this device, so it works with no connection too.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="gstats hntop">
              {!duel && <div className="seg" role="group" aria-label="How many discs"><span className="small muted">Discs</span>{SIZES.map((n) => <button key={n} name={`hn-size-${n}`} className={n === hud.n ? 'on' : ''} aria-pressed={n === hud.n} aria-label={`${n} discs`} onClick={() => size(n)}>{n}</button>)}</div>}
              <div className="gstat"><span className="small muted">Time</span><b data-time>{mmss(hud.secs)}</b></div>
              <div className="gstat"><span className="small muted">Moves</span><b data-movecount>{hud.moves}{!duel && <i>/{least(hud.n)}</i>}</b></div>
              {!duel && <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best ? mmss(hud.best) : '–'}</b></div>}
            </div>
            <div className="garea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Tower of Hanoi, ${hud.n} discs. ${hud.pegs.split('|').map((p, i) => `Peg ${i + 1}: ${p ? [...p].join(' ') : 'empty'}`).join('. ')}. 1 is the smallest disc, each peg is read from the bottom.`} />
                {hud.solved && (
                  <div className="gover">
                    <b>The tower stands!</b>
                    <span>{`${mmss(hud.secs)}, ${hud.moves} moves`}{duel ? '' : hud.moves === least(hud.n) ? ', the fewest possible' : ` (${least(hud.n)} are enough)`}{hud.record ? '. Your best time!' : hud.hints ? '. With hints, so it does not count as a best time.' : ''}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <>
                      {hud.n < SIZES[SIZES.length - 1] && <button name="hn-next" onClick={() => size(hud.n + 1)}><Lbl d={G.play}>{hud.n + 1} discs</Lbl></button>}
                      <button name="hn-again" className={hud.n < SIZES[SIZES.length - 1] ? 'secondary' : ''} onClick={again}><Lbl d={G.again}>Play again</Lbl></button>
                    </>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-hnstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {ask ? <><span className="small">{ask.text}</span><button name="hn-ask-yes" className="danger" onClick={ask.go}>{ask.yes}</button><button name="hn-ask-no" className="secondary" onClick={() => { setAsk(null); focus(); }}>Keep playing</button></>
                : duel && done ? (hud.solved ? null : <button name="duel-close" onClick={onClose}>Back to the chat</button>) : <>
                  <button name="hn-undo" className="secondary" disabled={!hud.moves || hud.solved} onClick={() => { back(); focus(); }}><Lbl d={G.undo}>Undo</Lbl></button>
                  <button name="hn-restart" className="secondary" disabled={!hud.moves} onClick={restart}><Lbl d={G.again}>Start again</Lbl></button>
                  {!duel && <button name="hn-hint" className="secondary" disabled={hud.solved} onClick={() => { hint(); focus(); }}><Lbl d={I.info}>Hint</Lbl></button>}
                  {duel && <button name="duel-finish" className="secondary" onClick={() => setAsk({ text: 'Stop here? You have one try.', yes: 'Stop', go: end })}><Lbl d={G.flag}>Give up</Lbl></button>}
                  {onChallenge && <button name="hn-duel" className="secondary" onClick={() => onChallenge(String(hud.n))}><Lbl d={G.duel}>Challenge</Lbl></button>}
                </>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Hanoi = withRules('hanoi', HanoiGame);
