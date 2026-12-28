// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { keyOf } from '../lib/games/keys';
import { LAST, LEVELS, LOOKS, WIN, begin, keptFrom, newGame, pace, run, scoreOf, think, type Game, type Happened, type Input, type Kept, type Level, type Look } from '../lib/games/volley';
import { sfx } from '../lib/gameSound';
import { secureGet, secureSet } from '../lib/storage';
import type { Phase, VolleySession } from '../lib/volleySession';
import { countPlayLater } from '../lib/plays';
import { G, GameHead, Lbl } from './GameKit';
import { GameTalk } from './GameTalk';
import { I } from './icons';
import { withRules } from './Rules';
import { volleyView, type View } from './volleyView';

const KEY = 'volley';
interface Hud { phase: Game['phase']; paused: boolean; mine: number; theirs: number; serving: boolean; level: Level; best: number; wins: number; score: number; won: boolean; note: string; net: Phase | ''; who: string[]; host: boolean; err: string; rival: string; waiting: boolean; walkover: boolean }
/**
 * A match between two people: how to join it. The line to the other one is made by whoever opens the window
 * (ui/Race.tsx), so that this file needs nothing of the messenger and the public games pages stay light.
 */
export interface MatchRun { open: (onChange: () => void) => VolleySession }
type Key = 'left' | 'right' | 'jump';
/** Two presses to the same side within this time are a dive; so long is a wish for one kept until the feet are down. */
const TWICE_MS = 260, WISH_MS = 140;

/**
 * Volleyball on the beach, one against one (rules and the computer's player in lib/games/volley.ts, the picture in
 * volleyView.ts). Two thumbs or a few keys: run left and right, and jump. Alone nothing leaves the device, so it also
 * works with no connection; a match between two people runs over the line between their devices (lib/volleySession.ts).
 */
