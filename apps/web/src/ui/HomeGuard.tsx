// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { keyOf } from '../lib/games/keys';
import { fameDone } from '../lib/fame';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { BAG, HEARTS, RECIPES, SPOTS, BOXES, act, begin, gameFrom, itemName, loadHomeGuard, near, newGame, nextNight, nothing, pick, recipeOf, run, saveHomeGuard, secured, send, type Game, type Happened, type Item, type Job, type Kept, type KeptGame } from '../lib/games/homeguard';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { Icon } from './icons';
import { withRules } from './Rules';
import { HomeGuardView } from './homeguardView';
import { thingURL, trainPicture } from './homeguardArt';

interface Hud { night: number; score: number; best: number; hearts: number; phase: Game['phase']; clock: number; police: number; safe: number; bag: string; picked: string; paused: boolean; note: string; chair: Game['chair']; job: string; left: number; pocket: number }
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const jobText = (j: Job | undefined) => (!j ? '' : j.at === 'box' ? 'Search' : j.at === 'spot' ? 'Set the trap' : j.at === 'chair' ? 'Take the chair' : j.at === 'bar' ? 'Block the door' : j.at === 'lock' ? 'Lock the window' : 'Call the police');
const BOOK = <path d="M5 4.500h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8.500h6" />;
const DOOR = <path d="M6 21V4h9v17M3 21h18M12 12.500h.01M18 8l3 3-3 3" />;

/**
 * Home Guard, the trap game for one player (rules and storage in lib/games/homeguard.ts, the picture in
 * ui/homeguardView.ts and ui/homeguardArt.ts). A tap on a thing sends the boy there and he does what can be done; on
 * a computer he also runs with the arrow keys or W A S D and acts with E or Space. Nothing leaves the device, so it
 * also works with no connection.
 */
function HomeGuardGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const [book, setBook] = useState(false);
  const [, drawn] = useState(0);
  const game = useRef<Game | null>(null);
  const kept = useRef<Kept>({ best: 0, found: [] });
  const paused = useRef(false);
  const note = useRef('');
  const noteAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const keys = useRef(new Set<string>());
  /** The game as it stood when this night began; closing the window in the middle of a night goes back to it. */
  const night = useRef<KeptGame & { n: number }>({ night: 1, score: 0, hearts: HEARTS, scared: 0, n: 0 });

  // As a challenge: the houses and the burglars come from the challenge's seed. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    if (!duel) kept.current.best = Math.max(kept.current.best, g.score);
    const n: Hud = { night: g.night, score: g.score, best: kept.current.best, hearts: g.hearts, phase: g.phase, clock: g.phase === 'prep' ? Math.max(0, Math.ceil(g.time)) : Math.floor(g.time), police: Math.ceil(g.police), safe: secured(g), bag: g.bag.join(' '), picked: g.picked.join(' '), paused: paused.current, note: note.current, chair: g.chair, job: jobText(g.boy.doing ? undefined : near(g)), left: g.burglars.filter((b) => b.mode !== 'gone').length, pocket: g.traps.filter(Boolean).length };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current; if (!g) return;
    if (duel) { if (!sent.current && g.phase !== 'over') duel.save(night.current); return; }
    const k = kept.current; k.game = g.phase === 'over' ? undefined : gameFrom(night.current);
    const copy = { ...k, found: [...k.found] };
    saving.current = saving.current.then(() => saveHomeGuard(copy)).catch(() => {});
  };
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const focus = () => canvas.current?.focus({ preventScroll: true });
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (g.phase !== 'prep' && g.phase !== 'siege')) return; paused.current = on; keys.current.clear(); show(); };
  /** Marks where a night begins: this is what is kept. `n` is how far the random numbers were before it was laid out. */
  const mark = (g: Game, n: number) => { night.current = { night: g.night, score: g.score, hearts: g.hearts, scared: g.scared, n }; keep(); };
  const fresh = () => { const n = rng.current?.n ?? 0; game.current = newGame(rnd); paused.current = false; note.current = ''; setAsk(false); sfx('start'); mark(game.current, n); show(); focus(); };
  const next = () => { const g = game.current; if (!g || g.phase !== 'night') return; const n = rng.current?.n ?? 0; nextNight(g, rnd); note.current = ''; sfx('start'); mark(g, n); show(); focus(); };
  const choose = (i: number) => { const g = game.current; if (!g || !g.bag[i] || paused.current) return; pick(g, i); sfx('pick'); show(); focus(); };
  const come = () => { const g = game.current; if (!g || g.phase !== 'prep') return; pause(false); const o = nothing(); begin(g, o); tell(g, o); show(); focus(); };
  const view = useRef<HomeGuardView | null>(null);

  /** Sounds, words and the notebook for what just happened. */
  const tell = (g: Game, o: Happened) => {
    view.current?.happened(g, o);
    if (o.found) {
      const f = o.found, name = BOXES[f.box].name;
      if (!f.item) { sfx('nope'); say(`Nothing in ${name}`.replace('in the bed', 'under the bed')); }
      else if (f.full) { sfx('nope'); say(`${itemName(f.item)}! But your bag is full`); }
      else { sfx('coin'); say(`${itemName(f.item)}!`); }
    }
    if (o.set) {
      const id = o.set.recipe, now = id && !kept.current.found.includes(id);
      if (now) { kept.current.found.push(id); keep(); }
      sfx(now ? 'star' : 'place'); say(id ? `${now ? 'New in your notebook: ' : ''}${o.set.name}!` : o.set.items.length === 2 ? 'These two do not work together here' : `${o.set.name} by itself: a small trap`);
    }
    if (o.secured) { sfx(o.secured === 'grab' ? 'pick' : 'key'); say(o.secured === 'grab' ? 'Push it to the front door' : o.secured === 'chair' ? 'The front door is blocked' : o.secured === 'lock' ? 'The window is locked' : g.phase === 'prep' ? 'The police come a while after the burglars' : 'The police are on their way'); }
    if (o.siege) { sfx('door'); say('They are here!'); }
    for (const h of o.hit) { sfx(h.trap.effect === 'fright' ? 'pulse' : h.trap.effect === 'bonk' ? 'boom' : h.trap.effect === 'slip' ? 'jump' : h.trap.effect === 'soak' ? 'pop' : 'stomp'); if (h.trap.power > 1) sfx('score'); }
    if (o.scared.length) sfx('line', 4);
    if (o.shut.length) sfx('wall');
    if (o.entered.length) sfx('slide');
    if (o.broke !== undefined) { sfx('boom'); say('He broke through!'); }
    if (o.police) { sfx('check'); say('The police are here!'); }
    if (o.caught !== undefined && !o.over) { sfx('hurt'); say('Caught! Keep away from them'); }
    if (o.stolen !== undefined && !o.over) { sfx('hurt'); say('One got away with a full sack'); }
    if (o.dawn) { sfx('level'); note.current = ''; }
    if (o.over) { sfx('over'); note.current = ''; if (duel) end(); else { fameDone('homeguard', '', g.score); keep(); } }
  };

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __homeguard?: unknown }).__homeguard = game; };
    const p = trainPicture(), ready = () => drawn((n) => n + 1);
    if (!p.complete) p.addEventListener('load', ready, { once: true });
    const from = (k: KeptGame | undefined) => { const n = rng.current?.n ?? 0; game.current = newGame(rnd, k); mark(game.current, n); hook(); show(); };
    if (duel) {
      const old = gameFrom(duel.saved as Partial<KeptGame> | undefined);
      rng.current = seeded(duel.seed, old ? Number((duel.saved as { n?: unknown }).n) || 0 : 0);
      // The notebook is the player's own, also in a challenge.
      loadHomeGuard().then((k) => { if (!live) return; kept.current = k; from(old); }).catch(() => { if (live) from(old); });
    } else loadHomeGuard().then((k) => { if (!live) return; kept.current = k; from(k.game); });
    return () => { live = false; p.removeEventListener('load', ready); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    const v = view.current = new HomeGuardView();
    let raf = 0, last = 0, carry = 0, seen: Game | null = null, nightSeen = 0, hot: Job | undefined, down = false, sentAt = 0;
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the game jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (g !== seen || g.night !== nightSeen) { seen = g; nightSeen = g.night; carry = 0; v.clear(); }
      if (!paused.current && (g.phase === 'prep' || g.phase === 'siege')) {
        const k = keys.current, o = nothing(), was = g.phase, clock = Math.ceil(g.time);
        carry = run(g, carry + dt, { x: (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0), y: (k.has('d') ? 1 : 0) - (k.has('u') ? 1 : 0) }, o);
        tell(g, o);
        if (was === 'prep' && g.phase === 'prep' && g.time <= 10 && Math.ceil(g.time) !== clock) sfx('tap');
      }
      if (note.current && t - noteAt.current > 2300) note.current = '';
      show();
      if (!paused.current) v.tick(dt);
      v.draw(c, { game: g, hot: g.boy.doing ? undefined : hot ?? near(g) });
    };
    raf = requestAnimationFrame(frame);

    const dirs: Record<string, string> = { ArrowLeft: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'u', w: 'u', ArrowDown: 'd', s: 'd' };
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const g = game.current; if (!g) return;
      const key = keyOf(e), dir = dirs[key];
      if (dir) { e.preventDefault(); if (g.phase === 'prep' || g.phase === 'siege') { if (paused.current && !el.parentElement?.querySelector('[data-hgbook]')) pause(false); keys.current.add(dir); } return; }
      if (e.repeat) return;
      if (/^[1-3]$/.test(key)) { choose(Number(key) - 1); return; }
      if (key === 'e' || ((key === ' ' || key === 'Enter') && t?.tagName !== 'BUTTON')) {
        e.preventDefault();
        if (g.phase === 'night') next(); else if (paused.current) { if (!el.parentElement?.querySelector('[data-hgbook]')) pause(false); } else { const o = nothing(); act(g, o); }
      } else if (key === 'p') pause(!paused.current);
    };
    const onUp = (e: KeyboardEvent) => { const d = dirs[keyOf(e)]; if (d) keys.current.delete(d); };
    const away = () => { keys.current.clear(); pause(true); };
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A tap on a thing: go there and do it. Anywhere else: go there; while the finger stays down he follows it.
    const point = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return v.at(e.clientX - r.left, e.clientY - r.top); };
    const press = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      const g = game.current; if (!g) return;
      if (paused.current) { pause(false); return; }
      if (g.phase !== 'prep' && g.phase !== 'siege') return;
      const p = point(e);
      if (!g.picked.length && g.chair !== 'held' && !v.hit(g, p)) {
        const s = SPOTS.findIndex((q, i) => !g.traps[i] && Math.hypot(q.x - p.x, q.y - p.y) < Math.max(34, 20 * v.scale));
        if (s >= 0) { if (g.bag.length === 1) pick(g, 0); else say(g.bag.length ? 'First pick one or two things from your bag' : 'First find something for a trap'); }
      }
      const job = v.hit(g, p);
      send(g, p, job); down = !job; sentAt = performance.now(); show();
    };
    const move = (e: PointerEvent) => {
      const g = game.current; if (!g) return;
      const p = point(e);
      if (e.pointerType === 'mouse') { hot = v.hit(g, p); cv.style.cursor = hot ? 'pointer' : 'default'; }
      if (down && !paused.current && performance.now() - sentAt > 110) { sentAt = performance.now(); send(g, p); }
    };
    const lift = () => { down = false; };
    const leave = () => { hot = undefined; };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', press); el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect(); view.current = null;
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', press); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave);
      window.removeEventListener('pointerup', lift); window.removeEventListener('pointercancel', lift);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over', bag = (hud?.bag ? hud.bag.split(' ') : []) as Item[], picked = hud?.picked ? hud.picked.split(' ').map(Number) : [];
  const two = picked.length === 2 ? recipeOf(bag[picked[0]], bag[picked[1]]) : undefined;
  const known = two && kept.current.found.includes(two.id) ? two : undefined;
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'No heart left.' : hud.phase === 'night' ? 'The house is quiet again.' : hud.paused ? 'Paused.'
    : hud.chair === 'held' ? 'Push the chair to the front door.'
    : picked.length ? `${picked.map((i) => itemName(bag[i])).join(' and ')}${known ? `: ${known.name}${known.door ? ', in a doorway' : ''}` : picked.length === 2 ? ' together. Now a dashed ring.' : ' alone, or add a second thing. Then a dashed ring.'}`
    : hud.phase === 'siege' ? (bag.length ? 'Keep away from them, lead them over your traps, set more.' : 'Keep away from them and lead them over your traps.')
    : bag.length >= BAG ? 'Your bag is full. Pick one or two things, then a place on the floor.'
    : bag.length ? 'Search on, or pick one or two things and then a place.' : 'Search the house: the small yellow signs show where.';
  const openBook = (on: boolean) => { if (on) pause(true); setBook(on); if (!on) { pause(false); focus(); } };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal homeguard" onClick={(e) => e.stopPropagation()} data-homeguard={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-night={hud?.night} data-hearts={hud?.hearts} data-bag={hud?.bag} data-traps={hud?.pocket} data-secured={hud?.safe} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="homeguard" duel={!!duel} title={duel ? 'Home Guard challenge' : 'Home Guard'} about={<>{duel ? 'A challenge: the same nights for everyone in the chat, with the same things in the same places and the same burglars. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}You are home alone and burglars are coming. Tracks in the snow show which way each of them will come in, and the bubble what he is after. Search the house for things (three fit in your bag), pick one or two of them and put them down as a trap at one of the dashed rings. Two things that fit together make a much better trap, and some only work in a doorway: your notebook keeps the ones you have found and has a hint for the rest. Block the front door with the chair, lock the kitchen window and call the police if you have time. Each trap takes away some of a burglar's nerve, the lights over his head; with none left he runs. If one touches you or gets away with his sack, you lose a heart. The big one breaks through what you have blocked, the masked one steps over traps made of a single thing. Tap where you want to go or what you want to do. On a computer the arrow keys or W A S D run, E or Space does what is near, and 1, 2, 3 pick from the bag. Your best score, the notebook and the running game stay on this device; a night you leave begins again.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="garea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Home Guard. Night ${hud.night}, score ${hud.score}.`} />
                <div className="hgtop">
                  <div className="hgpill" data-hgsafe title="Block the front door, lock the kitchen window, call the police"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500 20 5v7c0 5-3.500 8-8 9.500C7.500 20 4 17 4 12V5z" fill="#f7b924" stroke="#fff2c4" strokeWidth="1.500" /></svg><span className="hglong">Secure the house</span><b>{hud.safe}/3</b></div>
                  <div className={`hgpill hgclock${hud.phase === 'prep' && hud.clock <= 10 ? ' soon' : ''}`} data-hgclock>{hud.phase === 'prep' ? <><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.500" fill="none" stroke="#fff" strokeWidth="2.200" /><path d="M12 6.500V12h4" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" /></svg><b>{mmss(hud.clock)}</b></> : <><b>{hud.left}</b><span>{hud.left === 1 ? 'burglar' : 'burglars'}</span>{hud.police > 0 && <span className="hgpolice">police {hud.police}</span>}</>}</div>
                  <div className="hghearts" role="img" aria-label={`Hearts: ${hud.hearts}`}>{Array.from({ length: HEARTS }, (_, i) => <svg key={i} viewBox="0 0 24 24" className={i < hud.hearts ? 'on' : ''}><path d="M12 21C5 15.500 2 12 2 7.800A5.300 5.300 0 0 1 12 5.500 5.300 5.300 0 0 1 22 7.800C22 12 19 15.500 12 21z" /></svg>)}</div>
                </div>
                {hud.note && !hud.paused && !over && hud.phase !== 'night' && <div className="gnote" data-hgnote>{hud.note}</div>}
                {hud.paused && !book && <div className="ghint">Paused. Tap to go on</div>}
                {hud.phase === 'night' && game.current && (
                  <div className="gover" data-hgnight>
                    <b>Night {hud.night} is over</b>
                    <span>{game.current.tally.scared} scared away, {game.current.tally.hits} {game.current.tally.hits === 1 ? 'trap' : 'traps'} sprung{game.current.tally.stolen ? `, ${game.current.tally.stolen} got away with a sack` : ', nothing stolen'}</span>
                    <span>{hud.score} points</span>
                    <button name="hg-next" onClick={next}><Lbl d={G.play}>Night {hud.night + 1}</Lbl></button>
                  </div>
                )}
                {over && (
                  <div className="gover">
                    <b>The house is theirs</b>
                    <span>{hud.score} points in {hud.night} {hud.night === 1 ? 'night' : 'nights'}{duel || !hud.score || hud.score < hud.best ? '' : ', your best'}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="hg-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
              {book && <Notebook found={kept.current.found} onClose={() => openBook(false)} />}
            </div>
            <div className="hgbar">
              <div className="hgbag" role="group" aria-label="Your bag">
                {Array.from({ length: BAG }, (_, i) => <button key={i} name={`hg-bag-${i}`} className={picked.includes(i) ? 'on' : ''} disabled={!bag[i] || over} aria-pressed={picked.includes(i)} aria-label={bag[i] ? itemName(bag[i]) : 'Empty'} title={bag[i] ? itemName(bag[i]) : undefined} onClick={() => choose(i)}>{bag[i] ? <><img src={thingURL(bag[i])} alt="" draggable={false} /><span>{itemName(bag[i])}</span></> : <i />}</button>)}
              </div>
              <button name="hg-act" className="hgact" disabled={!hud.job || hud.paused} onClick={() => { const g = game.current; if (g) { act(g, nothing()); focus(); } }}>{hud.job || 'Go to a sign'}</button>
              <button name="hg-book" className="secondary hgbookbtn" onClick={() => openBook(true)}><Lbl d={BOOK}>{`${kept.current.found.length}/${RECIPES.length}`}</Lbl></button>
            </div>
            <div className="gstatus" data-hgstatus aria-live="polite">{status}</div>
            <div className="hgscore"><span>Night <b data-hgn>{hud.night}</b></span><span>Score <b data-score>{hud.score}</b></span>{!duel && <span>Best <b data-best>{hud.best}</b></span>}</div>
            <div className="gameacts">
              {ask
                ? duel
                  ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); focus(); }}>Keep playing</button></>
                  : <><span className="small">Start over? This game is lost.</span><button name="hg-new-yes" className="danger" onClick={fresh}>Start over</button><button name="hg-new-no" className="secondary" onClick={() => { setAsk(false); focus(); }}>Keep playing</button></>
                : done ? null : <>
                  {hud.phase === 'prep' && <button name="hg-come" onClick={come}><Lbl d={DOOR}>I am ready</Lbl></button>}
                  {duel ? <button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                    : <button name="hg-new" className="secondary" onClick={() => { if (over) fresh(); else { pause(true); setAsk(true); } }}><Lbl d={G.again}>New game</Lbl></button>}
                  <button name="hg-pause" className="secondary" disabled={over || hud.phase === 'night'} onClick={() => { pause(!hud.paused); focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
                  {onChallenge && <button name="hg-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}
                </>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The notebook: the pairs found so far, and a hint and one of the two things for each of the others. */
function Notebook({ found, onClose }: { found: string[]; onClose: () => void }) {
  return (
    <div className="hgbook" data-hgbook role="dialog" aria-label="Notebook">
      <header><Icon d={BOOK} size={20} stroke={2} /><b>Traps that work: {found.length} of {RECIPES.length}</b><button name="hg-book-close" onClick={onClose}>Back to the house</button></header>
      <ul>
        {[...RECIPES].sort((a, b) => Number(found.includes(b.id)) - Number(found.includes(a.id))).map((r) => {
          const on = found.includes(r.id);
          return <li key={r.id} className={on ? 'on' : ''} data-recipe={on ? r.id : undefined}><img src={thingURL(r.a)} alt={itemName(r.a)} />{on ? <img src={thingURL(r.b)} alt={itemName(r.b)} /> : <i>?</i>}<span><b>{on ? r.name : `${itemName(r.a)} and ...`}</b><small>{on ? `${itemName(r.a)} and ${itemName(r.b).toLowerCase()}${r.door ? ', in a doorway' : ''}` : r.hint}</small></span>{on && <em aria-label={`Strength ${r.power} of 3`}>{'●'.repeat(r.power)}</em>}</li>;
        })}
      </ul>
    </div>
  );
}

export const HomeGuard = withRules('homeguard', HomeGuardGame);
