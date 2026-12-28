// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { HALVES, HEARTS, MODES, gameFrom, isMode, keptOf, loadCoconuts, newGame, nothing, restOf, run, saveCoconuts, type Game, type Kept, type KeptGame, type Mode, type Who } from '../lib/games/coconuts';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { Icon } from './icons';
import { withRules } from './Rules';
import { CoconutsView, faceOf, plan, W } from './coconutsView';

interface Hud { mode: Mode; score: number; best: number; lost: number; at: number; phase: Game['phase']; paused: boolean; fresh: boolean; crab: boolean; rest: number; note: string }
/** The four corners in the order of the buttons: left up, right up, left down, right down. */
const PAD: { c: number; name: string; label: string; d: string }[] = [
  { c: 0, name: 'cn-lu', label: 'Left, upper chute', d: 'M18 18 7 7M7 15V7h8' },
  { c: 2, name: 'cn-ru', label: 'Right, upper chute', d: 'M6 18 17 7M9 7h8v8' },
  { c: 1, name: 'cn-ld', label: 'Left, lower chute', d: 'M18 6 7 17M7 9v8h8' },
  { c: 3, name: 'cn-rd', label: 'Right, lower chute', d: 'M6 6 17 17M9 17h8V9' },
];
/** From so many on the game ends with a dance. */
const DANCE_FROM = 50;
const plural = (n: number, what: string) => `${n} ${n === 1 ? what : `${what}s`}`;

/** The face of a character, cut out of its pictures. */
function Face({ who }: { who: Who }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let live = true; void faceOf(who).then((draw) => { const c = cv.current?.getContext('2d'); if (live && c) draw(c); }); return () => { live = false; }; }, [who]);
  return <canvas ref={cv} width={96} height={96} aria-hidden="true" />;
}

/**
 * Coconuts, the catching game for one player (rules and storage in lib/games/coconuts.ts, the picture in
 * ui/coconutsView.ts). The monkey's basket is always under one of four chutes: a tap on that corner of the field, a
 * button or a key puts it there at once. Nothing leaves the device, so it also works with no connection.
 */
