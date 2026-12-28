// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest } from '../lib/fame';
import { H, JOBS, JOB_NAME, JOB_SAYS, LEVELS, W, canTake, give, homeAll, loadPenguins, newGame, reachable, savePenguins, starsOf, step, won, type Game, type Happened, type Job, type Kept } from '../lib/games/penguins';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { Icon } from './icons';
import { readPal, type Pal } from './paint';
import { drawPenguins, type Puff } from './penguinsView';

/** One step of the world takes this long (ms), and with "Fast". */
const PACE = 300, QUICK = 110;
/** A press counts for the penguin nearest to it, up to this many cells away. */
const REACH = 1.25;

/** The signs of the jobs, our own, on a 24 grid. */
const SIGN: Record<Job, React.ReactNode> = {
  dig: <path d="M5 5l14 14M19 12v7h-7M5 5h6M5 5v6" />,
  bore: <path d="M3 12h15M13 7l5 5-5 5M21 5v14" />,
  stairs: <path d="M3 20h5v-5h5v-5h5V5h3" />,
  bridge: <path d="M2 9h20M5 9v4M10 9v4M15 9v4M20 9v4M2 9v10M22 9v10" />,
  stop: <><circle cx="12" cy="12" r="8.500" /><path d="M7.500 12h9" /></>,
  glide: <path d="M3 11a9 7 0 0 1 18 0zM3 11l9 9 9-9M12 11v9" />,
};
const FAST = <path d="M4 6l8 6-8 6zM13 6l8 6-8 6z" fill="currentColor" />;

interface Hud { level: number; state: 'intro' | 'play' | 'paused' | 'won' | 'lost'; home: number; out: number; lost: number; t: number; left: Record<Job, number>; best: number; top: number; all: number; record: boolean }

/**
 * Penguins, the puzzle for one player (rules and levels in lib/games/penguins.ts, the picture in ./penguinsView.ts).
 * The penguins walk by themselves; the player picks a job and presses a penguin, which then does it. A level is won
 * when enough of them are in the nest. The clock can be stopped at any time, and jobs can be given while it stands.
 */
