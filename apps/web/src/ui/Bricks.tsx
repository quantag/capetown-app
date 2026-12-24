// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { BH, BW, COLS, CRACKED, DROP, H, HARD, MAX_LIVES, PH, PRIZE, PY, R, SHOT_H, SOLID, TOP, W, barWidth, gameFrom, launch, loadBricks, newGame, run, saveBricks, setBar, type Bonus, type Game, type Happened } from '../lib/games/bricks';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { alpha, darker, ground, halo, mix, readPal, type Pal } from './paint';
import { INK, blink, eye, mouth, toonBall, toonBox } from './cast';

/** Our own brick colours, one per kind of plain brick. They are mid tones, so they show on a dark and on a light field. */
const COLOURS = ['#2fa89a', '#3d8fd9', '#7d6be0', '#d15a9a', '#dc7330', '#bd8e16'];
const BONUS: Record<Bonus, { sign: string; name: string; colour: string }> = {
  wide: { sign: '↔', name: 'Wider bar', colour: '#3d8fd9' },
  multi: { sign: '×3', name: 'Three balls', colour: '#7d6be0' },
  slow: { sign: '½', name: 'Slower ball', colour: '#2fa89a' },
  life: { sign: '+1', name: 'One more life', colour: '#d15a9a' },
  gun: { sign: '▲▲', name: 'The bar shoots', colour: '#e5484d' },
};
/** How fast the arrow keys move the bar, in field units a second. */
const KEY_SPEED = 340;
interface Hud { score: number; best: number; level: number; lives: number; phase: Game['phase']; paused: boolean; note: string }

/**
 * Bricks, the game for one player (rules, levels and storage in lib/games/bricks.ts). The bar follows a finger,
 * the mouse or the arrow keys. Nothing leaves the device, so it also works with no connection.
 *
 * As a challenge (`duel`): a game from level 1 with three lives; the first angle of the ball and the bonuses come
 * from the challenge's seed. The score at the end is the result.
 */
