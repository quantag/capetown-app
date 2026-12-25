// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { CLOSE_S, LIVES, MINERS, NAMES, WINS, keptFrom, newGame, pilot, run, standings, step, type Dir, type Game, type Happened, type Kept } from '../lib/games/bomber';
import { keyOf } from '../lib/games/keys';
import { sfx } from '../lib/gameSound';
import { secureGet, secureSet } from '../lib/storage';
import { countPlayLater } from '../lib/plays';
import { G, GameHead, Lbl } from './GameKit';
import { I } from './icons';
import { withRules } from './Rules';
import { GameTalk } from './GameTalk';
import { minerPic } from './bomberArt';
import { bomberView, type View } from './bomberView';
import type { BomberSession, Phase } from '../lib/bomberSession';

const KEY = 'bomber';
interface Hud { phase: Game['phase']; paused: boolean; round: number; score: number; best: number; lives: number; bombs: number; reach: number; shoes: number; alive: string; wins: string; winner: number; last: number; me: number; count: number; note: string; t: number; roof: boolean; net: Phase | ''; who: string; host: boolean; err: string }
/**
 * A match between people: how to join it. The line to the others is made by whoever opens the window (ui/Race.tsx),
 * so that this file needs nothing of the messenger and the public games pages stay light.
 */
export interface MatchRun { open: (onChange: () => void) => BomberSession }
/** How far (in screen pixels) the thumb must lean before the miner walks, and how far the stick lets itself be pulled. */
const PLAY = 9, PULL = 40;

