// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { GOAL, SIZES, canMove, loadDoubles, newBoard, play, saveDoubles, type Board, type Dir, type DoublesState, type Size } from '../lib/games/doubles';
import { I, Icon } from './icons';

const KEYS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
/** A finger or the mouse must travel this far (px) before it counts as a swipe. */
const SWIPE = 24;

/**
 * Doubles, the game for one player (rules and storage in lib/games/doubles.ts). Swipe on the board or use the
 * arrow keys. Nothing leaves the device, so it also works with no connection.
 */
export function Doubles({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<DoublesState | null>(null);
  const [undo, setUndo] = useState<Board | null>(null);
  const [ask, setAsk] = useState(false);
  const ref = useRef<DoublesState | null>(null);
  const undoRef = useRef<Board | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const put = (next: DoublesState, back: Board | null) => {
    ref.current = next; undoRef.current = back;
    setSt(next); setUndo(back); setAsk(false);
    // One write after the other, so that an older state can never land on top of a newer one.
    saving.current = saving.current.then(() => saveDoubles(next)).catch(() => {});
  };
  useEffect(() => {
    let live = true;
    loadDoubles().then((s) => {
      if (!live) return;
      if (!s.boards[s.size]) s.boards[s.size] = newBoard(s.size);
      ref.current = s; setSt(s);
    });
    return () => { live = false; };
  }, []);

  const move = (dir: Dir) => {
    const s = ref.current; if (!s) return;
    const b = s.boards[s.size]!, nb = play(b, dir);
    if (!nb) return;
    put({ ...s, boards: { ...s.boards, [s.size]: nb }, best: { ...s.best, [s.size]: Math.max(s.best[s.size], nb.score) } }, b);
  };
  const fresh = () => { const s = ref.current; if (s) put({ ...s, boards: { ...s.boards, [s.size]: newBoard(s.size) } }, null); };
  const back = () => { const s = ref.current, u = undoRef.current; if (s && u) put({ ...s, boards: { ...s.boards, [s.size]: { ...u, tiles: u.tiles.filter((t) => !t.gone).map(({ id, v, p }) => ({ id, v, p })) } } }, null); };
  const resize = (n: Size) => { const s = ref.current; if (s && s.size !== n) put({ ...s, size: n, boards: { ...s.boards, [n]: s.boards[n] ?? newBoard(n) } }, null); };

  // Arrow keys (and W A S D) on a computer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const dir = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!dir) return;
      e.preventDefault();
      move(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Swipes. The play area takes the whole gesture for itself (CSS touch-action: none, and the touch events are
  // cancelled here), so a swipe neither scrolls the page nor starts the browser's own "back" gesture.
  useEffect(() => {
    const el = area.current; if (!el) return;
    let from: { id: number; x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
    const go = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      from = null; // one move per swipe
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    };
    const up = (e: PointerEvent) => { if (from?.id === e.pointerId) from = null; };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', go);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', go);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!st]);

  const b = st?.boards[st.size];
  const over = !!b && !canMove(b);
  const status = !b ? '' : over ? 'No moves left.' : b.goal ? `You made ${GOAL}. Keep going!` : 'Swipe or use the arrow keys. Equal tiles join.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal doubles" onClick={(e) => e.stopPropagation()} data-doubles={st?.size ?? ''} data-over={over ? '1' : '0'}>
        <header><b>Doubles</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {st && b && <>
            <div className="dbltop">
              <div className="dblnum"><span className="small muted">Score</span><b data-score>{b.score}</b></div>
              <div className="dblnum"><span className="small muted">Best</span><b data-best>{st.best[st.size]}</b></div>
              <span className="grow" />
              <div className="seg" role="radiogroup" aria-label="Board size">
                {SIZES.map((n) => <button key={n} type="button" role="radio" aria-checked={st.size === n} name={`size-${n}`} className={st.size === n ? 'on' : ''} onClick={() => resize(n)}>{n}×{n}</button>)}
              </div>
            </div>
            <div className="dblarea" ref={area}>
              <div className="dblboard" style={{ '--n': b.n } as React.CSSProperties} role="img" aria-label={`Board ${b.n} by ${b.n}. Highest tile ${Math.max(...b.tiles.map((t) => t.v))}.`}>
                {Array.from({ length: b.n * b.n }, (_, i) => <span key={`c${i}`} className="dblcell" style={{ '--x': i % b.n, '--y': Math.floor(i / b.n) } as React.CSSProperties}><i /></span>)}
                {b.tiles.map((t) => (
                  <span key={t.id} className={`dbltile${t.gone ? ' gone' : ''}${t.born ? ` ${t.born}` : ''}`} data-v={t.gone ? undefined : t.v} data-p={t.gone ? undefined : t.p} data-lv={Math.min(12, Math.log2(t.v))} data-len={String(t.v).length} style={{ '--x': t.p % b.n, '--y': Math.floor(t.p / b.n) } as React.CSSProperties}><i>{t.v}</i></span>
                ))}
                {over && (
                  <div className="dblover">
                    <b>No moves left</b>
                    <span>Score {b.score}</span>
                    <button name="dbl-again" onClick={fresh}>New game</button>
                  </div>
                )}
              </div>
            </div>
            <div className="small muted" data-dblstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {ask
                ? <><span className="small">Start over? This game is lost.</span><button name="dbl-new-yes" className="danger" onClick={fresh}>Start over</button><button name="dbl-new-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></>
                : <><button name="dbl-new" className="secondary" onClick={() => (b.score > 0 && !over ? setAsk(true) : fresh())}>New game</button><button name="dbl-undo" className="secondary" disabled={!undo} onClick={back}>Undo</button></>}
            </div>
            <p className="small muted">For one player. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</p>
          </>}
        </div>
      </div>
    </div>
  );
}
