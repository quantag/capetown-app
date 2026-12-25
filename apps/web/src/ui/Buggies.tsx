// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { fameDone } from '../lib/fame';
import { COLOURS, LAPS, NAMES, TRACKS, clock, drive, hundredths, toward, isTrack, isLevel, lapOf, LEVELS, newGame, order, placeOf, run, scoreOf, track, type Game, type Happened, type Input, type Level, type TrackId } from '../lib/games/buggies';
import { keyOf } from '../lib/games/keys';
import { sfx } from '../lib/gameSound';
import { secureGet, secureSet } from '../lib/storage';
import { countPlayLater } from '../lib/plays';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { I } from './icons';
import { GameTalk } from './GameTalk';
import { makeView, type View } from './buggiesView';
import type { Phase, RaceSession } from '../lib/raceSession';

const KEY = 'buggies';
type Bests = Partial<Record<TrackId, number>>;
interface Hud { track: TrackId; level: Level; phase: Game['phase']; lap: number; place: number; time: string; best: number; note: string; score: number; mine: number; rows: { i: number; t?: number; name?: string }[]; net: Phase | ''; who: string[]; host: boolean; final: boolean; err: string }
/**
 * A race between people: the track, and how to join it. The line to the others is made by whoever opens the
 * window (ui/Race.tsx), so that this file needs nothing of the messenger and the public games pages stay light.
 */
export interface RaceRun { track: TrackId; open: (onChange: () => void) => RaceSession }
const PLACE = ['1st', '2nd', '3rd', '4th'];

/**
 * Buggies, the toy car race (rules and the computer's driving in lib/games/buggies.ts, the picture in
 * buggiesView.ts). You steer like a radio-controlled car: left and right as the car sees them. On a computer the
 * arrow keys or W A S D; on a phone a thumb stick and two buttons under the field. Nothing leaves the device.
 */