function VolleyGame({ onClose, match, onMatch, onSeek, grown }: { onClose: () => void; /** The player is 18 or older by their own date of birth: they may choose how the match looks. Nobody else is told of it. */ grown?: boolean; onChallenge?: () => void; match?: MatchRun; onMatch?: () => void; onSeek?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  // Which look is drawn on this device; the other player of a match has their own.
  const [chosen, setLook] = useState<Look>('classic'), look: Look = grown ? chosen : 'classic';
  const game = useRef<Game | null>(null);
  const kept = useRef<Kept>(keptFrom(null));
  const paused = useRef(false);
  const note = useRef('');
  const noteAt = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  // What is held: the keys, the pad under the left thumb (-1, 0 or 1) and the jump button.
  const keys = useRef(new Set<Key>());
  const pad = useRef(0);
  const leap = useRef(false);
  // When the jump was pressed last: a press a moment before the feet are down still counts.
  const leapAt = useRef(-1e9);
  // The last press to a side, and the dive that is wanted.
  const side = useRef({ dir: 0, at: -1e9 });
  const wish = useRef({ dir: 0, at: -1e9 });
  const toSide = (dir: number) => { const now = performance.now(), l = side.current; if (l.dir === dir && now - l.at < TWICE_MS) { wish.current = { dir, at: now }; side.current = { dir: 0, at: -1e9 }; } else side.current = { dir, at: now }; };
  const press = () => { leap.current = true; leapAt.current = performance.now(); };
  const knob = useRef<HTMLDivElement>(null);
  const session = useRef<VolleySession | null>(null);

  const rival = () => { const s = session.current, g = game.current; return s && g && s.slots.length ? s.nameOf(s.slots[1 - g.me]) : 'The computer'; };
  const show = () => {
    const ses = session.current, lobby = ses?.phase === 'lobby';
    // Before a match between people there is no game yet: the picture behind the line-up is the empty court.
    const g = (ses ? ses.game : null) ?? game.current ?? (ses ? newGame('easy', ['net', 'net']) : null); if (!g) return;
    game.current = g;
    const k = kept.current, over = g.phase === 'over';
    const n: Hud = {
      phase: g.phase, paused: paused.current, mine: g.score[g.me], theirs: g.score[1 - g.me], serving: g.server === g.me, level: g.level, best: k.best[g.level], wins: k.wins[g.level], score: over ? scoreOf(g) : 0, won: g.winner === g.me, note: note.current,
      net: ses?.phase ?? '', who: lobby ? ses!.roster().map((p) => ses!.nameOf(p.id)) : [], host: !!lobby && ses!.host(), err: ses?.error ?? '', rival: rival(), waiting: !!ses?.waiting, walkover: !!ses?.walkover,
    };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((q) => (q === 'who' ? h.who.join('\n') === n.who.join('\n') : h[q] === n[q])) ? h : n));
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const padTo = (v: number) => { pad.current = v; const k = knob.current; if (k) { k.dataset.dir = v < 0 ? 'l' : v > 0 ? 'r' : ''; } };
  const letGo = () => { keys.current.clear(); padTo(0); leap.current = false; leapAt.current = side.current.at = wish.current.at = -1e9; };
  const pause = (on: boolean) => { const g = game.current; if (match) { if (on) letGo(); return; } if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) letGo(); show(); };
  const fresh = (level: Level = kept.current.level) => {
    if (level !== kept.current.level) { kept.current.level = level; secureSet(KEY, kept.current).catch(() => {}); }
    game.current = newGame(level); paused.current = false; note.current = ''; letGo(); view.current?.reset();
    if (import.meta.env.DEV) (window as unknown as { __volley?: unknown }).__volley = game;
    show(); canvas.current?.focus();
  };
  /** A press on anything that moves the player starts a waiting match and ends a pause. */
  const wakeUp = () => { const g = game.current; if (match || !g || g.phase === 'over') return; if (paused.current) pause(false); if (g.phase === 'ready') { begin(g); sfx('start'); say('Your serve: jump into the ball'); show(); } };

  useEffect(() => {
    if (match) {
      if (grown) secureGet<unknown>(KEY).catch(() => undefined).then((k) => { kept.current = keptFrom(k); setLook(kept.current.look); });
      const ses = match.open(() => show());
      session.current = ses;
      if (import.meta.env.DEV) Object.assign(window, { __volleyMatch: ses, __volley: game });
      show();
      return () => { ses.close(); session.current = null; };
    }
    let live = true;
    secureGet<unknown>(KEY).catch(() => undefined).then((k) => { if (!live) return; kept.current = keptFrom(k); if (grown) setLook(kept.current.look); fresh(); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    let v: View | null = null, gone = false;
    const use = (made: View) => { if (!gone) view.current = v = made; };
    // The painted beach is downloaded when it is wanted; without it (no connection yet) the match looks as always.
    if (look === 'beach') import('./volleyBeach').then(async (m) => { await m.loadBeach(); if (!gone) use(m.volleyBeach(cv)); }).catch(() => { if (!gone) use(volleyView(cv)); });
    else use(volleyView(cv));
    let raf = 0, last = 0, carry = 0;
    const sized = new ResizeObserver(() => v?.fit()); sized.observe(cv);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ses = session.current;
      if (ses?.game && ses.game !== game.current) { game.current = ses.game; v?.reset(); say(ses.game.me ? 'You play on the right' : 'You play on the left'); sfx('start'); }
      const g = game.current; if (!g) { last = now; return; }
      // A long gap (the tab was in the background) must not let anything jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      const may = !ses || ses.ready(now), on = g.phase !== 'ready' && !paused.current && may, was = g.phase;
      if (on) {
        const k = keys.current;
        let input: Input = { dir: Math.max(-1, Math.min(1, (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0) + pad.current)), jump: k.has('jump') || leap.current || now - leapAt.current < WISH_MS, dive: now - wish.current.at < WISH_MS ? wish.current.dir : 0 };
        // For tests: the computer in the player's place.
        if (import.meta.env.DEV && (window as unknown as { __volleyPilot?: Level }).__volleyPilot) input = think(g, g.me, Math.random, (window as unknown as { __volleyPilot: Level }).__volleyPilot);
        const out: Happened = {};
        carry = run(g, carry + dt * pace(g), input, Math.random, out);
        if (out.dive?.includes(g.me)) wish.current.at = -1e9;
        ses?.tick(now, out);
        hear(g, out);
      } else carry = 0;
      // What the other device told since the last frame sounds and looks like what happened here.
      if (ses) { const h = ses.heard; ses.heard = {}; hear(g, h); }
      if (note.current && now - noteAt.current > (g.stage === 'rest' ? 1500 : 2600)) note.current = '';
      if (g.phase !== was || on || ses) show();
      if (ses?.game) shifted(g, ses, () => v?.draw(g, may ? dt : 0, now, ses.names())); else v?.draw(g, paused.current ? 0 : dt, now);
    };
    /** Draws with the ball and the players where they are shown: a correction from the other device is a short glide. */
    const shifted = (g: Game, ses: VolleySession, draw: () => void) => {
      const all = [[g.ball, ses.shift.ball], [g.players[0], ses.shift.players[0]], [g.players[1], ses.shift.players[1]]] as const, was = all.map(([o]) => [o.x, o.y]);
      for (const [o, s] of all) { o.x += s.x; o.y += s.y; }
      draw();
      all.forEach(([o], i) => { [o.x, o.y] = was[i]; });
    };
    const hear = (g: Game, out: Happened) => {
      v?.happened(g, out);
      if (out.over) {
        const won = g.winner === g.me;
        // A match between people has its result in the chat: no best score and no hall of fame from it.
        if (!session.current) {
          const k = kept.current, sc = scoreOf(g);
          if (won) k.wins[g.level]++;
          k.best[g.level] = Math.max(k.best[g.level], sc); secureSet(KEY, k).catch(() => {});
          fameDone('volley', g.level, sc);
        }
        sfx(won ? 'win' : 'over'); note.current = ''; letGo(); show();
        return;
      }
      if (out.point) {
        const mine = out.point.to === g.me;
        sfx(mine ? 'score' : 'pop');
        say(out.point.why === 'touches' ? (mine ? 'Four touches over there: your point' : 'Four touches: their point') : mine ? 'Your point!' : 'Their point');
        if (!mine) try { navigator.vibrate?.(30); } catch { /* not on this device */ }
      } else if (out.hit) { sfx('bounce'); /* The words must not hide the flying ball. */ note.current = ''; } else if (out.net || out.wall) sfx('wall'); else if (out.dive || out.jump?.includes(g.me)) sfx('jump'); else if (out.sand && g.stage !== 'rest') sfx('land');
      if (out.serve !== undefined && out.serve === g.me) say('Your serve');
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: A and D or the left and right arrows run (twice quickly: dive), W, the up arrow or Space jumps,
    // S or the down arrow dives to the side that is held, else towards the ball. P pauses.
    const which = (e: KeyboardEvent) => ({ ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'jump', w: 'jump', ' ': 'jump' } as Record<string, Key>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = which(e);
      if (k && !(e.key === ' ' && t?.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) { wakeUp(); keys.current.add(k); if (k !== 'jump') toSide(k === 'left' ? -1 : 1); } return; }
      if (keyOf(e) === 's' || e.key === 'ArrowDown') {
        e.preventDefault(); const g = game.current; if (e.repeat || !g || g.phase !== 'play' || paused.current) return;
        const held = (keys.current.has('right') ? 1 : 0) - (keys.current.has('left') ? 1 : 0);
        wish.current = { dir: held || (g.ball.x < g.players[g.me].x ? -1 : 1), at: performance.now() }; return;
      }
      if (!e.repeat && keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const k = which(e); if (k) keys.current.delete(k); };
    const away = () => pause(true), hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);
    // The court and the pads take every touch for themselves: a thumb must not scroll the page or go back.
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.gover')) e.preventDefault(); }, menu = (e: Event) => e.preventDefault();
    const own = [el, el.parentElement?.querySelector<HTMLElement>('.vbpads')].filter((x): x is HTMLElement => !!x);
    for (const x of own) { x.addEventListener('touchstart', stop, { passive: false }); x.addEventListener('touchmove', stop, { passive: false }); x.addEventListener('contextmenu', menu); }
    cv.focus();
    return () => {
      gone = true; cancelAnimationFrame(raf); sized.disconnect(); view.current = null;
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      for (const x of own) { x.removeEventListener('touchstart', stop); x.removeEventListener('touchmove', stop); x.removeEventListener('contextmenu', menu); }
    };
  }, [!hud, look]);

  const lookTo = (l: Look) => { if (l === look) return; sfx('tap'); kept.current.look = l; secureSet(KEY, kept.current).catch(() => {}); setLook(l); };

  // The pad: the half under the thumb says which way, and the thumb may slide from one to the other. Near the middle
  // the steps are slow, to stand exactly under the ball.
  const slide = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); const v = (e.clientX - r.left - r.width / 2) / (r.width * 0.25); padTo(Math.sign(v || 1) * Math.max(0.35, Math.min(1, Math.abs(v)))); };
  const grab = (e: React.PointerEvent) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } wakeUp(); };
  const padOff = () => padTo(0), leapOff = () => { leap.current = false; };
  const over = hud?.phase === 'over', arrow = (d: string) => <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
  const playing = !match || hud?.net === 'match';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal volley" onClick={(e) => e.stopPropagation()} data-volley={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-score={hud ? `${hud.mine}:${hud.theirs}` : ''} data-look={look} data-level={match ? undefined : hud?.level} data-won={over ? String(hud!.won) : undefined} data-net={match ? hud?.net ?? '' : undefined}>
        <GameHead game="volley" counted={!match} fameOpt={hud?.level ?? 'easy'} duel={!!match} title={match ? 'Volleyball for two' : 'Volleyball'} about={<>{match ? 'A match between two people from this chat, each on their own device. Whoever came first starts it. Where the ball and the players are goes from device to device end-to-end encrypted, through the same server that carries calls; it sees who is in the match, not the match. Points are what each device reports. Under the court there is a chat and a voice call for the people in this match only; nothing of them is kept. If one of you is gone for a while, the match waits; whoever does not come back loses. ' : ''}Beach volleyball, one against one. Run and jump on your side of the net and play the ball with your head. It flies off from where it meets you: under the ball it goes straight up, a little behind it over the net, and a jump into it makes it faster. You may touch it three times before it has to be over the net; the lights under the board count. It may bounce off the net and off the edges of the picture. When it falls into the sand, or somebody touches it a fourth time, the other side gets the point and serves. The first with {WIN} points wins, with two more than the other side, or with {LAST} at the latest. For a ball that is too far, dive: a leap to the side that ends in the sand. It sends the ball up, but you lie there for a moment. On a computer: A and D or the arrows run, W, the up arrow or Space jumps, S or the down arrow dives (or press a side twice), P pauses. On a phone the left thumb runs and dives with a double tap, and the right thumb jumps. {match ? '' : 'The other player is the computer, at three levels. On Easy and Medium the ball is slower, a ring in the sand shows where it comes down, and your touch is helped over the net; on Hard you are on your own. A clear and quick win brings the most points. Your best score stays on this device; nothing is sent.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            {!match && <div className="seg vblevels" role="radiogroup" aria-label="Level">
              {LEVELS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={hud.level === l.id} name={`vb-level-${l.id}`} className={hud.level === l.id ? 'on' : ''} onClick={() => { if (l.id !== hud.level) { sfx('tap'); fresh(l.id); } }}>{l.name}</button>)}
            </div>}
            {grown && <div className="seg vblevels vblooks" role="radiogroup" aria-label="Style">
              {LOOKS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={look === l.id} name={`vb-look-${l.id}`} className={look === l.id ? 'on' : ''} onClick={() => lookTo(l.id)}>{l.name}</button>)}
            </div>}
            <div className="garea vbarea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Volleyball on the beach. You have ${hud.mine}, ${hud.rival === 'The computer' ? 'the computer' : hud.rival} ${hud.theirs}.`} onPointerDown={(e) => { const on = game.current?.phase === 'play' && !paused.current; wakeUp(); canvas.current?.focus(); if (on && e.pointerType === 'touch') leapAt.current = performance.now(); }} />
                {hud.note && !over && playing && !hud.waiting && <div className="gnote" data-vbnote>{hud.note}</div>}
                {!match && !over && (hud.paused || hud.phase === 'ready') && <div className="ghint">{hud.paused ? 'Paused. Tap or press a key to go on' : 'Tap or press a key to play'}</div>}
                {match && hud.waiting && !over && hud.net === 'match' && <div className="ghint" data-vbwait>Waiting for {hud.rival}…</div>}
                {match && hud.net !== 'match' && (
                  <div className="gover vbover" data-lobby={hud.net}>
                    {hud.net === 'joining' && <b>Joining the match…</b>}
                    {hud.net === 'lobby' && <>
                      <b>{hud.who.length > 1 ? 'Both are here' : 'Waiting for the other one'}</b>
                      <ol className="vbrows">{[0, 1].map((i) => <li key={i} className={hud.who[i] === 'You' ? 'me' : ''}><i className={hud.who[i] ? '' : 'none'} /><span>{hud.who[i] ?? 'Nobody yet'}</span></li>)}</ol>
                      {hud.who.length > 1 && hud.host && <button name="vb-start" onClick={() => { sfx('tap'); session.current?.start(); countPlayLater('volley'); }}><Lbl d={G.play}>Start the match</Lbl></button>}
                      {hud.who.length > 1 && !hud.host && <span className="small">{hud.who[0] === 'You' ? 'You start' : `${hud.who[0]} starts`} the match.</span>}
                      <span className="small muted">{hud.who.length > 1 ? 'Who stands on which side is drawn by lot.' : 'They join from the card in the chat.'}</span>
                    </>}
                    {hud.net === 'full' && <><b>This match is full</b><span>Two people are already in it.</span></>}
                    {hud.net === 'late' && <><b>This match has already started</b><span>Ask for a new one in the chat.</span></>}
                    {hud.net === 'lost' && <><b>The connection was lost</b><span>The match goes to the other one.</span></>}
                    {hud.net === 'error' && <><b>The match could not be joined</b><span>{hud.err.replace('Races', 'Matches')}</span></>}
                    {(hud.net === 'full' || hud.net === 'late' || hud.net === 'lost' || hud.net === 'error') && <button name="vb-leave" onClick={onClose}>Back to the chat</button>}
                  </div>
                )}
                {over && playing && (
                  <div className="gover vbover">
                    <b>{hud.won ? 'You win!' : `${hud.rival} wins`}</b>
                    <span className="vbresult">{hud.mine} : {hud.theirs}</span>
                    {hud.walkover && <span className="small">{hud.won ? `${hud.rival} is gone.` : 'You were gone for too long.'}</span>}
                    {!match && <span>Score {hud.score}{hud.score && hud.score === hud.best ? ' · your best' : ''}</span>}
                    {match ? <button name="vb-leave" onClick={onClose}>Back to the chat</button> : <button name="vb-again" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>Play again</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="vbpads">
              <div className="vbpad" ref={knob} data-vbpad role="group" aria-label="Run left or right" onPointerDown={(e) => { grab(e); slide(e); if (Math.abs(pad.current) > 0.6) toSide(Math.sign(pad.current)); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) slide(e); }} onPointerUp={padOff} onPointerCancel={padOff} onLostPointerCapture={padOff}><span>{arrow('M15 5l-7 7 7 7')}</span><span>{arrow('M9 5l7 7-7 7')}</span><small aria-hidden="true">Double tap: dive</small></div>
              <span className="grow" />
              <button type="button" name="vb-jump" className="vbjump" tabIndex={-1} aria-label="Jump" onPointerDown={(e) => { grab(e); press(); }} onPointerUp={leapOff} onPointerCancel={leapOff} onLostPointerCapture={leapOff}>{arrow('M5 14l7-7 7 7')}<span>Jump</span></button>
            </div>
            {match && session.current?.room && (hud.net === 'lobby' || hud.net === 'match') && <GameTalk room={session.current.room} where="on the beach" />}
            <div className="gstatus vbkeys" aria-live="polite">{over ? '' : 'A and D or the arrows run, W, the up arrow or Space jumps, S or the down arrow dives. At most three touches, then over the net.'}</div>
            {!match && <div className="gstats vbstats">
              <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best || '–'}</b></div>
              <div className="gstat"><span className="small muted">Wins</span><b data-wins>{hud.wins}</b></div>
              <span className="grow" />
              <div className="gameacts">
                <button name="vb-new" className="secondary" aria-label="New match" title="New match" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New</Lbl></button>
                <button name="vb-pause" className="secondary" disabled={hud.phase !== 'play'} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
              </div>
            </div>}
            {!match && (onMatch || onSeek) && <div className="gameacts vbpeople">
              {onMatch && <button name="vb-match" className="secondary" onClick={() => { pause(true); onMatch(); }}><Lbl d={G.duel}>Play a friend</Lbl></button>}
              {onSeek && <button name="vb-seek" className="secondary" title="Find somebody to play with" onClick={() => { pause(true); onSeek(); }}><Lbl d={I.group}>Find a player</Lbl></button>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Volley = withRules('volley', VolleyGame);