function PenguinsGame({ onClose }: { onClose: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [fast, setFast] = useState(false);
  const [says, setSays] = useState('');
  const game = useRef<Game | null>(null);
  const kept = useRef<Kept | null>(null);
  const state = useRef<Hud['state']>('intro');
  const picked = useRef<Job | null>(null);
  const quick = useRef(false);
  const record = useRef(false);
  const puffs = useRef<Puff[]>([]);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // One write after the other, so that an older state can never land on top of a newer one.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => {
    const g = game.current, k = kept.current; if (!g || !k) return;
    setHud({ level: g.lv, state: state.current, home: g.saved, out: g.out, lost: g.lost, t: g.t, left: { ...g.left }, best: k.best[g.lv], top: reachable(k), all: homeAll(k), record: record.current });
  };
  const choose = (j: Job | null) => { picked.current = j; setJob(j); };
  const open = (lv: number) => {
    const k = kept.current; if (!k) return;
    game.current = newGame(lv); state.current = 'intro'; record.current = false; puffs.current = []; k.level = lv;
    choose(JOBS.find((j) => (LEVELS[lv].jobs[j] ?? 0) > 0) ?? null); setSays('');
    saving.current = saving.current.then(() => savePenguins(k)).catch(() => {});
    show();
  };
  const begin = () => { if (state.current !== 'intro') return; sfx('start'); state.current = 'play'; show(); canvas.current?.focus(); };
  const pause = () => { if (state.current === 'play') state.current = 'paused'; else if (state.current === 'paused') state.current = 'play'; else return; show(); };
  const speed = () => { quick.current = !quick.current; setFast(quick.current); };
  /** One step of the world, with its sounds and, at the end of the level, the result. */
  const tick = () => {
    const g = game.current, k = kept.current; if (!g || !k || g.over) return;
    const h: Happened = {}, now = performance.now();
    const was = g.pens.map((p) => p.end);
    step(g, h);
    g.pens.forEach((p, i) => { if (p.end && !was[i]) puffs.current.push({ x: p.x + 0.5, y: p.y + 1, at: now, kind: p.end === 1 ? 'home' : 'lost' }); });
    if (h.dug || h.laid) for (const p of g.pens) if (!p.end && p.doing !== 'walk' && p.doing !== 'stop') puffs.current.push({ x: p.x + 0.5, y: p.y + 0.9, at: now, kind: 'snow' });
    if (puffs.current.length > 40) puffs.current.splice(0, puffs.current.length - 40);
    if (h.over) {
      const ok = won(g);
      state.current = ok ? 'won' : 'lost';
      if (ok) {
        record.current = g.saved > k.best[g.lv];
        if (record.current) k.best[g.lv] = g.saved;
        saving.current = saving.current.then(() => savePenguins(k)).catch(() => {});
        fameBest('penguins', '', homeAll(k));
      }
      sfx(ok ? 'win' : 'over');
    } else if (h.home) sfx('score'); else if (h.lost) sfx('hurt'); else if (h.dug) sfx('slide'); else if (h.laid) sfx('place'); else if (h.hop) sfx('dot');
    show();
  };
  /** The job in the hand goes to this penguin. */
  const hand = (i: number) => {
    const g = game.current, j = picked.current; if (!g || !j) return false;
    if (!give(g, i, j)) return false;
    sfx('pick'); setSays('');
    if (!g.left[j]) choose(JOBS.find((x) => g.left[x] > 0) ?? null);
    show();
    return true;
  };

  useEffect(() => {
    let live = true;
    loadPenguins().then((k) => {
      if (!live) return;
      kept.current = k; fameBest('penguins', '', homeAll(k));
      if (import.meta.env.DEV) (window as unknown as { __penguins?: unknown }).__penguins = { game, tick, hand: (i: number, j: Job) => { choose(j); return hand(i); }, hold: () => { if (state.current === 'play') pause(); } };
      open(k.level);
    });
    return () => { live = false; };
  }, []);

  // The picture runs with the screen; the world takes its steps at an even pace while the clock runs.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, since = 0;
    let col: Pal = readPal(cv);
    const themed = new MutationObserver(() => { col = readPal(cv); });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => {
      const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * H / W);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    /** Where a press is, in cells. */
    const cellOf = (e: { clientX: number; clientY: number }) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * W, y: (e.clientY - b.top) / b.height * H }; };
    /** The penguin a press at (x, y) means: the nearest one that can take the job, else the nearest one at all. */
    const near = (x: number, y: number, f: number): { i: number; can: boolean } | undefined => {
      const g = game.current, j = picked.current; if (!g) return undefined;
      let best = -1, bd = REACH, bcan = false;
      g.pens.forEach((p, i) => {
        if (p.end) return;
        const d = Math.hypot(p.px + (p.x - p.px) * f + 0.5 - x, p.py + (p.y - p.py) * f + 0.5 - y), can = !!j && canTake(g, i, j);
        if (d > REACH) return;
        if ((can && !bcan) || (can === bcan && d < bd)) { best = i; bd = d; bcan = can; }
      });
      return best < 0 ? undefined : { i: best, can: bcan };
    };
    let over = -1, frac = 0;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      const dt = Math.min(100, last ? t - last : 0); last = t;
      const pace = quick.current ? QUICK : PACE;
      if (state.current === 'play' && document.visibilityState === 'visible') {
        since += dt;
        // At most a few steps a frame, so that a tab that slept does not jump ahead.
        for (let n = 0; since >= pace && n < 3 && state.current === 'play'; n++) { since -= pace; tick(); }
        if (since >= pace) since = 0;
      }
      frac = state.current === 'intro' ? 1 : Math.min(1, since / pace);
      c.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0);
      drawPenguins(c, g, col, t, frac, puffs.current, over);
    };
    const down = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      const g = game.current; if (!g || (state.current !== 'play' && state.current !== 'paused')) return;
      const at = cellOf(e), hit = near(at.x, at.y, frac);
      if (!picked.current) { sfx('nope'); setSays('Pick a job below first, then press a penguin.'); return; }
      if (!hit) return;
      if (!hand(hit.i)) { sfx('nope'); setSays(picked.current === 'glide' ? 'Its wings are open already.' : 'This penguin cannot take that job right now.'); }
    };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; const at = cellOf(e), hit = picked.current ? near(at.x, at.y, frac) : undefined; over = hit ? hit.i : -1; };
    const out = () => { over = -1; };
    const block = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const key = keyOf(e), g = game.current; if (!g) return;
      if (/^[1-6]$/.test(key)) { const j = JOBS.filter((x) => (LEVELS[g.lv].jobs[x] ?? 0) > 0)[Number(key) - 1]; if (j && g.left[j] > 0) { e.preventDefault(); choose(j); } return; }
      if (key === ' ' || key === 'p') { if (t?.closest?.('button')) return; e.preventDefault(); if (state.current === 'intro') begin(); else pause(); }
      else if (key === 'f' && !e.repeat) { e.preventDefault(); speed(); }
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerleave', out);
    el.addEventListener('touchstart', block, { passive: false }); el.addEventListener('touchmove', block, { passive: false });
    window.addEventListener('keydown', onDown);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', out);
      el.removeEventListener('touchstart', block); el.removeEventListener('touchmove', block);
      window.removeEventListener('keydown', onDown);
    };
  }, [!hud]);

  const L = hud ? LEVELS[hud.level] : null;
  const ended = hud?.state === 'won' || hud?.state === 'lost';
  const stars = hud && L ? starsOf(hud.level, hud.home) : 0;
  const next = hud && hud.level + 1 < LEVELS.length ? hud.level + 1 : -1;
  const status = !hud || !L ? '' : says ? says
    : hud.state === 'intro' ? L.hint
    : hud.state === 'won' ? `${hud.home} of ${L.total} penguins are home.${hud.record ? ' Your best here!' : ''}`
    : hud.state === 'lost' ? `Only ${hud.home} came home; ${L.need} are needed. Try again.`
    : hud.state === 'paused' ? 'The clock stands. You can still give jobs.'
    : job ? `${JOB_NAME[job]}: ${JOB_SAYS[job].toLowerCase()}. Press a penguin.` : 'No jobs left. Watch them go.';
  const jobs = L ? JOBS.filter((j) => (L.jobs[j] ?? 0) > 0) : [];
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal penguins" onClick={(e) => e.stopPropagation()} data-penguins={hud ? (ended ? 'over' : hud.state) : ''} data-end={ended ? hud!.state : undefined} data-level={hud ? hud.level + 1 : ''} data-home={hud?.home ?? ''} data-out={hud?.out ?? ''} data-lost={hud?.lost ?? ''} data-t={hud?.t ?? ''} data-job={job ?? ''}>
        <GameHead game="penguins" fameOpt="" title="Penguins" about={<>A line of penguins hops out of a hole in the ice and waddles on, each one straight ahead; a wall turns them round, and a fall of more than three blocks is too deep for them. Pick a job and press a penguin: it digs a slope down, bores through snow, piles up steps, lays a bridge, stops the others, or opens its wings for a long fall. Rock cannot be dug. Bring enough of them to the nest with the flag. There are {LEVELS.length} levels; the clock can be stopped at any time, and jobs can be given while it stands. Your levels and best results are kept on your devices, end-to-end encrypted.</>} onClose={onClose} />
        <div className="body">
          {hud && L && <>
            <div className="pgtop gstats">
              <div className="gstat pglevel"><span className="small muted">Level</span><span className="crpick">
                <button type="button" name="pg-prev" aria-label="The level before" disabled={hud.level <= 0} onClick={() => open(hud.level - 1)}><Icon d={<path d="M14.500 6 8.500 12l6 6" />} size={18} stroke={2.4} /></button>
                <b data-level>{hud.level + 1}<i>/{LEVELS.length}</i></b>
                <button type="button" name="pg-next-level" aria-label="The level after" disabled={hud.level >= hud.top} onClick={() => open(hud.level + 1)}><Icon d={<path d="M9.500 6l6 6-6 6" />} size={18} stroke={2.4} /></button>
              </span></div>
              <div className="gstat"><span className="small muted">Home</span><b data-home>{hud.home}<i>/{L.need}</i></b></div>
              <div className="gstat"><span className="small muted">Out</span><b data-out>{hud.out}<i>/{L.total}</i></b></div>
              <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best || '–'}</b></div>
            </div>
            <div className="pgarea garea" ref={area}>
              <div className="pgfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Penguins, level ${hud.level + 1}, ${L.name}. ${hud.home} of ${L.total} penguins are in the nest, ${L.need} are needed.`} />
                {hud.state === 'intro' && (
                  <div className="pgcard">
                    <b>{hud.level + 1}. {L.name}</b>
                    <span>Bring {L.need} of {L.total} penguins to the nest.</span>
                    <button name="pg-go" onClick={begin}><Lbl d={G.play}>Start</Lbl></button>
                  </div>
                )}
                {ended && (
                  <div className="pgover gover">
                    <b>{hud.state === 'won' ? (next < 0 ? 'The last level is done!' : 'Level done!') : 'Not enough came home'}</b>
                    {hud.state === 'won' && <span className="pgstars" role="img" aria-label={`${stars} of 3 stars`} data-stars={stars}>{[1, 2, 3].map((n) => <i key={n} className={n <= stars ? 'on' : ''} />)}</span>}
                    <span>{hud.home} of {L.total} home{hud.state === 'won' ? (hud.record ? '. Your best!' : '') : `, ${L.need} needed`}</span>
                    {hud.state === 'won' && next >= 0
                      ? <button name="pg-next" onClick={() => open(next)}><Lbl d={G.play}>Next level</Lbl></button>
                      : <button name="pg-again" onClick={() => open(hud.level)}><Lbl d={G.again}>{hud.state === 'won' ? 'Play it again' : 'Try again'}</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="pgjobs" role="group" aria-label="Jobs">
              {jobs.map((j, n) => (
                <button key={j} type="button" name={`pg-job-${j}`} className={job === j ? 'on' : ''} aria-pressed={job === j} disabled={!hud.left[j] || ended} title={`${JOB_SAYS[j]} (key ${n + 1})`} onClick={() => { choose(j); setSays(''); canvas.current?.focus(); }}>
                  <Icon d={SIGN[j]} size={22} stroke={2.1} /><span>{JOB_NAME[j]}</span><b data-left={hud.left[j]}>{hud.left[j]}</b>
                </button>
              ))}
            </div>
            <div className="gstatus" data-pgstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              <button name="pg-pause" className="secondary" disabled={hud.state !== 'play' && hud.state !== 'paused'} onClick={() => { pause(); canvas.current?.focus(); }}><Lbl d={hud.state === 'paused' ? G.play : G.pause}>{hud.state === 'paused' ? 'Go on' : 'Pause'}</Lbl></button>
              <button name="pg-fast" className={`secondary${fast ? ' on' : ''}`} aria-pressed={fast} onClick={() => { speed(); canvas.current?.focus(); }}><Lbl d={FAST}>Fast</Lbl></button>
              <button name="pg-again" className="secondary" disabled={hud.state === 'intro' || ended} onClick={() => open(hud.level)}><Lbl d={G.again}>Start again</Lbl></button>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Penguins = withRules('penguins', PenguinsGame);