export function Bricks({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(false);
  const note = useRef('');
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') { g.phase = 'over'; g.balls = []; g.drops = []; } setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    if (!duel) fameBest('bricks', '', best.current);
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.level === g.level && h.lives === g.lives && h.phase === g.phase && h.paused === paused.current && h.note === note.current
      ? h : { score: g.score, best: best.current, level: g.level, lives: g.lives, phase: g.phase, paused: paused.current, note: note.current }));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over') duel.save({ level: g.level, score: g.score, lives: g.lives, cells: [...g.cells], n: rng.current?.n ?? 0 }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveBricks(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) keep(); show(); };
  const go = () => { const g = game.current; if (!g) return; if (paused.current) pause(false); else if (g.phase === 'ready') { note.current = ''; launch(g, rnd); sfx('start'); show(); } };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    if (duel) {
      const sv = duel.saved as { level?: unknown; score?: unknown; lives?: unknown; cells?: unknown; n?: unknown } | undefined;
      const old = gameFrom(sv);
      rng.current = seeded(duel.seed, old ? Number(sv?.n) : 0);
      game.current = old ?? newGame();
      if (import.meta.env.DEV) (window as unknown as { __bricks?: unknown }).__bricks = game;
      show();
      return () => { keep(); };
    }
    loadBricks().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); if (import.meta.env.DEV) (window as unknown as { __bricks?: unknown }).__bricks = game; show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    const keys = new Set<string>();
    let raf = 0, last = 0, carry = 0;
    let col: Pal = readPal(cv);
    const readColours = () => { col = readPal(cv); };
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * H / W); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    // The ball leaves a short trail; the last places it was at are kept here, per ball.
    const trail = new Map<object, number[]>();
    const draw = (g: Game) => {
      const k = cv.width / W;
      c.setTransform(k, 0, 0, k, 0, 0);
      ground(c, W, H, col, BW / 2);
      const ink = INK(col), clock = performance.now() / 1000, b0 = g.balls[0];
      // Where a thing at (x, y) looks: at the first ball.
      const at = (x: number, y: number): [number, number] => { if (!b0) return [0, 0]; const dx = b0.x - x, dy = b0.y - y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; };
      for (let i = 0; i < g.cells.length; i++) {
        const v = g.cells[i]; if (!v) continue;
        const x = (i % COLS) * BW + 1.5, y = TOP + Math.floor(i / COLS) * BH + 1.5, w = BW - 3, h = BH - 3;
        c.beginPath(); c.roundRect(x + 0.5, y + 2, w, h, 4); c.fillStyle = 'rgba(0,0,0,.28)'; c.fill();
        if (v === SOLID) {
          toonBox(c, x, y, w, h, 2.5, mix(col.muted, col.bg, 0.15), ink, 1.1); c.strokeStyle = alpha(col.bg, 0.55); c.lineWidth = 1.2;
          c.beginPath(); for (let d = 6; d < w; d += 7) { c.moveTo(x + d, y + 2.5); c.lineTo(x + d - 4, y + h - 2.5); } c.stroke();
        } else if (v === HARD || v === CRACKED) {
          toonBox(c, x, y, w, h, 4, '#6f8196', ink, 1.1);
          // A hard brick frowns; cracked, it is worried.
          { const [lx, ly] = at(x + 9, y + h / 2); eye(c, x + 6.4, y + h * 0.48, 2.3, lx, ly); eye(c, x + 11.6, y + h * 0.48, 2.3, lx, ly); if (v === HARD) { c.strokeStyle = ink; c.lineWidth = 1.1; c.beginPath(); c.moveTo(x + 3.8, y + 2.2); c.lineTo(x + 8, y + 4); c.moveTo(x + 14.2, y + 2.2); c.lineTo(x + 10, y + 4); c.stroke(); } }
          if (v === CRACKED) { c.strokeStyle = alpha(col.bg, 0.9); c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + w * 0.3, y); c.lineTo(x + w * 0.45, y + h * 0.55); c.lineTo(x + w * 0.38, y + h * 0.6); c.lineTo(x + w * 0.6, y + h); c.stroke(); }
        } else if (v === PRIZE) {
          // A prize brick: red, with a white rim and two shots drawn on it.
          halo(c, x + w / 2, y + h / 2, w * 0.8, BONUS.gun.colour, 0.35);
          toonBox(c, x, y, w, h, 4, BONUS.gun.colour, ink, 1.1); c.beginPath(); c.roundRect(x + 1.6, y + 1.6, w - 3.2, h - 3.2, 3); c.strokeStyle = '#fff'; c.lineWidth = 1; c.stroke();
          c.fillStyle = '#fff'; for (const dx of [-5, 5]) { c.beginPath(); c.moveTo(x + w / 2 + dx, y + 2.6); c.lineTo(x + w / 2 + dx + 3.2, y + h - 2.6); c.lineTo(x + w / 2 + dx - 3.2, y + h - 2.6); c.closePath(); c.fill(); }
        } else {
          // An ordinary brick: a sleepy fellow that wakes when the ball is near.
          toonBox(c, x, y, w, h, 4, col.dark ? COLOURS[v - 1] : darker(COLOURS[v - 1], 0.12), ink, 1.1);
          const near = !!b0 && Math.hypot(b0.x - (x + w / 2), b0.y - (y + h / 2)) < 70, [lx, ly] = at(x + 9, y + h / 2);
          eye(c, x + 6.4, y + h * 0.5, 2.3, lx, ly, !near || blink(clock, i)); eye(c, x + 11.6, y + h * 0.5, 2.3, lx, ly, !near || blink(clock, i));
        }
      }
      c.font = '800 8.5px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const d of g.drops) {
        halo(c, d.x, d.y, DROP.w * 0.9, BONUS[d.kind].colour, 0.4);
        toonBox(c, d.x - DROP.w / 2, d.y - DROP.h / 2, DROP.w, DROP.h, DROP.h / 2, BONUS[d.kind].colour, ink, 1);
        c.fillStyle = '#fff'; c.fillText(BONUS[d.kind].sign, d.x, d.y + 0.5);
      }
      for (const sh of g.shots) { c.beginPath(); c.roundRect(sh.x - 1.4, sh.y, 2.8, SHOT_H, 1.4); c.fillStyle = BONUS.gun.colour; c.fill(); c.beginPath(); c.roundRect(sh.x - 0.6, sh.y + 0.8, 1.2, SHOT_H - 3, 0.6); c.fillStyle = '#fff'; c.fill(); }
      const pw = barWidth(g);
      // The guns at the two ends of the bar; they blink in the last two seconds.
      if (g.gun > 0 && (g.gun > 2 || Math.floor(g.gun * 6) % 2 === 0)) for (const side of [-1, 1]) toonBox(c, g.px + side * (pw / 2 - 6) - 2.5, PY - 5, 5, 8, 1.5, BONUS.gun.colour, ink, 0.9);
      halo(c, g.px, PY + PH / 2, pw * 0.7, col.game, col.dark ? 0.3 : 0.18);
      c.beginPath(); c.roundRect(g.px - pw / 2 + 0.5, PY + 2.5, pw, PH, PH / 2); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
      toonBox(c, g.px - pw / 2, PY, pw, PH, PH / 2, col.accent, ink, 1.2);
      // The bar is a fellow too: two eyes that follow the ball, a little above its back.
      { const [lx, ly] = at(g.px, PY); for (const side of [-1, 1]) eye(c, g.px + side * 11, PY + 1.2, 3.6, lx, ly, blink(clock, 5)); }
      const seen = new Set<object>(g.balls);
      for (const key of trail.keys()) if (!seen.has(key)) trail.delete(key);
      for (const b of g.balls) {
        let t = trail.get(b); if (!t) { t = []; trail.set(b, t); }
        if (g.phase === 'play' && !paused.current) { t.push(b.x, b.y); if (t.length > 16) t.splice(0, 2); } else t.length = 0;
        for (let i = 0; i + 1 < t.length; i += 2) { c.beginPath(); c.arc(t[i], t[i + 1], R * (0.35 + 0.6 * i / t.length), 0, Math.PI * 2); c.fillStyle = alpha(col.text, 0.05 + 0.2 * i / t.length); c.fill(); }
        halo(c, b.x, b.y, R * 3.2, col.text, col.dark ? 0.28 : 0.12);
        // The ball: a round fellow who looks where he flies and shouts on the way up.
        toonBall(c, b.x, b.y, R + 0.6, col.text, col.dark ? ink : INK(col), 1);
        { const sp = Math.hypot(b.vx, b.vy) || 1, lx = b.vx / sp, ly = b.vy / sp; eye(c, b.x - 2.4 + lx * 0.5, b.y - 1.6 + ly * 0.5, 1.5, lx, ly); eye(c, b.x + 2.4 + lx * 0.5, b.y - 1.6 + ly * 0.5, 1.5, lx, ly); mouth(c, b.x + lx * 0.6, b.y + 2.9, 2.6, ly < 0 ? 'oh' : 'smile'); }
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the ball jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current) {
        const dir = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
        if (dir && g.phase !== 'over') setBar(g, g.px + dir * KEY_SPEED * dt);
        if (g.phase === 'play') {
          const what: Happened = { broke: 0, lost: false, cleared: false, over: false };
          carry = run(g, carry + dt, rnd, what);
          if (what.over && !duel) fameDone('bricks', '', g.score);
        if (what.over) sfx('over'); else if (what.lost) sfx('hurt'); else if (what.cleared) sfx('level'); else if (what.caught) sfx(what.caught === 'life' ? 'life' : 'star'); else if (what.broke) sfx('brick'); else if (what.shot) sfx('shoot'); else if (what.bar) sfx('bounce'); else if (what.knock || what.wall) sfx('wall');
          if (what.caught) note.current = BONUS[what.caught].name;
          if (what.lost) note.current = '';
          if (what.cleared) note.current = `Level ${g.level - 1} done`;
          if (what.lost || what.cleared) keep();
          if (what.over) end();
          if (what.broke || what.lost || what.cleared || what.caught) show();
        } else carry = 0;
      }
      draw(g);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows (or A and D) move the bar, Space starts the ball and pauses.
    const name = (e: KeyboardEvent) => ({ ArrowLeft: 'left', ArrowRight: 'right', a: 'left', d: 'right' } as Record<string, string>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = name(e);
      if (k) { keys.add(k); e.preventDefault(); return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      const g = game.current; if (!g) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp') { e.preventDefault(); if (g.phase === 'play' && !paused.current) pause(true); else go(); }
      else if (keyOf(e) === 'p') pause(!paused.current);
    };
    const onUp = (e: KeyboardEvent) => { const k = name(e); if (k) keys.delete(k); };
    const away = () => { keys.clear(); pause(true); };
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse: the bar goes where the pointer is. The play area takes the whole gesture for itself
    // (CSS touch-action: none, and the touch events are cancelled here), so it neither scrolls the page nor
    // starts the browser's own "back" gesture. Letting go (or a click) starts the ball.
    const place = (e: PointerEvent) => { const g = game.current; if (!g || paused.current || g.phase === 'over') return; const r = cv.getBoundingClientRect(); if (r.width) setBar(g, (e.clientX - r.left) * W / r.width); };
    let held: number | null = null;
    const down = (e: PointerEvent) => { if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return; held = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } place(e); };
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse' || held === e.pointerId) place(e); };
    const up = (e: PointerEvent) => { if (held !== e.pointerId) return; held = null; if (e.type === 'pointerup') go(); };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'No life left.' : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Tap, click or press Space to start the ball.' : 'Move the bar with your finger, the mouse or the arrow keys.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal bricks" onClick={(e) => e.stopPropagation()} data-bricks={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="bricks" duel={!!duel} title={duel ? 'Bricks challenge' : 'Bricks'} about={<>{duel ? 'A challenge: everyone in the chat plays from level 1 with three lives and the same bonuses. You have one try; your score goes into the chat, end-to-end encrypted.' : 'Some bricks drop a bonus: catch it with the bar. A red prize brick always drops the gun: for a few seconds the bar shoots at the bricks by itself. The game and your best score stay on this device; nothing is sent, so it works with no connection too. With "Challenge" your friends play the same game and the chat ranks the scores.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="brktop gstats">
              <div className="brknum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="brknum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="brknum gstat"><span className="small muted">Level</span><b data-level>{hud.level}</b></div>
              <span className="grow" />
              <div className="brklives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="brkarea garea" ref={area}>
              <div className="brkfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Bricks, level ${hud.level}. Score ${hud.score}.`} />
                {hud.note && !over && <div className="brknote gnote" data-brknote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="brkhint ghint">{hud.paused ? 'Paused. Tap to go on' : `Level ${hud.level}. Tap to start`}</div>}
                {over && (
                  <div className="brkover gover">
                    <b>{done && hud.lives > 0 ? 'Finished' : 'Game over'}</b>
                    <span>Score {hud.score}, level {hud.level}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="brk-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-brkstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="brk-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="brk-new-yes" className="danger" onClick={fresh}>Start over</button><button name="brk-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="brk-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="brk-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="brk-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
