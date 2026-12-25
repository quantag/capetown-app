// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import type { DuelRun } from '../lib/games/duel';
import { keyOf } from '../lib/games/keys';
import { CROSS, H, MODES, SWITCH, TUNING, W, at, danger, gameFrom, holdTrain, isMode, keptOf, lay, loadTrains, newGame, nothing, planOf, railOf, run, saveTrains, scoreOf, switchOf, throwAt, type Did, type Game, type Kept, type KeptGame, type Mode, type Tool } from '../lib/games/trains';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { TOWNS, TrainsView, arrow, piece, type Show } from './trainsView';

interface Hud { mode: Mode; time: number; best: number; home: number; hearts: number; phase: Game['phase']; paused: boolean; fresh: boolean; build: number; note: string; turned: boolean }
/** The tray, as the pieces are seen: along, across, the four bends, a crossing, a switch, and the one that takes away. */
const TRAY: { name: string; label: string; sides?: [number, number]; tool?: Tool }[] = [
  { name: 'tr-h', label: 'Straight, left to right', sides: [1, 3] }, { name: 'tr-v', label: 'Straight, up and down', sides: [0, 2] },
  { name: 'tr-es', label: 'Bend, right and down', sides: [1, 2] }, { name: 'tr-sw', label: 'Bend, left and down', sides: [2, 3] },
  { name: 'tr-ne', label: 'Bend, right and up', sides: [0, 1] }, { name: 'tr-nw', label: 'Bend, left and up', sides: [3, 0] },
  { name: 'tr-cross', label: 'Crossing', tool: CROSS }, { name: 'tr-switch', label: 'Switch', tool: SWITCH }, { name: 'tr-remove', label: 'Take away', tool: 0 },
];
const REMOVE = TRAY.length - 1, POINTS = TRAY.length - 2;
/** The piece of the rules behind a place in the tray: turned land swaps north with west and east with south. */
const toolOf = (i: number, turned: boolean): Tool => { const t = TRAY[i]; return t.sides ? (turned ? railOf(3 - t.sides[0], 3 - t.sides[1]) : railOf(t.sides[0], t.sides[1])) as Tool : t.tool!; };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const NO: Partial<Record<Did, string>> = { land: 'Nothing can be built here', water: 'Only straight rails cross the river', busy: 'A train is standing here' };
const fullSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

function Piece({ i }: { i: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d'); if (!c) return;
    c.setTransform(96, 0, 0, 96, 0, 0); c.clearRect(0, 0, 1, 1);
    const code = i === POINTS ? switchOf(3, 1, 2) : toolOf(i, false);
    piece(c, 0, 0, code, false); if (i === POINTS) arrow(c, 0, 0, code, false, 0, true);
  }, [i]);
  return <canvas ref={ref} width={96} height={96} aria-hidden="true" />;
}

/**
 * Trains, the railway game for one player (rules and storage in lib/games/trains.ts, the picture in ui/trainsView.ts).
 * A piece is picked in the tray and put on a square with a tap; a tap on a switch throws it, a tap on a train stops it
 * for a while. Nothing leaves the device, so it also works with no connection.
 */
function TrainsGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (mode: Mode) => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const [tool, setTool] = useState(0);
  const [plan, setPlan] = useState(true);
  const [done, setDone] = useState(false);
  const game = useRef<Game | null>(null);
  const kept = useRef<Kept>({ mode: 'easy', best: { easy: 0, medium: 0, hard: 0 }, games: {} });
  const paused = useRef(true), sent = useRef(false), turned = useRef(false);
  const picked = useRef(0), planned = useRef(true); picked.current = tool; planned.current = plan;
  const note = useRef(''), noteAt = useRef(0);
  const cursor = useRef<{ x: number; y: number } | undefined>(undefined), hover = useRef<{ x: number; y: number } | undefined>(undefined);
  /** The switch laid last and when: right after that another tap turns it, later a tap throws it. */
  const newest = useRef({ i: -1, at: 0 });
  const view = useRef<TrainsView | null>(null);
  const area = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => {
    const g = game.current; if (!g) return;
    const time = scoreOf(g);
    if (duel && !sent.current) duel.live?.(time);
    const best = kept.current.best; best[g.mode] = Math.max(best[g.mode], time);
    const n: Hud = { mode: g.mode, time, best: best[g.mode], home: g.home, hearts: g.hearts, phase: g.phase, paused: paused.current, fresh: g.time <= -TUNING[g.mode].build, build: g.time < 0 ? Math.ceil(-g.time) : 0, note: note.current, turned: turned.current };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: scoreOf(g) }); show(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current; if (!g) return;
    if (duel) { if (!sent.current && g.phase === 'play') duel.save(keptOf(g)); return; }
    const k = kept.current; k.mode = g.mode; k.games[g.mode] = g;
    saving.current = saving.current.then(() => saveTrains(k)).catch(() => {});
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); show(); };
  const pause = (on: boolean) => {
    const g = game.current; if (!g || paused.current === on || g.phase !== 'play') return;
    paused.current = on;
    if (on) keep(); else { note.current = ''; if (g.time <= -TUNING[g.mode].build) sfx('start'); }
    show();
  };
  const begin = (m: Mode, go: boolean) => { game.current = newGame(m, fullSeed()); paused.current = !go; note.current = ''; cursor.current = undefined; newest.current = { i: -1, at: 0 }; setAsk(false); if (go) sfx('start'); setPlan(m === 'easy'); setTool(0); show(); keep(); canvas.current?.focus(); };
  /** Each level has its own running game: the one left here waits. */
  const change = (m: Mode) => {
    const g = game.current; if (!g || g.mode === m) return;
    paused.current = true; keep(); const old = kept.current.games[m];
    if (old?.phase !== 'play') { begin(m, false); return; }
    game.current = old; note.current = ''; cursor.current = undefined; setAsk(false); setPlan(m === 'easy'); show(); keep(); canvas.current?.focus();
  };
  const choose = (i: number) => { setTool(i); picked.current = i; sfx('tap'); pause(false); };
  /** The first trains leave now, for somebody who is ready before the time is up. */
  const leave = () => { const g = game.current; if (!g || g.time >= 0) return; pause(false); g.time = Math.max(g.time, -0.02); show(); canvas.current?.focus(); };

  /** A tap on a square: a switch is thrown, anywhere else the picked piece is laid. `drag`: the finger came from another square. */
  const act = (x: number, y: number, drag = false) => {
    const g = game.current; if (!g || g.phase !== 'play' || x < 0 || y < 0 || x >= W || y >= H) return;
    const i = at(x, y), t = toolOf(picked.current, turned.current), recent = newest.current.i === i && performance.now() - newest.current.at < 5000;
    if (drag && (picked.current > 1 || g.track[i])) return;
    if (g.track[i] >= SWITCH && t !== 0 && !(t === SWITCH && recent)) { if (throwAt(g, x, y)) sfx('flip'); else { sfx('nope'); say('A train is on this switch'); } show(); return; }
    const did = lay(g, x, y, t);
    if (did === 'laid') sfx('place'); else if (did === 'turned') sfx('turn'); else if (did === 'gone') sfx('undo');
    else if (!drag && NO[did]) { sfx('nope'); say(NO[did]!); }
    if (t === SWITCH && (did === 'laid' || did === 'turned')) { newest.current = { i, at: performance.now() }; if (did === 'laid') say('Tap it again now to turn it'); }
  };
  const stopTrain = (id: number) => { const g = game.current; if (!g) return; const d = holdTrain(g, id); if (d) sfx(d === 'stop' ? 'pick' : 'move'); };

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __trains?: unknown }).__trains = game; };
    if (duel) {
      const mode: Mode = isMode(duel.opt) ? duel.opt : 'easy', old = gameFrom(duel.saved as Partial<KeptGame> | undefined);
      game.current = old?.mode === mode && old.seed === duel.seed ? old : newGame(mode, duel.seed);
      setPlan(mode === 'easy'); hook(); show();
      return () => { keep(); };
    }
    loadTrains().then((k) => { if (!live) return; kept.current = k; game.current = k.games[k.mode] ?? newGame(k.mode, fullSeed()); setPlan(k.mode === 'easy'); hook(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, carry = 0, seen: Game | null = null, look = 0, stored = 0, warned = false;
    const v = view.current = new TrainsView(), what: Show = { danger: new Set() };
    const fit = () => { const dpr = Math.min(2.5, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } if (turned.current !== h > w) { turned.current = h > w; show(); } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the game jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (g !== seen) { seen = g; carry = 0; warned = false; what.danger = new Set(); v.clear(); }
      const moving = !paused.current && g.phase === 'play';
      if (moving) {
        const h = nothing(); carry = run(g, carry + dt, h);
        if (h.started) say('The first trains are leaving!');
        if (h.left.length) sfx('whistle');
        if (h.home.length) { sfx('score'); for (const a of h.home) v.cheer(a.town, g); }
        for (const b of h.back) say(`Not the ${TOWNS[b.train.to].name.toLowerCase()} town: this train turns round`);
        for (const o of h.opened) { sfx('level'); say(`The ${TOWNS[o].name.toLowerCase()} town is open: join it to your rails`); }
        if (h.stood.length) { sfx('check'); say('The rails end here! Lay the next piece'); }
        for (const k of h.crash) { v.crashed(k); sfx('boom'); if (!h.over) say(k.kind === 'end' ? 'A train ran off the rails' : 'Crash! Send them different ways'); }
        if (h.over) { sfx('over'); note.current = ''; if (!duel) fameDone('trains', g.mode, scoreOf(g)); }
        if (h.crash.length || h.over || (stored += dt) > 5) { stored = 0; keep(); }
        if (h.over) end();
        // Trains that are about to meet get a red sign, early enough to do something about it.
        if ((look -= dt) < 0) {
          look = 0.25; const was = what.danger.size; what.danger = danger(g, g.mode === 'easy' ? 5 : g.mode === 'medium' ? 4 : 2.5);
          if (what.danger.size > was) { sfx('check'); if (!warned) { warned = true; say('They will meet! Tap a switch to part them'); } }
        }
        show();
      }
      if (note.current && t - noteAt.current > 2600 && !paused.current) { note.current = ''; show(); }
      v.tick(paused.current && g.phase === 'play' ? 0 : dt, g, moving);
      what.plan = planned.current && g.phase === 'play' ? planOf(g) : undefined; what.cursor = cursor.current; what.hover = undefined;
      const o = cursor.current ?? hover.current;
      if (o && g.phase === 'play' && g.track[at(o.x, o.y)] < SWITCH) { const try1 = { ...g, track: g.track.slice() }, did = lay(try1, o.x, o.y, toolOf(picked.current, turned.current)); if (did !== 'same') what.hover = { ...o, code: did === 'laid' || did === 'turned' ? try1.track[at(o.x, o.y)] : 0, ok: did === 'laid' || did === 'turned' }; }
      v.draw(c, g, what, TUNING[g.mode].hold);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: 1 to 9 pick a piece, the arrows (or W A S D) move a frame over the land, Enter or Space acts
    // there. Without the frame Space starts and pauses, P always pauses, G sends the first trains.
    const go: Record<string, [number, number]> = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const g = game.current; if (!g) return;
      const key = keyOf(e), m = go[key];
      if (m) {
        e.preventDefault(); if (g.phase !== 'play') return;
        const [dx, dy] = turned.current ? [m[1], m[0]] : m, o = cursor.current;
        cursor.current = o ? { x: Math.max(0, Math.min(W - 1, o.x + dx)), y: Math.max(0, Math.min(H - 1, o.y + dy)) } : { x: 1, y: 0 };
      } else if (/^[1-9]$/.test(key)) choose(Number(key) - 1);
      else if (t?.tagName === 'BUTTON' || e.repeat) return;
      else if ((key === ' ' || key === 'Enter') && cursor.current && !paused.current) { e.preventDefault(); act(cursor.current.x, cursor.current.y); }
      else if (key === ' ' || key === 'Enter' || key === 'p') { e.preventDefault(); pause(!paused.current); }
      else if (key === 'g') leave();
    };
    const away = () => pause(true), hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse on the land. Straight rails and "take away" also follow a finger that goes on.
    let held = -1;
    const place = (e: PointerEvent) => { const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height; return { px, py, ...v.cell(px, py) }; };
    const inside = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;
    const down = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      const g = game.current, p = place(e); if (!g || g.phase !== 'play') return;
      cursor.current = undefined;
      if (paused.current) { const first = g.time <= -TUNING[g.mode].build; pause(false); if (!first) return; }
      const train = TUNING[g.mode].hold && inside(p) ? v.trainAt(g, p.px, p.py) : undefined;
      if (train) { stopTrain(train.id); return; }
      if (!inside(p)) return;
      held = at(p.x, p.y); act(p.x, p.y);
    };
    const move = (e: PointerEvent) => {
      const p = place(e), ok = inside(p);
      hover.current = e.pointerType === 'mouse' && ok && !(e.target as HTMLElement).closest('button') ? { x: p.x, y: p.y } : undefined;
      if (held < 0 || !ok || at(p.x, p.y) === held) return;
      held = at(p.x, p.y); act(p.x, p.y, true);
    };
    const up = () => { held = -1; }, out = () => { hover.current = undefined; };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerleave', out);
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect();
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', out);
      window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over', brakes = !!hud && TUNING[hud.mode].hold > 0;
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'The line is closed.' : hud.paused ? (hud.fresh ? 'Pick a rail and tap a square to start.' : 'Paused.')
    : hud.build ? 'Pick a rail, tap a square. Join the red and the blue town.' : brakes ? 'Tap a switch to throw it, a train to stop it for a while.' : 'Tap a switch to throw it. Trains cannot be stopped here.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal trains" onClick={(e) => e.stopPropagation()} data-trains={hud ? (over ? 'over' : hud.paused ? 'paused' : 'play') : ''} data-mode={hud?.mode} data-hearts={hud?.hearts} data-building={hud ? String(hud.build > 0) : undefined} data-turned={hud ? String(hud.turned) : undefined} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="trains" duel={!!duel} fameOpt={hud?.mode ?? 'easy'} title={duel ? 'Trains challenge' : 'Trains'} about={<>{duel ? 'A challenge: the same land and the same trains for everyone in the chat. You have one try; the seconds you last go into the chat, end-to-end encrypted. ' : ''}Join the red and the blue town with rails before the first trains leave: pick a piece under the land and tap a square. Every train goes to the town of its own colour and sign. To let two of them pass, build a second way beside the first with two switches: lay a switch on a rail, and tap it again at once to turn it. While the trains run, a tap on a switch throws it. On Easy and Medium a tap on a train stops it for a while. More towns open, and trains come closer and closer together, so go on building. A crash costs a heart. What counts is how long you last. On a computer the keys 1 to 9 pick a piece, the arrow keys or W A S D move a frame, and Enter acts there. The game and your best times stay on this device, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="trtop gstats">
              {hud.build > 0 && !over
                ? <button name="tr-go" className="gstat trgo" onClick={leave} aria-label={`Trains leave in ${hud.build} seconds. Send them now`}><span className="small">Trains in</span><b data-build>{clock(hud.build)}<span aria-hidden="true"> ▸</span></b></button>
                : <div className="gstat"><span className="small muted">Time</span><b data-score={hud.time}>{clock(hud.time)}</b></div>}
              {!duel && <div className="gstat trbest"><span className="small muted">Best</span><b data-best={hud.best}>{clock(hud.best)}</b></div>}
              <div className="gstat trhome"><span className="small muted">Home</span><b data-home>{hud.home}</b></div>
              {!duel && <div className="seg" role="group" aria-label="Level">{MODES.map((m) => <button key={m.id} name={`tr-mode-${m.id}`} className={m.id === hud.mode ? 'on' : ''} aria-pressed={m.id === hud.mode} onClick={() => change(m.id)}>{m.name}</button>)}</div>}
              <div className="glives" role="img" aria-label={`Hearts: ${hud.hearts}`}>{Array.from({ length: TUNING[hud.mode].hearts }, (_, i) => <i key={i} className={hud.hearts > i ? 'on' : ''} />)}</div>
            </div>
            <div className="garea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Trains. ${hud.build ? `The first trains leave in ${hud.build} seconds` : `Lasted ${hud.time} seconds, ${hud.home} trains home`}.`} />
                {hud.note && !over && !hud.paused && <div className="gnote" data-trnote>{hud.note}</div>}
                {!over && hud.paused && <div className="ghint">{hud.fresh ? 'Join the two towns before the trains leave' : 'Paused. Tap to go on'}</div>}
                {over && (
                  <div className="gover">
                    <b>{clock(hud.time)}</b>
                    <span>{hud.home} {hud.home === 1 ? 'train' : 'trains'} home{duel || hud.time < hud.best || !hud.time ? '' : ', your best time'}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="tr-again" onClick={() => begin(hud.mode, true)}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="trtray" role="group" aria-label="Pieces of rail">
              {TRAY.map((t, i) => <button key={t.name} name={t.name} className={i === tool ? 'on' : ''} aria-pressed={i === tool} aria-label={t.label} title={`${t.label} (${i + 1})`} disabled={over} onClick={() => { choose(i); canvas.current?.focus({ preventScroll: true }); }}>
                {i === REMOVE ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10 10.500v5.500M14 10.500v5.500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : <Piece i={i} />}
              </button>)}
            </div>
            <div className="gstatus" data-trstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {clock(hud.time)}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="tr-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</Lbl></button>
                  <button name="tr-plan" className={plan ? '' : 'secondary'} aria-pressed={plan} disabled={over} onClick={() => setPlan(!plan)}>Plan</button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="tr-new-yes" className="danger" onClick={() => begin(hud.mode, true)}>Start over</button><button name="tr-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="tr-new" className="secondary" onClick={() => { if (!hud.fresh && !over) { pause(true); setAsk(true); } else begin(hud.mode, true); }}><Lbl d={G.again}>New</Lbl></button>
                  <button name="tr-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</Lbl></button>
                  <button name="tr-plan" className={plan ? '' : 'secondary'} aria-pressed={plan} disabled={over} onClick={() => setPlan(!plan)}>Plan</button>
                  {onChallenge && <button name="tr-duel" className="secondary" onClick={() => { pause(true); onChallenge(hud.mode); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

export const Trains = withRules('trains', TrainsGame);