let heads: string[] | null = null;
/** The four faces for the line over the field, cut out of the miners' pictures. */
const faces = () => (heads ??= NAMES.map((_, i) => { const p = minerPic(i, 2, 0), c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d')!.drawImage(p, 3, 1, 20, 20, 0, 0, 20, 20); return c.toDataURL(); }));

/**
 * Bomber, four miners in a maze of steel blocks and crates (rules and the computer's miners in lib/games/bomber.ts,
 * the picture in bomberView.ts and bomberArt.ts). On a computer the arrows or W A S D walk and Space lays a charge;
 * on a phone the left thumb has a stick and the right one the button. Alone nothing leaves the device, so it also
 * works with no connection; a match between people runs over the line between their devices (lib/bomberSession.ts).
 */
function BomberGame({ onClose, match, onMatch, onSeek }: { onClose: () => void; match?: MatchRun; onMatch?: () => void; onSeek?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const kept = useRef<Kept | undefined>(undefined);
  const paused = useRef(false);
  const note = useRef(''), noteAt = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLElement>(null);
  const view = useRef<View | null>(null);
  // What is held: the arrow keys, the newest last; the stick; and whether a charge was asked for.
  const keys = useRef<Dir[]>([]);
  const stick = useRef<{ dir: Dir; alt: Dir }>({ dir: -1, alt: -1 });
  const drop = useRef(false);
  const session = useRef<BomberSession | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  /** Who plays miner `i`, in words. */
  const nameOf = (i: number): string => { const g = game.current; if (g && i === g.me) return 'You'; const s = session.current; return s ? (s.slots[i] ? s.nameOf(s.slots[i]) : `${NAMES[i]} (computer)`) : NAMES[i]; };
  const show = () => {
    const ses = session.current, g = (ses ? ses.game : null) ?? game.current; if (!g) return;
    game.current = g;
    const m = g.who[g.me], lobby = ses?.phase === 'lobby';
    if (!ses) best.current = Math.max(best.current, g.score);
    const n: Hud = {
      phase: g.phase, paused: paused.current, round: g.round, score: g.score, best: best.current, lives: g.lives, bombs: m.bombs, reach: m.reach, shoes: m.shoes, alive: g.who.map((q) => (q.alive ? 1 : 0)).join(''), wins: g.wins.join(''), winner: g.winner, last: g.last, me: g.me,
      count: g.phase === 'play' && g.t < 0 ? Math.min(3, Math.ceil(-g.t)) : 0, note: note.current, t: Math.max(0, Math.floor(g.t)), roof: g.t > CLOSE_S,
      net: ses?.phase ?? '', who: lobby ? JSON.stringify(ses!.roster().map((p) => ses!.nameOf(p.id))) : '[]', host: !!lobby && ses!.host(), err: ses?.error ?? '',
    };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const keep = () => { if (match) return; const k = { best: best.current, game: kept.current }; saving.current = saving.current.then(() => secureSet(KEY, k)).catch(() => {}); };
  const stickOff = () => { stick.current = { dir: -1, alt: -1 }; if (knob.current) knob.current.style.transform = ''; };
  const letGo = () => { keys.current = []; drop.current = false; stickOff(); };
  const pause = (on: boolean) => { const g = game.current; if (match) { if (on) letGo(); return; } if (!g || paused.current === on || (on && g.phase !== 'play' && g.phase !== 'won')) return; paused.current = on; if (on) letGo(); show(); };
  const fresh = (from?: Kept) => {
    game.current = newGame(Math.random, undefined, 0, from); paused.current = false; note.current = ''; letGo(); setAsk(false); view.current?.reset();
    kept.current = from;
    if (import.meta.env.DEV) (window as unknown as { __bomber?: unknown }).__bomber = game;
    show(); canvas.current?.focus();
  };
  /** A press on anything that plays starts a waiting game and ends a pause. */
  const wakeUp = () => { const g = game.current; if (match || !g || g.phase === 'over') return; if (paused.current) pause(false); if (g.phase === 'ready') { g.phase = 'play'; g.t = 0; sfx('start'); setAsk(false); show(); } };
  const press = () => { wakeUp(); drop.current = true; };

  useEffect(() => {
    if (match) {
      // In the line-up there is no match yet: the field behind it is the one of a game alone.
      game.current = newGame(Math.random, ['net', 'net', 'net', 'net']);
      const ses = match.open(() => show());
      session.current = ses;
      if (import.meta.env.DEV) Object.assign(window, { __bomberMatch: ses, __bomber: game });
      show();
      return () => { ses.close(); session.current = null; };
    }
    let live = true;
    secureGet<unknown>(KEY).catch(() => undefined).then((k) => { if (!live) return; const s = keptFrom(k); best.current = s.best; fresh(s.game); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const v = bomberView(cv); view.current = v;
    let raf = 0, last = 0, carry = 0, counted = 0;
    const hear = (g: Game, out: Happened) => {
      v.happened(g, out);
      const name = (i: number) => nameOf(i).replace(/ \(computer\)$/, ''), me = g.me, mine = out.out?.find((o) => o.i === me);
      if (mine) { sfx('hurt'); try { navigator.vibrate?.([60, 40, 90]); } catch { /* not on this device */ } say(mine.by === me ? 'Your own bomb!' : mine.by < 0 ? 'The roof came down on you' : `${name(mine.by)} got you`); }
      else if (out.saved?.includes(me)) { sfx('nope'); say('Your shield is gone'); }
      else if (out.got?.some((q) => q.i === me)) sfx('coin');
      if (out.boom?.length) sfx('boom'); else if (out.fell?.length) sfx('land'); else if (out.bomb?.some((b) => b.by === me)) sfx('place'); else if (out.out?.some((o) => o.i !== me)) sfx('stomp');
      const hit = out.out?.find((o) => o.by === me && o.i !== me); if (hit && !mine) say(`You got ${name(hit.i)}!`);
      if (out.over) {
        if (!session.current) { best.current = Math.max(best.current, g.score); kept.current = undefined; keep(); if (g.score > 0) fameDone('bomber', '', g.score); }
        sfx(g.winner === me ? 'win' : 'over'); letGo();
      } else if (out.won) { if (g.last === me) sfx('level'); note.current = ''; if (!session.current) { kept.current = g.lives > 0 ? { round: g.last === me ? g.round + 1 : g.round, score: g.score, lives: g.lives } : undefined; keep(); } }
      if (out.next) { v.reset(); note.current = ''; }
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ses = session.current;
      if (ses?.game && ses.game !== game.current) { game.current = ses.game; v.reset(); }
      const g = game.current; if (!g) { last = now; return; }
      // A long gap (the tab was in the background) must not let anybody jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      if (!paused.current && (g.phase === 'play' || g.phase === 'won')) {
        const k = keys.current, s = stick.current;
        const held: { dir: Dir; alt: Dir } = k.length ? { dir: k[k.length - 1], alt: k.length > 1 ? k[k.length - 2] : -1 } : s;
        const out: Happened = {};
        carry += dt;
        // For tests: the computer in the player's place.
        if (import.meta.env.DEV && (window as unknown as { __bomberPilot?: boolean }).__bomberPilot) { for (; carry >= 1 / 60; carry -= 1 / 60) step(g, g.phase === 'play' && g.t >= 0 && g.who[g.me].alive ? pilot(g, g.me, Math.random) : { dir: -1, bomb: false }, Math.random, out); }
        else { const had = carry; carry = run(g, carry, { ...held, bomb: drop.current }, Math.random, out); if (had >= 1 / 60) drop.current = false; }
        if (ses) {
          ses.tick(now, out);
          // What the other devices told since the last frame sounds and looks like what happened here.
          const h = ses.heard; ses.heard = {};
          for (const w of ['bomb', 'boom', 'broke', 'got', 'out', 'saved', 'fell'] as const) if (h[w]) (out as Record<string, unknown[]>)[w] = [...((out[w] ?? []) as unknown[]), ...(h[w] as unknown[])];
          out.won ||= h.won; out.next ||= h.next; out.over ||= h.over;
        }
        const count = g.phase === 'play' && g.t < 0 ? Math.ceil(-g.t) : 0;
        if (count !== counted) { if (count > 0 && count < 4) sfx('tap'); else if (!count) sfx('start'); counted = count; }
        hear(g, out);
        if (note.current && now - noteAt.current > 2200) note.current = '';
        show();
      } else carry = 0;
      v.frame(g, now, paused.current, ses?.game ? ses.names() : undefined);
    };
    raf = requestAnimationFrame(frame);

    // Keys: the arrows or W A S D walk (two held at once: the newest, or the other one where that is blocked), Space
    // or Enter lays a charge, P pauses.
    const dirOf = (e: KeyboardEvent) => ({ ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3 } as Record<string, Dir>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = dirOf(e);
      if (d !== undefined) { e.preventDefault(); if (!e.repeat) { wakeUp(); keys.current = [...keys.current.filter((x) => x !== d), d]; } return; }
      if ((e.key === ' ' || e.key === 'Enter') && t?.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) press(); return; }
      if (!e.repeat && keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const d = dirOf(e); if (d !== undefined) keys.current = keys.current.filter((x) => x !== d); };
    const away = () => pause(true), hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);
    // The field and the controls take every touch for themselves: a thumb must not scroll the page or start the browser's "back" gesture.
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.gover')) e.preventDefault(); }, menu = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false }); el.addEventListener('contextmenu', menu);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); view.current = null;
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop); el.removeEventListener('contextmenu', menu);
    };
  }, [!hud]);

  // The stick: the thumb may land anywhere on the left side (or on the field) and leans from there. It comes along when it is pulled far.
  const from = useRef({ x: 0, y: 0 });
  const lean = (e: React.PointerEvent) => {
    let x = e.clientX - from.current.x, y = e.clientY - from.current.y; const far = Math.hypot(x, y);
    if (far > PULL) { from.current.x += x * (1 - PULL / far); from.current.y += y * (1 - PULL / far); x *= PULL / far; y *= PULL / far; }
    if (knob.current) knob.current.style.transform = `translate(${x * 0.8}px, ${y * 0.8}px)`;
    if (far < PLAY) { stick.current = { dir: -1, alt: -1 }; return; }
    const h: Dir = x > 0 ? 1 : 3, u: Dir = y > 0 ? 2 : 0, ax = Math.abs(x), ay = Math.abs(y);
    // The way that is on already keeps a small lead, so that a thumb on the diagonal does not flutter.
    const flat = ax * (stick.current.dir === h ? 1.25 : 1) > ay * (stick.current.dir === u ? 1.25 : 1);
    stick.current = flat ? { dir: h, alt: ay > ax * 0.45 ? u : -1 } : { dir: u, alt: ax > ay * 0.45 ? h : -1 };
  };
  const onStick = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === 'mouse' && e.currentTarget.tagName === 'CANVAS') { wakeUp(); canvas.current?.focus(); return; } try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } from.current = { x: e.clientX, y: e.clientY }; wakeUp(); lean(e); },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) lean(e); },
    onPointerUp: stickOff, onPointerCancel: stickOff, onLostPointerCapture: stickOff,
  };
  const over = hud?.phase === 'over', who: string[] = hud ? JSON.parse(hud.who) : [], playing = !match || hud?.net === 'battle';
  const order = over && match && game.current ? standings(game.current) : [];
  const banner = !hud || over || hud.phase !== 'won' ? '' : hud.last < 0 ? (match ? 'Nobody is left' : hud.lives > 0 ? `${hud.lives} ${hud.lives === 1 ? 'life' : 'lives'} left` : 'No life left') : hud.last === hud.me ? (match ? 'You won this round!' : `Round ${hud.round} is yours!`) : `${nameOf(hud.last).replace(/ \(computer\)$/, '')} won this round`;
  const status = !hud || over ? '' : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Arrows or W A S D walk, Space lays a bomb. Then run!' : hud.roof ? 'The roof is coming down: get to the middle.' : 'Break the crates, pick up what they hide, and be the last one standing.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal bomber" onClick={(e) => e.stopPropagation()} data-bomber={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-round={hud?.round ?? ''} data-lives={hud?.lives ?? ''} data-won={over ? String(hud!.winner === hud!.me) : undefined} data-net={match ? hud?.net ?? '' : undefined}>
        <GameHead game="bomber" counted={!match} fameOpt="" duel={!!match} title={match ? 'Bomber with friends' : 'Bomber'} about={<>{match ? `A match between people: up to four from this chat, each on their own device. Whoever came first starts it; the computer plays the miners that stay empty. Whoever wins ${WINS} rounds first wins the match. Where the miners are goes from device to device end-to-end encrypted, through the same server that carries calls; it sees who is in the match, not the match. Hits are what each device reports. Under the field there is a chat and a voice call for the people in this match only; nothing of them is kept. ` : ''}Lay a bomb and run: after two seconds its fire goes along the corridors, up to the next steel block. It breaks crates, sets off other bombs, and knocks out everybody it reaches, you too. Some crates hide a find: +1 is one more bomb at a time, the flame makes the fire longer, the arrows make you faster, the shield saves you once. The last one standing wins the round. After a minute and a quarter the roof comes down from the edges to the middle. On a computer: the arrows or W A S D walk, Space lays a bomb, P pauses. On a phone: the left thumb walks, the right thumb lays the bomb. {match ? '' : 'You have three lives, and the computer’s three miners get better from round to round. The game and your best score stay on this device; nothing is sent.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="gstats bmstats">
              <div className="gstat"><span className="small muted">Round</span><b data-round-no>{hud.round}</b></div>
              {!match && <><div className="gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              <div className="gstat bmbest"><span className="small muted">Best</span><b data-best>{hud.best}</b></div></>}
              <div className="bmfaces">{faces().map((f, i) => <span key={i} className={`${hud.alive[i] === '1' ? '' : 'out'}${i === hud.me ? ' me' : ''}`} title={nameOf(i)}><img src={f} alt="" />{match && <b>{hud.wins[i]}</b>}</span>)}</div>
              <span className="grow" />
              {!match && <div className="glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>}
            </div>
            <div className="bmplay" ref={area}>
              <div className="garea bmarea">
                <div className="gfield">
                  <canvas ref={canvas} data-field tabIndex={0} role="img" aria-label={`Bomber, round ${hud.round}. ${hud.alive.split('1').length - 1} of ${MINERS} miners are standing.`} {...onStick} />
                  {hud.note && !over && !banner && <div className="gnote" data-bmnote>{hud.note}</div>}
                  {playing && !over && !!hud.count && !hud.paused && <div className="ghint bmcount" data-count={hud.count}>{hud.count}</div>}
                  {playing && banner && <div className="ghint" data-bmbanner>{banner}</div>}
                  {!match && !over && !banner && (hud.paused || hud.phase === 'ready') && <div className="ghint">{hud.paused ? 'Paused. Tap or press a key to go on' : `Round ${hud.round}. Tap or press a key`}</div>}
                  {match && hud.net !== 'battle' && (
                    <div className="gover bmover" data-lobby={hud.net}>
                      {hud.net === 'joining' && <b>Joining the match…</b>}
                      {hud.net === 'lobby' && <>
                        <b>{who.length > 1 ? `${who.length} players are here` : 'Waiting for the others'}</b>
                        <ol className="bgrows">{NAMES.map((n, i) => <li key={n} className={who[i] === 'You' ? 'me' : ''}><img src={faces()[i]} alt="" /><span>{who[i] ?? 'Computer'}</span></li>)}</ol>
                        {hud.host ? <button name="bm-start" onClick={() => { sfx('tap'); session.current?.start(); countPlayLater('bomber'); canvas.current?.focus(); }}><Lbl d={G.play}>{who.length > 1 ? 'Start the match' : 'Start against the computer'}</Lbl></button> : <span className="small">{who[0] === 'You' ? 'You start' : `${who[0]} starts`} the match.</span>}
                        <span className="small muted">{hud.host ? 'Others join from the card in the chat. ' : ''}First to win {WINS} rounds.</span>
                      </>}
                      {hud.net === 'full' && <><b>This match is full</b><span>Four people are already in it.</span></>}
                      {hud.net === 'late' && <><b>This match has already started</b><span>Ask for a new one in the chat.</span></>}
                      {hud.net === 'lost' && <><b>The connection was lost</b><span>The match goes on without this device.</span></>}
                      {hud.net === 'error' && <><b>The match could not be joined</b><span>{hud.err.replace('Races', 'Matches')}</span></>}
                      {(hud.net === 'full' || hud.net === 'late' || hud.net === 'lost' || hud.net === 'error') && <button name="bm-leave" onClick={onClose}>Back to the chat</button>}
                    </div>
                  )}
                  {over && playing && (
                    <div className="gover bmover">
                      <b>{match ? (hud.winner === hud.me ? 'You won the match!' : `${nameOf(hud.winner).replace(/ \(computer\)$/, '')} won the match`) : 'Game over'}</b>
                      {match ? <ol className="bgrows">{order.map((i) => <li key={i} className={i === hud.me ? 'me' : ''}><img src={faces()[i]} alt="" /><span>{nameOf(i)}</span><span className="muted">{hud.wins[i]} won</span></li>)}</ol> : <span>Round {hud.round} · Score {hud.score}</span>}
                      {match ? <button name="bm-leave" onClick={onClose}>Back to the chat</button> : <button name="bm-again" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New game</Lbl></button>}
                    </div>
                  )}
                </div>
              </div>
              <div className="bmpads">
                <div className="bmstick" data-bmstick role="group" aria-label="Walk" {...onStick}><span><i ref={knob} /></span></div>
                <button type="button" name="bm-bomb" className="bmbomb" tabIndex={-1} aria-label="Lay a bomb" onPointerDown={(e) => { e.preventDefault(); press(); }}>
                  <span><svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true"><circle cx="21" cy="29" r="14" fill="#1a2145" stroke="#10131c" strokeWidth="2.6" /><path d="M29 17l4-4 4 4-4 4z" fill="#8f9bb8" stroke="#10131c" strokeWidth="2.4" strokeLinejoin="round" /><path d="M35 14c1-5 4-6 7-5" fill="none" stroke="#f3c464" strokeWidth="2.8" strokeLinecap="round" /><path d="M42 3v4M46 9h-3M45 5l-2 2" stroke="#fff" strokeWidth="2" strokeLinecap="round" /><path d="M13 27c0-4 3-7 6-7" fill="none" stroke="#dfe8ff" strokeWidth="3" strokeLinecap="round" /></svg></span>
                </button>
              </div>
            </div>
            {match && session.current?.room && (hud.net === 'lobby' || hud.net === 'battle') && <GameTalk room={session.current.room} where="in the mine" />}
            <div className="bmhave" aria-label={`You have ${hud.bombs} bombs, fire of ${hud.reach} cells, speed ${hud.shoes}`}><span data-bombs={hud.bombs}>Bombs <b>{hud.bombs}</b></span><span data-reach={hud.reach}>Fire <b>{hud.reach}</b></span><span data-shoes={hud.shoes}>Speed <b>{hud.shoes + 1}</b></span></div>
            <div className="gstatus bmstatus" aria-live="polite">{status}</div>
            {!match && <div className="gameacts">
              {ask ? <><span className="small">Start over? This game is lost.</span><button name="bm-new-yes" className="danger" onClick={() => { fresh(); keep(); }}>Start over</button><button name="bm-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></> : <>
                <button name="bm-new" className="secondary" onClick={() => { sfx('tap'); if (!over && (hud.score > 0 || hud.round > 1)) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                <button name="bm-pause" className="secondary" disabled={hud.phase !== 'play' && hud.phase !== 'won'} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
                {onMatch && <button name="bm-match" className="secondary" onClick={() => { pause(true); onMatch(); }}><Lbl d={G.duel}>{onSeek ? 'Friends' : 'With friends'}</Lbl></button>}
                {onSeek && <button name="bm-seek" className="secondary" title="Find somebody to play with" onClick={() => { pause(true); onSeek(); }}><Lbl d={I.group}>Players</Lbl></button>}
              </>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}

export const Bomber = withRules('bomber', BomberGame);