function CoconutsGame({ onClose, duel, onChallenge, grown = false }: { /** The date of birth on my profile says 18 or more: only then is there a choice of character, and only then does a kept choice count. */ grown?: boolean; onClose: () => void; duel?: DuelRun; onChallenge?: (mode: Mode) => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const kept = useRef<Kept>({ who: 'monkey', mode: '3', best: { 3: 0, 4: 0 }, games: {} });
  const paused = useRef(true);
  const note = useRef('');
  const noteAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [who, setWho] = useState<Who>('monkey');
  const beer = grown && who === 'beer', things = beer ? 'bottle' : 'coconut';
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    const best = kept.current.best; best[g.mode] = Math.max(best[g.mode], g.score);
    const n: Hud = { mode: g.mode, score: g.score, best: best[g.mode], lost: g.lost, at: g.at, phase: g.phase, paused: paused.current, fresh: g.laid === 0, crab: g.crab > 0, rest: restOf(g), note: note.current };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  // As a challenge: palms, pauses between the coconuts and the crab come from the challenge's seed. A game put away
  // goes on where it was, with the random numbers as they stood. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const [dance, setDance] = useState(false);
  const view = useRef<CoconutsView | null>(null);
  const beerNow = useRef(beer); beerNow.current = beer;
  useEffect(() => { if (view.current) view.current.beer = beer; }, [beer]);
  /** The end of a game: a good one is danced first, then its number is shown. */
  const party = () => { const g = game.current, v = view.current; if (!g || !v || g.score < DANCE_FROM || document.hidden) return false; v.dance(); setDance(true); return true; };
  const enough = () => { view.current?.stopDance(); setDance(false); };
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; const early = g.phase === 'play'; g.phase = 'over'; if (early) party(); setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current; if (!g) return;
    if (duel) { if (!sent.current && g.phase === 'play') duel.save({ ...keptOf(g), n: rng.current?.n ?? 0 }); return; }
    const k = kept.current; k.mode = g.mode; k.games[g.mode] = g;
    saving.current = saving.current.then(() => saveCoconuts(k)).catch(() => {});
  };
  /** The other character. In a challenge the running game is the challenge's, so only the choice goes into the store. */
  const choose = (w: Who) => {
    setWho(w); canvas.current?.focus();
    if (!duel) { kept.current.who = w; keep(); return; }
    saving.current = saving.current.then(async () => { const k = await loadCoconuts(); k.who = w; await saveCoconuts(k); }).catch(() => {});
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const pause = (on: boolean) => {
    const g = game.current; if (!g || paused.current === on || g.phase !== 'play') return;
    paused.current = on;
    if (on) keep(); else { note.current = ''; if (g.laid === 0) sfx('start'); }
    show();
  };
  const fresh = () => { enough(); game.current = newGame(game.current?.mode ?? '3'); paused.current = false; note.current = ''; setAsk(false); sfx('start'); show(); keep(); canvas.current?.focus(); };
  /** Each number of palms has its own running game: the one left here waits. */
  const change = (m: Mode) => { const g = game.current; if (!g || g.mode === m) return; enough(); paused.current = true; keep(); game.current = kept.current.games[m]?.phase === 'play' ? kept.current.games[m]! : newGame(m); note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };
  /** Puts the basket under a chute; it also starts a game that waits. */
  const go = (c: number) => { const g = game.current; if (!g || g.phase !== 'play') return; g.at = c; pause(false); show(); };

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __coconuts?: unknown }).__coconuts = game; };
    if (duel) {
      const sv = duel.saved as (Partial<KeptGame> & { n?: unknown }) | undefined, mode: Mode = isMode(duel.opt) ? duel.opt : '3';
      const old = gameFrom(sv), good = old?.mode === mode ? old : undefined;
      rng.current = seeded(duel.seed, good ? Number(sv?.n) : 0);
      game.current = good ?? newGame(mode);
      hook(); show();
      if (grown) void loadCoconuts().then((k) => { if (live) setWho(k.who); });
      return () => { live = false; keep(); };
    }
    loadCoconuts().then((k) => { if (!live) return; kept.current = k; setWho(k.who); game.current = k.games[k.mode] ?? newGame(k.mode); hook(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, carry = 0, seen: Game | null = null;
    const fit = () => { const dpr = Math.min(2.5, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const v = view.current = new CoconutsView();
    v.beer = beerNow.current;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the game jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (g !== seen) { seen = g; carry = 0; v.clear(); }
      if (!paused.current && g.phase === 'play') {
        const what = nothing(), crab = g.crab > 0, rest = restOf(g);
        carry = run(g, carry + dt, rnd, what);
        v.happened(g, what);
        if (what.over) { if (party()) sfx('score'); else sfx('over'); } else if (what.gift) sfx('life'); else if (what.miss) sfx(what.miss.crab ? 'pop' : 'hurt'); else if (what.caught) sfx(g.score % 10 ? 'pick' : 'score'); else if (what.started || what.passed) sfx('tap');
        if (what.gift) say('All hearts are back!');
        else if (what.miss && !what.over) say(what.miss.crab ? 'The crab took it: half a heart' : 'NOOO!!');
        else if (g.crab > 0 && !crab) say('The crab is out: a miss costs half');
        else if (restOf(g) !== rest) say('Another palm takes a rest');
        if (what.over && !duel) fameDone('coconuts', g.mode, g.score);
        if (what.miss || what.over) keep();
        if (what.over) end();
        if (what.caught || what.miss || what.started) show();
      }
      if (note.current && t - noteAt.current > 1900 && !paused.current) { note.current = ''; show(); }
      const danced = v.dancing;
      if (!paused.current) v.tick(dt, g);
      if (danced && !v.dancing) enough();
      v.draw(c, g);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows (or W A S D) move the basket to the other side or the other height; Q, E, Z, C (they
    // lie around W A S D like the corners) and 7, 9, 1, 3 go straight to a corner. Space starts and pauses, P pauses.
    const corner: Record<string, number> = { q: 0, z: 1, e: 2, c: 3, 7: 0, 1: 1, 9: 2, 3: 3 };
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const g = game.current; if (!g) return;
      const key = keyOf(e);
      if (view.current?.dancing) { if ((key === ' ' || key === 'Enter') && t?.tagName !== 'BUTTON') { e.preventDefault(); if (view.current.danced > 1 && !e.repeat) enough(); } return; }
      if (key === 'ArrowLeft' || key === 'a') { e.preventDefault(); go(g.at % 2); }
      else if (key === 'ArrowRight' || key === 'd') { e.preventDefault(); go(2 + g.at % 2); }
      else if (key === 'ArrowUp' || key === 'w') { e.preventDefault(); go(g.at - g.at % 2); }
      else if (key === 'ArrowDown' || key === 's') { e.preventDefault(); go(g.at - g.at % 2 + 1); }
      else if (key in corner) go(corner[key]);
      else if (t?.tagName === 'BUTTON' || e.repeat) return;
      else if (key === ' ' || key === 'Enter' || key === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A tap or click on the field: its corner is the chute. It acts when the finger comes down, not when it lifts.
    const down = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      const r = cv.getBoundingClientRect(); if (!r.width) return;
      if (view.current?.dancing) { if (view.current.danced > 1) enough(); return; }
      const k = W / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k, q = plan(r.height * k).chutes;
      // The line between "up" and "down" lies between the two chutes of a side.
      go((x < W / 2 ? 0 : 2) + (y < (q[0].to[1] + q[1].from[1]) / 2 + 12 ? 0 : 1));
    };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect();
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over', left = hud ? HALVES - hud.lost : 0;
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'No heart left.' : hud.paused ? (hud.fresh ? 'Tap a corner or press Space to start.' : 'Paused.') : hud.crab ? 'The crab is out: a miss costs half a heart.' : beer ? 'Catch the bottles before they break!' : 'Hold the basket under the next coconut.';
  const name = beer ? 'Beer Catch' : 'Coconuts';
  const choice = grown && (
    <div className="cnwho" role="group" aria-label="Who catches">
      {([['monkey', 'Coconuts'], ['beer', 'Beer']] as const).map(([w, label]) => <button key={w} name={`cn-who-${w}`} className={w === (beer ? 'beer' : 'monkey') ? 'on' : ''} aria-pressed={w === (beer ? 'beer' : 'monkey')} onClick={() => choose(w)}><Face who={w} />{label}</button>)}
    </div>
  );
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal coconuts" onClick={(e) => e.stopPropagation()} data-encore={hud && hud.score >= DANCE_FROM - 10 ? 'near' : undefined} data-coconuts={hud ? (dance ? 'dance' : over ? 'over' : hud.paused ? 'paused' : 'play') : ''} data-mode={hud?.mode} data-at={hud?.at} data-left={hud ? left : undefined} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="coconuts" duel={!!duel} fameOpt={hud?.mode ?? '3'} title={duel ? `${name} challenge` : name} about={<>{duel ? 'A challenge: the palms drop the same {things}s for everyone in the chat. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}{beer ? 'Bottles' : 'Coconuts'} roll down from the palms, and {beer ? 'she has to hold her' : 'the monkey has to hold its'} basket under the right chute in time. Tap that corner of the beach, or use the four buttons. On a computer the arrow keys or W A S D move the basket, and Q, E, Z, C go straight to a corner. A {things} that falls costs a heart; while the crab is out it costs half. The more you catch, the faster they come. All hearts come back at 200, 500 and every 500 more. Catch 50 or more, and there is a dance at the end. The game and your best score stay on this device, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="cntop gstats">
              <div className="gstat"><span className="small muted">Caught</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="gstat cnbest"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              {!duel && <div className="seg" role="group" aria-label="How many palms">{MODES.map((m) => <button key={m.id} name={`cn-mode-${m.id}`} className={m.id === hud.mode ? 'on' : ''} aria-pressed={m.id === hud.mode} onClick={() => change(m.id)}>{m.name}</button>)}</div>}
              <div className="glives" role="img" aria-label={`Hearts: ${left / 2}`}>{Array.from({ length: HEARTS }, (_, i) => <i key={i} className={left >= i * 2 + 2 ? 'on' : left === i * 2 + 1 ? 'half' : ''} />)}</div>
            </div>
            <div className="garea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" data-who={beer ? 'beer' : undefined} aria-label={`${name}. Caught ${hud.score}.`} />
                {hud.note && !over && !hud.paused && <div className="gnote" data-cnnote>{hud.note}</div>}
                {!over && hud.paused && <div className="ghint">{hud.fresh ? 'Tap to start' : 'Paused. Tap to go on'}</div>}
                {!over && hud.paused && choice}
                {dance && <div className="gnote" data-cnnote>{hud.score} caught: time to dance!</div>}
                {over && !dance && (
                  <div className="gover">
                    <b>Game over</b>
                    <span>{plural(hud.score, things)} caught{duel || hud.score < hud.best ? '' : ', your best'}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="cn-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                    {!duel && choice}
                  </div>
                )}
              </div>
            </div>
            <div className="cnpad">
              {PAD.map((b) => <button key={b.c} name={b.name} className={hud.at === b.c ? 'on' : ''} aria-label={b.label} disabled={over} onPointerDown={(e) => { if (e.pointerType !== 'mouse' || e.button === 0) go(b.c); }} onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (e.detail === 0) go(b.c); }}><Icon d={<path d={b.d} />} size={30} stroke={3} /></button>)}
            </div>
            <div className="gstatus" data-cnstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="cn-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="cn-new-yes" className="danger" onClick={fresh}>Start over</button><button name="cn-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="cn-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="cn-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</Lbl></button>{onChallenge && <button name="cn-duel" className="secondary" onClick={() => { pause(true); onChallenge(hud.mode); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

export const Coconuts = withRules('coconuts', CoconutsGame);