function BuggiesGame({ onClose, race, onRace, onSeek }: { onClose: () => void; onChallenge?: () => void; race?: RaceRun; onRace?: (track: TrackId) => void; onSeek?: (track: TrackId) => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const game = useRef<Game | null>(null);
  const best = useRef<Bests>({});
  const which = useRef<TrackId>('meadow');
  const level = useRef<Level>('easy');
  const note = useRef('');
  const noteAt = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  // What the fingers hold on a phone: gas, brake (left and right stay for tests).
  const held = useRef({ l: false, r: false, g: false, b: false });
  // The thumb stick of a phone: where it points on the ground (an angle), or null while nobody holds it.
  const stick = useRef<number | null>(null);
  const knob = useRef<HTMLElement>(null);
  const session = useRef<RaceSession | null>(null);

  const show = () => {
    const ses = session.current, g = ses ? ses.game : game.current;
    const net = { net: (ses?.phase ?? '') as Phase | '', who: ses && ses.phase === 'lobby' ? ses.roster().map((p) => ses.nameOf(p.id)) : [], host: !!ses && ses.phase === 'lobby' && ses.host(), final: !!ses?.final, err: ses?.error ?? '' };
    let n: Hud;
    if (!g) { if (!ses) return; n = { track: race!.track, level: 'medium', phase: 'count', lap: 1, place: 1, time: clock(0, 1), best: 0, note: '', score: 0, mine: 0, rows: [], ...net }; }
    else {
      const tr = track(g.track), me = g.cars[g.me], over = g.phase === 'over', place = placeOf(g, g.me);
      const rows = !over ? [] : ses ? (ses.final ? ses.final.map((r) => ({ i: r.c, t: r.t ? r.t / 100 : undefined })) : order(g).map((i) => ({ i, t: g.cars[i].done }))).map((r) => ({ ...r, name: ses.slots[r.i] ? ses.nameOf(ses.slots[r.i]) : `${NAMES[r.i]} (computer)` })) : order(g).map((i) => ({ i, t: g.cars[i].done }));
      n = {
        track: g.track, level: g.level, phase: g.phase, lap: lapOf(tr, me), place: ses?.final ? ses.final.findIndex((r) => r.c === g.me) + 1 : place, time: clock(me.done ?? g.t, over ? 2 : 1), best: best.current[g.track] ?? 0, note: note.current,
        score: over && me.done !== undefined ? scoreOf(me.done, place, g.level) : 0, mine: g.me, rows, ...net,
      };
    }
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => (k === 'rows' || k === 'who' ? JSON.stringify(h[k]) === JSON.stringify(n[k]) : h[k] === n[k])) ? h : n));
  };
  const keep = () => { secureSet(KEY, { best: best.current, track: which.current, level: level.current }).catch(() => {}); };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const fresh = (id: TrackId = which.current) => {
    which.current = id; note.current = '';
    game.current = newGame(id, Math.random, undefined, undefined, level.current);
    if (import.meta.env.DEV) (window as unknown as { __buggies?: unknown }).__buggies = game;
    view.current?.reset(); show(); keep(); canvas.current?.focus();
  };

  useEffect(() => {
    if (race) {
      const ses = race.open(() => show());
      session.current = ses;
      if (import.meta.env.DEV) (window as unknown as { __buggiesRace?: unknown }).__buggiesRace = ses;
      show();
      return () => { ses.close(); session.current = null; };
    }
    let live = true;
    secureGet<{ best?: unknown; track?: unknown; level?: unknown }>(KEY).catch(() => undefined).then((k) => {
      if (!live) return;
      if (k?.best && typeof k.best === 'object') for (const t of TRACKS) { const v = (k.best as Record<string, unknown>)[t.id]; if (typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 360000) best.current[t.id] = v; }
      if (isLevel(k?.level)) level.current = k.level;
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
      const ses = session.current;
      if (ses && ses.game !== game.current) { game.current = ses.game; if (import.meta.env.DEV) (window as unknown as { __buggies?: unknown }).__buggies = game; v.reset(); }
      const g = game.current; if (!g) { last = now; return; }
      // A long gap (the tab was in the background) must not let the race jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      const h = held.current;
      let input: Input = { steer: (keys.has('right') || h.r ? 1 : 0) - (keys.has('left') || h.l ? 1 : 0), gas: keys.has('down') || h.b ? -1 : keys.has('up') || h.g ? 1 : 0 };
      // The stick: the car turns to where the thumb points, and drives by itself while the stick is held (Brake still brakes).
      if (stick.current !== null && g.cars[g.me]) input = { steer: toward(g.cars[g.me], stick.current), gas: h.b ? -1 : 1 };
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
        // A race between people has its own table in the chat: no best time and no hall of fame from it.
        if (!ses && (!best.current[g.track] || t < best.current[g.track]!)) { best.current[g.track] = t; keep(); }
        note.current = '';
        if (!ses) fameDone('buggies', g.track, scoreOf(me.done!, place, g.level));
        sfx(place === 1 ? 'win' : 'over');
      }
      if (g.phase === 'race' && g.wrong > 1.2 && note.current !== 'Wrong way!') say('Wrong way!');
      if (note.current && (now - noteAt.current > 1700 || (note.current === 'Wrong way!' && g.wrong === 0))) note.current = '';
      ses?.tick(now);
      show();
      v.draw(g, dt, ses ? ses.names() : NAMES.map((n, i) => (i === g.me ? 'You' : n)));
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
    const away = () => { keys.clear(); held.current = { l: false, r: false, g: false, b: false }; stick.current = null; };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', away);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect(); view.current = null;
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', away);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  // The stick follows the thumb: from the middle of its plate to the finger. The picture is squeezed from top to bottom,
  // so the way on the ground is steeper than the way on the glass.
  const aim = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy), far = r.width / 2 - 22;
    stick.current = d < 10 ? null : Math.atan2(dy / 0.62, dx);
    const m = d > far ? far / d : 1; if (knob.current) knob.current.style.transform = `translate(${dx * m}px, ${dy * m}px)`;
  };
  const drop = () => { stick.current = null; if (knob.current) knob.current.style.transform = ''; };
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
      <div className="modal gamemodal buggies" onClick={(e) => e.stopPropagation()} data-buggies={hud?.phase ?? ''} data-track={hud?.track ?? ''} data-level={hud?.level ?? ''} data-lap={hud?.lap ?? ''} data-place={hud?.place ?? ''} data-net={race ? hud?.net ?? '' : undefined} data-final={race ? String(!!hud?.final) : undefined}>
        <GameHead game="buggies" counted={!race} duel={!!race} fameOpt={hud?.track ?? 'meadow'} title={race ? 'Rally with friends' : 'Rally'} about={<>{race ? 'A race between people: up to four from this chat, each on their own device. Whoever came first starts it; the computer drives the places that stay empty. Where the cars are goes from device to device end-to-end encrypted, through the same server that carries calls; it sees who is in the race, not the race. Times are what each device reports. Under the field there is a chat and a voice call for the people in this race only; nothing of them is kept. ' : ''}Four toy cars, three laps. You drive yours like a radio-controlled car: left and right turn it as the car itself sees them, so when it comes towards you they are the other way round. On a computer use the arrow keys or W A S D (down brakes and backs up); on a phone push the stick under your left thumb to where the car should go: it turns that way and drives by itself. Under the right thumb are Brake and Gas. You may shove the others off their line, and they shove back. The tyres round the track keep everybody in, and the rough edge beside the road is slow. The other three cars are driven by the computer: on Easy they are slow and clumsy, crash into each other, spin and run off the road, on Medium less so, and on Hard they race in earnest. A good place brings more points on a harder level. Your best times stay on this device; nothing is sent.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            {!race && <div className="seg bgtracks" role="radiogroup" aria-label="Track">
              {TRACKS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={hud.track === t.id} name={`bg-track-${t.id}`} className={hud.track === t.id ? 'on' : ''} onClick={() => { if (t.id !== hud.track) { sfx('tap'); fresh(t.id); } }}>{t.name}</button>)}
            </div>}
            {!race && <div className="seg bglevels" role="radiogroup" aria-label="How well the computer drives">
              {LEVELS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={hud.level === l.id} name={`bg-level-${l.id}`} className={hud.level === l.id ? 'on' : ''} onClick={() => { if (l.id !== hud.level) { sfx('tap'); level.current = l.id; fresh(); } }}>{l.name}</button>)}
            </div>}
            <div className="gstats bgstats">
              <div className="gstat"><span className="small muted">Lap</span><b data-lap>{hud.lap}/{LAPS}</b></div>
              <div className="gstat"><span className="small muted">Place</span><b data-place>{hud.place}/4</b></div>
              <div className="gstat"><span className="small muted">Time</span><b data-time>{hud.time}</b></div>
              <span className="grow" />
              {race ? <div className="gstat"><span className="small muted">Track</span><b data-trackname>{TRACKS.find((t) => t.id === hud.track)?.name}</b></div> : <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best ? clock(hud.best / 100) : '–'}</b></div>}
            </div>
            <div className="garea bgarea">
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Rally, a toy car race. Lap ${hud.lap} of ${LAPS}, place ${hud.place} of 4.`} />
                {hud.note && !over && <div className="gnote" data-bgnote>{hud.note}</div>}
                {race && hud.net !== 'race' && (
                  <div className="gover bgover bglobby" data-lobby={hud.net}>
                    {hud.net === 'joining' && <b>Joining the race…</b>}
                    {hud.net === 'lobby' && <>
                      <b>{hud.who.length > 1 ? `${hud.who.length} at the line` : 'Waiting for the others'}</b>
                      <ol className="bgrows">
                        {[0, 1, 2, 3].map((i) => <li key={i} className={hud.who[i] === 'You' ? 'me' : ''}><i style={{ background: COLOURS[i] }} /><span>{hud.who[i] ?? 'Computer'}</span></li>)}
                      </ol>
                      {hud.host ? <button name="bg-start" onClick={() => { sfx('tap'); session.current?.start(); countPlayLater('buggies'); }}><Lbl d={G.play}>{hud.who.length > 1 ? 'Start the race' : 'Start against the computer'}</Lbl></button> : <span className="small">{hud.who[0] === 'You' ? 'You start' : `${hud.who[0]} starts`} the race.</span>}
                      {hud.host && <span className="small muted">Others join from the card in the chat. Empty places go to the computer.</span>}
                    </>}
                    {hud.net === 'full' && <><b>This race is full</b><span>Four people are already in it.</span></>}
                    {hud.net === 'late' && <><b>This race has already started</b><span>Ask for a new one in the chat.</span></>}
                    {hud.net === 'lost' && <><b>The connection was lost</b><span>The race goes on without this device.</span></>}
                    {hud.net === 'error' && <><b>The race could not be joined</b><span>{hud.err}</span></>}
                    {(hud.net === 'full' || hud.net === 'late' || hud.net === 'lost' || hud.net === 'error') && <button name="bg-leave" onClick={onClose}>Back to the chat</button>}
                  </div>
                )}
                {over && (!race || hud.net === 'race') && (
                  <div className="gover bgover">
                    <b>{hud.place === 1 ? 'You win!' : `${PLACE[hud.place - 1]} place`}</b>
                    <span>{hud.time}{race ? (hud.final ? '' : ' · the others are still driving') : ` · Score ${hud.score}`}</span>
                    <ol className="bgrows" data-final={race ? String(hud.final) : undefined}>
                      {hud.rows.map((r, n) => <li key={r.i} className={r.i === hud.mine ? 'me' : ''}><i style={{ background: COLOURS[r.i] }} /><span>{n + 1}. {r.name ?? (r.i === hud.mine ? 'You' : NAMES[r.i])}</span><span className="muted">{r.t !== undefined ? clock(r.t) : ''}</span></li>)}
                    </ol>
                    {race ? <button name="bg-leave" onClick={onClose}>Back to the chat</button> : <button name="bg-again" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>Race again</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="bgpads">
              <div className="bgstick" data-bgstick role="group" aria-label="Steering stick: push it to where the car should go" onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } aim(e); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) aim(e); }}
                onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}><i ref={knob} /></div>
              <span className="grow" />
              {pad('b', 'Brake', 'M6 9.500l6 6 6-6', 'bgbrake')}{pad('g', 'Gas', 'M6 14.500l6-6 6 6', 'bggas')}
            </div>
            {race && session.current?.room && (hud.net === 'lobby' || hud.net === 'race') && <GameTalk room={session.current.room} where="at the line" />}
            <div className="gstatus bgkeys" aria-live="polite">{over ? '' : 'Arrow keys or W A S D drive the car. Left and right are the car\u2019s own.'}</div>
            {!race && <div className="gameacts">
              <button name="bg-new" className="secondary" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New race</Lbl></button>
              {onRace && <button name="bg-race" className="secondary" onClick={() => onRace(hud.track)}><Lbl d={G.duel}>{onSeek ? 'Friends' : 'Race friends'}</Lbl></button>}
              {onSeek && <button name="bg-seek" className="secondary" title="Find somebody to race with" onClick={() => onSeek(hud.track)}><Lbl d={I.group}>Players</Lbl></button>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Buggies = withRules('buggies', BuggiesGame);
