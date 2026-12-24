// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { COLOURS, LAPS, NAMES, TRACKS, clock, drive, hundredths, isTrack, lapOf, newGame, order, placeOf, run, scoreOf, track, type Game, type Happened, type Input, type TrackId } from '../lib/games/buggies';
import { keyOf } from '../lib/games/keys';
import { sfx } from '../lib/gameSound';
import { secureGet, secureSet } from '../lib/storage';
import { G, GameHead, Lbl } from './GameKit';
import { makeView, type View } from './buggiesView';

const KEY = 'buggies';
type Bests = Partial<Record<TrackId, number>>;
interface Hud { track: TrackId; phase: Game['phase']; lap: number; place: number; time: string; best: number; note: string; score: number; mine: number; rows: { i: number; t?: number }[] }
const PLACE = ['1st', '2nd', '3rd', '4th'];

/**
 * Buggies, the toy car race (rules and the computer's driving in lib/games/buggies.ts, the picture in
 * buggiesView.ts). You steer like a radio-controlled car: left and right as the car sees them. On a computer the
 * arrow keys or W A S D; on a phone the four buttons under the field. Nothing leaves the device.
 */
export function Buggies({ onClose }: { onClose: () => void; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const game = useRef<Game | null>(null);
  const best = useRef<Bests>({});
  const which = useRef<TrackId>('meadow');
  const note = useRef('');
  const noteAt = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  // What the fingers hold on a phone: left, right, gas, brake.
  const held = useRef({ l: false, r: false, g: false, b: false });

  const show = () => {
    const g = game.current; if (!g) return;
    const tr = track(g.track), me = g.cars[g.me], over = g.phase === 'over', place = placeOf(g, g.me);
    const n: Hud = {
      track: g.track, phase: g.phase, lap: lapOf(tr, me), place, time: clock(me.done ?? g.t, over ? 2 : 1), best: best.current[g.track] ?? 0, note: note.current,
      score: over && me.done !== undefined ? scoreOf(me.done, place) : 0, mine: g.me, rows: over ? order(g).map((i) => ({ i, t: g.cars[i].done })) : [],
    };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => (k === 'rows' ? JSON.stringify(h.rows) === JSON.stringify(n.rows) : h[k] === n[k])) ? h : n));
  };
  const keep = () => { secureSet(KEY, { best: best.current, track: which.current }).catch(() => {}); };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const fresh = (id: TrackId = which.current) => {
    which.current = id; note.current = '';
    game.current = newGame(id);
    if (import.meta.env.DEV) (window as unknown as { __buggies?: unknown }).__buggies = game;
    view.current?.reset(); show(); keep(); canvas.current?.focus();
  };

  useEffect(() => {
    let live = true;
    secureGet<{ best?: unknown; track?: unknown }>(KEY).catch(() => undefined).then((k) => {
      if (!live) return;
      if (k?.best && typeof k.best === 'object') for (const t of TRACKS) { const v = (k.best as Record<string, unknown>)[t.id]; if (typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 360000) best.current[t.id] = v; }
      fresh(isTrack(k?.track) ? k.track : 'meadow');
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const cv = canvas.current; if (!cv) return;
    const v = makeView(cv); view.current = v;
    const keys = new Set<string>();
    let raf = 0, last = 0, carry = 0;
    const themed = new MutationObserver(() => v.retheme());
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const sized = new ResizeObserver(() => v.fit()); sized.observe(cv);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = now; return; }
      // A long gap (the tab was in the background) must not let the race jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      const h = held.current;
      let input: Input = { steer: (keys.has('right') || h.r ? 1 : 0) - (keys.has('left') || h.l ? 1 : 0), gas: keys.has('down') || h.b ? -1 : keys.has('up') || h.g ? 1 : 0 };
      // For tests: the computer's driving on the player's car.
      if (import.meta.env.DEV && (window as unknown as { __buggiesPilot?: boolean }).__buggiesPilot) input = drive(g, track(g.track), g.cars[g.me], Math.random);
      const out: Happened = {};
      carry = run(g, carry + dt, input, Math.random, out);
      if (out.beep) sfx('dot');
      if (out.go) sfx('start');
      if (out.bump) { sfx('bounce'); v.bump(g, out.bump); }
      if (out.wall && out.wall > 45) sfx('wall');
      if (out.lap) { say(out.lap === LAPS ? 'Last lap!' : `Lap ${out.lap}`); sfx('level'); }
      if (out.done) {
        const me = g.cars[g.me], place = placeOf(g, g.me), t = hundredths(me.done!);
        if (!best.current[g.track] || t < best.current[g.track]!) { best.current[g.track] = t; keep(); }
        note.current = '';
        fameDone('buggies', g.track, scoreOf(me.done!, place));
        sfx(place === 1 ? 'win' : 'over');
      }
      if (g.phase === 'race' && g.wrong > 1.2 && note.current !== 'Wrong way!') say('Wrong way!');
      if (note.current && (now - noteAt.current > 1700 || (note.current === 'Wrong way!' && g.wrong === 0))) note.current = '';
      show();
      v.draw(g, dt);
    };
    raf = requestAnimationFrame(frame);

    const name = (e: KeyboardEvent) => ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down', ' ': 'down' } as Record<string, string>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const tg = e.target as HTMLElement | null;
      if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
      const k = name(e);
      if (k && !(e.key === ' ' && tg?.tagName === 'BUTTON')) { keys.add(k); e.preventDefault(); }
    };
    const onUp = (e: KeyboardEvent) => { const k = name(e); if (k) keys.delete(k); };
    const away = () => { keys.clear(); held.current = { l: false, r: false, g: false, b: false }; };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', away);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect(); view.current = null;
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', away);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  const pad = (k: 'l' | 'r' | 'g' | 'b', label: string, d: string, cls = '') => (
    <button type="button" name={`bg-${k}`} className={`bgpad ${cls}`} aria-label={label} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { held.current[k] = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } }}
      onPointerUp={() => { held.current[k] = false; }} onPointerCancel={() => { held.current[k] = false; }} onLostPointerCapture={() => { held.current[k] = false; }}>
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
      {(k === 'g' || k === 'b') && <span>{k === 'g' ? 'Gas' : 'Brake'}</span>}
    </button>
  );
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal buggies" onClick={(e) => e.stopPropagation()} data-buggies={hud?.phase ?? ''} data-track={hud?.track ?? ''} data-lap={hud?.lap ?? ''} data-place={hud?.place ?? ''}>
        <GameHead game="buggies" fameOpt={hud?.track ?? 'meadow'} title="Buggies" about={<>Four toy cars, three laps. You drive yours like a radio-controlled car: left and right turn it as the car itself sees them, so when it comes towards you they are the other way round. On a computer use the arrow keys or W A S D (down brakes and backs up); on a phone hold the buttons under the field. You may shove the others off their line, and they shove back. The tyres round the track keep everybody in, and the rough edge beside the road is slow. The other three cars are driven by the computer. Your best times stay on this device; nothing is sent.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="seg bgtracks" role="radiogroup" aria-label="Track">
              {TRACKS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={hud.track === t.id} name={`bg-track-${t.id}`} className={hud.track === t.id ? 'on' : ''} onClick={() => { if (t.id !== hud.track) { sfx('tap'); fresh(t.id); } }}>{t.name}</button>)}
            </div>
            <div className="gstats bgstats">
              <div className="gstat"><span className="small muted">Lap</span><b data-lap>{hud.lap}/{LAPS}</b></div>
              <div className="gstat"><span className="small muted">Place</span><b data-place>{hud.place}/4</b></div>
              <div className="gstat"><span className="small muted">Time</span><b data-time>{hud.time}</b></div>
              <span className="grow" />
              <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best ? clock(hud.best / 100) : '–'}</b></div>
            </div>
            <div className="garea bgarea">
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Buggies, a toy car race. Lap ${hud.lap} of ${LAPS}, place ${hud.place} of 4.`} />
                {hud.note && !over && <div className="gnote" data-bgnote>{hud.note}</div>}
                {over && (
                  <div className="gover bgover">
                    <b>{hud.place === 1 ? 'You win!' : `${PLACE[hud.place - 1]} place`}</b>
                    <span>{hud.time} · Score {hud.score}</span>
                    <ol className="bgrows">
                      {hud.rows.map((r, n) => <li key={r.i} className={r.i === hud.mine ? 'me' : ''}><i style={{ background: COLOURS[r.i] }} /><span>{n + 1}. {r.i === hud.mine ? 'You' : NAMES[r.i]}</span><span className="muted">{r.t !== undefined ? clock(r.t) : ''}</span></li>)}
                    </ol>
                    <button name="bg-again" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>Race again</Lbl></button>
                  </div>
                )}
              </div>
            </div>
            <div className="bgpads">
              {pad('l', 'Steer left', 'M14.500 5.500 8 12l6.500 6.500')}{pad('r', 'Steer right', 'M9.500 5.500 16 12l-6.500 6.500')}
              <span className="grow" />
              {pad('b', 'Brake', 'M6 9.500l6 6 6-6', 'bgbrake')}{pad('g', 'Gas', 'M6 14.500l6-6 6 6', 'bggas')}
            </div>
            <div className="gstatus bgkeys" aria-live="polite">{over ? '' : 'Arrow keys or W A S D drive the car. Left and right are the car\u2019s own.'}</div>
            <div className="gameacts">
              <button name="bg-new" className="secondary" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New race</Lbl></button>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
