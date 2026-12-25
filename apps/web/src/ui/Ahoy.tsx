// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { COLOURS, HARBOUR, HP, NAMES, SHIPS, TAKE_S, begin, keptFrom, newGame, pilot, portsOf, run, scoreOf, type Game, type Happened, type Input } from '../lib/games/ahoy';
import { keyOf } from '../lib/games/keys';
import { sfx } from '../lib/gameSound';
import { secureGet, secureSet } from '../lib/storage';
import { countPlayLater } from '../lib/plays';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { I } from './icons';
import { GameTalk } from './GameTalk';
import { ahoyView, type View } from './ahoyView';
import poster from './ahoy3d/poster.webp';
import skyNear from './ahoy3d/sky.webp';
import skyWide from './ahoy3d/sky-wide.webp';
import { standings } from '../lib/games/ahoyNet';
import type { AhoySession, Phase } from '../lib/ahoySession';

const KEY = 'ahoy';
interface Hud { phase: Game['phase']; paused: boolean; hp: number; ports: number; sunk: number; time: string; best: number; wins: number; score: number; won: number; mine: number; out: boolean; back: number; port: string; note: string; rows: { i: number; ports: number; sunk: number; name: string }[]; net: Phase | ''; who: string[]; host: boolean; err: string }
/**
 * A battle between people: how to join it. The line to the others is made by whoever opens the window (ui/Race.tsx),
 * so that this file needs nothing of the messenger and the public games pages stay light.
 */
export interface BattleRun { open: (onChange: () => void) => AhoySession }
type Key = 'left' | 'right' | 'up' | 'down' | 'fire';
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** What to say while my ship lies in somebody else's harbour: seconds until it is mine, or that its owner is in it. */
const inPort = (g: Game): string => {
  const s = g.ships[g.me], p = g.ports.find((q) => q.owner !== g.me && Math.hypot(q.hx - s.x, q.hy - s.y) < HARBOUR); if (!p || !s.alive) return '';
  const o = g.ships[p.owner]; if (o.alive && Math.hypot(p.hx - o.x, p.hy - o.y) < HARBOUR) return 'guard';
  return String(p.taker === g.me ? Math.max(1, Math.ceil((1 - p.prog) * TAKE_S)) : TAKE_S);
};
const HARBOURS = (n: number) => `${n} ${n === 1 ? 'harbour' : 'harbours'}`;

/**
 * Ahoy, the battle of four little pirate ships (rules and the computer's pirates in lib/games/ahoy.ts, the picture
 * in ahoyView.ts). The ship sails by itself; you steer it and fire. On a phone held in two hands the left thumb has
 * a stick, which comes to wherever the thumb lands on the left half of the picture, and the right thumb the gun.
 * Alone nothing leaves the device, so it also works with no connection; a battle between people runs over the line
 * between their devices (lib/ahoySession.ts).
 */
function AhoyGame({ onClose, battle, onBattle, onSeek }: { onClose: () => void; onChallenge?: () => void; battle?: BattleRun; onBattle?: () => void; onSeek?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const game = useRef<Game | null>(null);
  const kept = useRef({ best: 0, wins: 0 });
  const paused = useRef(false);
  const note = useRef('');
  const noteAt = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const deep = useRef<HTMLCanvasElement>(null);
  /** How far the picture is, 0 to 1; null once it can be seen. Until then a still one with a bar stands in its place. */
  const [load, setLoad] = useState<number | null>(0), loading = useRef(true);
  const area = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  // What is held: the keys, the stick and the gun button.
  const keys = useRef(new Set<Key>());
  const stick = useRef({ x: 0, y: 0 });
  const gun = useRef(false);
  const session = useRef<AhoySession | null>(null);

  /** Who sails ship `i`, in words. */
  const nameOf = (g: Game, i: number): string => { if (i === g.me) return 'You'; const s = session.current; return s ? (s.slots[i] ? s.nameOf(s.slots[i]) : `${NAMES[i]} (computer)`) : NAMES[i]; };
  const show = () => {
    const ses = session.current, lobby = ses?.phase === 'lobby';
    // In the line-up there is no battle yet: the picture behind it is the sea before a game alone.
    const g = (ses ? ses.game : null) ?? game.current ?? (ses ? (game.current = newGame(['net', 'net', 'net', 'net'])) : null); if (!g) return;
    game.current = g;
    const me = g.ships[g.me], over = g.phase === 'over';
    const n: Hud = {
      phase: g.phase, paused: paused.current, hp: me.hp, ports: portsOf(g, g.me), sunk: me.sunk, time: mmss(g.t), best: kept.current.best, wins: kept.current.wins, score: over ? scoreOf(g) : 0, won: g.winner, mine: g.me, out: me.out,
      back: me.alive || me.out || over ? 0 : Math.ceil(me.back), port: over || g.phase !== 'play' ? '' : inPort(g), note: note.current,
      rows: over ? standings(g).map((i) => ({ i, ports: portsOf(g, i), sunk: g.ships[i].sunk, name: nameOf(g, i) })) : [],
      net: ses?.phase ?? '', who: lobby ? ses!.roster().map((p) => ses!.nameOf(p.id)) : [], host: !!lobby && ses!.host(), err: ses?.error ?? '',
    };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => (k === 'rows' || k === 'who' ? JSON.stringify(h[k]) === JSON.stringify(n[k]) : h[k] === n[k])) ? h : n));
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const stickOff = () => { stick.current = { x: 0, y: 0 }; const p = plate.current; if (p) { p.style.left = p.style.top = ''; p.classList.remove('on'); (p.firstElementChild as HTMLElement).style.transform = ''; } };
  const letGo = () => { keys.current.clear(); gun.current = false; stickOff(); };
  const pause = (on: boolean) => { const g = game.current; if (battle) { if (on) letGo(); return; } if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) letGo(); show(); };
  const fresh = () => {
    game.current = newGame(); paused.current = false; note.current = ''; letGo(); view.current?.reset();
    if (import.meta.env.DEV) (window as unknown as { __ahoy?: unknown }).__ahoy = game;
    show(); canvas.current?.focus();
  };
  /** A press on anything that steers starts a waiting battle and ends a pause. */
  const wakeUp = () => { const g = game.current; if (loading.current || battle || !g || g.phase === 'over') return; if (paused.current) pause(false); if (g.phase === 'ready') { begin(g); sfx('start'); say('Take all four harbours!'); show(); } };

  useEffect(() => {
    if (battle) {
      const ses = battle.open(() => show());
      session.current = ses;
      if (import.meta.env.DEV) Object.assign(window, { __ahoyBattle: ses, __ahoy: game });
      show();
      return () => { ses.close(); session.current = null; };
    }
    let live = true;
    secureGet<unknown>(KEY).catch(() => undefined).then((k) => { if (!live) return; kept.current = keptFrom(k); fresh(); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    let v: View | undefined, gone = false;
    const sees = (x: View) => { if (gone) { x.dispose?.(); return; } v = x; view.current = x; };
    // The picture with real light, where the device can draw it; else the flat one (also when the browser would have to
    // work it out without a graphics chip, which is far too slow to play). Its code is only loaded when it is used.
    const g3 = deep.current, soft = import.meta.env.DEV && (window as unknown as { __ahoySoft?: boolean }).__ahoySoft;
    let ctx: WebGL2RenderingContext | null = null;
    try { ctx = g3?.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !soft }) ?? null; } catch { /* no WebGL here */ }
    // Some browsers hand out a slow one worked out by the processor and do not say so; its name tells.
    if (ctx && !soft) { const x = ctx.getExtension('WEBGL_debug_renderer_info'), name = String(ctx.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : ctx.RENDERER)); if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) { ctx.getExtension('WEBGL_lose_context')?.loseContext(); ctx = null; } }
    if (ctx && g3) {
      const gl = ctx, t0 = performance.now(), coarse = matchMedia('(pointer: coarse)').matches;
      // The baked sky comes along with the code, not after it.
      const sky = new Image(); sky.src = coarse || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192 ? skyNear : skyWide; const heavens = sky.decode().then(() => sky, () => null);
      import('./ahoy3d/view').then((m) => { if (gone) return; setLoad(0.12); return m.ahoy3d(cv, g3, gl, heavens, () => game.current, (done) => { if (!gone) setLoad(0.12 + 0.88 * done); return !gone; }).then((x) => { sees(x); if (import.meta.env.DEV) (window as unknown as { __ahoyBuilt?: number }).__ahoyBuilt = performance.now() - t0; }); }).catch(() => { if (!gone) sees(ahoyView(cv)); });
    } else sees(ahoyView(cv));
    let raf = 0, last = 0, carry = 0, drawn = 0;
    const sized = new ResizeObserver(() => v?.fit()); sized.observe(cv);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ses = session.current;
      if (ses?.game && ses.game !== game.current) { game.current = ses.game; v?.reset(); say('Take all four harbours!'); sfx('start'); }
      // A battle with others goes on while this device still prepares its picture; one alone waits for it.
      const g = game.current; if (!g || (!v && !ses)) { last = now; return; }
      // A long gap (the tab was in the background) must not let anything jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      const on = g.phase === 'play' && !paused.current;
      if (on) {
        const k = keys.current, n = (a: Key, b: Key) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0), s = stick.current;
        let input: Input = { turn: n('right', 'left') + s.x, sail: n('up', 'down') - s.y, fire: k.has('fire') || gun.current };
        // For tests: the computer at the player's helm.
        if (import.meta.env.DEV && (window as unknown as { __ahoyPilot?: boolean }).__ahoyPilot) input = pilot(g, Math.random);
        const out: Happened = {}, me = g.me;
        carry = run(g, carry + dt, input, Math.random, out);
        if (ses) {
          ses.tick(now, out);
          // What the other devices told since the last frame sounds and reads like what happened here.
          const h = ses.heard; ses.heard = {};
          out.shot = [...(out.shot ?? []), ...(h.shot ?? [])]; out.gun = [...(out.gun ?? []), ...(h.gun ?? [])]; out.hit = [...(out.hit ?? []), ...(h.hit ?? [])]; out.sunk = [...(out.sunk ?? []), ...(h.sunk ?? [])]; out.took = [...(out.took ?? []), ...(h.took ?? [])];
          // Out for good: the picture goes along with somebody who is still at sea.
          if (g.ships[me].out && (g.watch === undefined || g.ships[g.watch].out)) { const w = g.ships.findIndex((s) => !s.out); if (w >= 0) { g.watch = w; v?.reset(); } }
        }
        hear(g, out, v, me);
        if (note.current && now - noteAt.current > 2600) note.current = '';
        show();
      } else {
        carry = 0;
        // The end that another device told.
        if (ses?.heard.over && g.phase === 'over') { ses.heard = {}; hear(g, { over: true }, v, g.me); ses.tick(now, {}); show(); }
      }
      if (!v) return;
      v.draw(g, paused.current ? 0 : dt, now, ses?.game ? ses.names() : undefined);
      // The second picture: by then the first, which takes longest, is really on the screen.
      if (++drawn === 2) { loading.current = false; setLoad(null); }
    };
    const near = (g: Game, i: number) => Math.hypot(g.ships[i].x - g.ships[g.me].x, g.ships[i].y - g.ships[g.me].y) < 260;
    const hear = (g: Game, out: Happened, v: View | undefined, me: number) => {
      const who = (i: number) => nameOf(g, i).replace(/ \(computer\)$/, '');
      if (out.over) {
        // A battle between people has its result in the chat: no best score and no hall of fame from it.
        if (!session.current) {
          if (g.winner === me) kept.current.wins++;
          const sc = scoreOf(g); kept.current.best = Math.max(kept.current.best, sc); secureSet(KEY, kept.current).catch(() => {});
          fameDone('ahoy', '', sc);
        }
        sfx(g.winner === me ? 'win' : 'over'); note.current = ''; letGo(); if (g.winner === me) v?.cheer();
        return;
      }
      const mineSunk = out.sunk?.find((x) => x.i === me), iSank = out.sunk?.find((x) => x.by === me && x.i !== me);
      if (out.sunk?.length) sfx('boom'); else if (out.hit?.includes(me)) sfx('hurt'); else if (out.hit?.some((i) => near(g, i))) sfx('pop');
      else if (out.shot?.some((s) => s.by === me || near(g, s.by)) || out.gun?.some((q) => Math.hypot(q.x - g.ships[me].x, q.y - g.ships[me].y) < 260)) sfx('shoot'); else if (out.bump) sfx('bounce'); else if (out.mended?.includes(me)) sfx('life');
      if (out.hit?.includes(me) || mineSunk) try { navigator.vibrate?.(mineSunk ? [60, 40, 90] : 45); } catch { /* not on this device */ }
      if (mineSunk) { letGo(); say(mineSunk.by >= 0 ? `${who(mineSunk.by)} sank you!` : 'You sank!'); }
      else if (iSank) { v?.cheer(); say(g.ships[iSank.i].out ? `${who(iSank.i)} is out!` : `You sank ${who(iSank.i)}!`); }
      else if (out.sunk?.length) { const x = out.sunk[0]; if (g.ships[x.i].out) say(`${who(x.i)} is out`); }
      for (const t of out.took ?? []) {
        if (t.by === me) { v?.cheer(); sfx('level'); say(portsOf(g, me) === SHIPS - 1 ? 'Yours! One harbour to go' : 'This harbour is yours!'); }
        else if (t.from === me) { sfx('nope'); say(`${who(t.by)} took your harbour!`); }
      }
      if (out.back?.includes(me)) { sfx('land'); say('Back at sea!'); }
      if (out.silenced?.some((q) => q.by === me)) say('Their cannon is silent for a while!');
      if (out.storm) say('A storm! Whoever sinks now stays down');
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: A and D or the left and right arrows steer, W and S or the up and down arrows set more or
    // less sail, Space is the gun (hold it), P pauses.
    const which = (e: KeyboardEvent) => ({ ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'fire', Enter: 'fire' } as Record<string, Key>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = which(e);
      if (k && !((e.key === ' ' || e.key === 'Enter') && t?.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) { wakeUp(); keys.current.add(k); } return; }
      if (!e.repeat && keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const k = which(e); if (k) keys.current.delete(k); };
    const away = () => pause(true), hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);
    // The picture takes every touch for itself: a thumb must not scroll the page or start the browser's "back" gesture.
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.gover')) e.preventDefault(); }, menu = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false }); el.addEventListener('contextmenu', menu);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect(); gone = true; view.current = null; v?.dispose?.();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop); el.removeEventListener('contextmenu', menu);
    };
  }, [!hud]);

  // The stick: its plate comes to the thumb, and the thumb leans it. Left and right steer, up is full sail, down is slow.
  const at = useRef({ x: 0, y: 0 });
  const lean = (e: React.PointerEvent) => {
    const R = 46; let x = (e.clientX - at.current.x) / R, y = (e.clientY - at.current.y) / R; const far = Math.hypot(x, y);
    if (far > 1) { x /= far; y /= far; }
    const k = plate.current?.firstElementChild as HTMLElement | null; if (k) k.style.transform = `translate(${x * R * 0.8}px, ${y * R * 0.8}px)`;
    // A little play in the middle, so that sailing straight is easy.
    const play = (v: number, p: number) => (Math.abs(v) < p ? 0 : (v - Math.sign(v) * p) / (1 - p));
    stick.current = { x: play(x, 0.14), y: play(y, 0.4) };
  };
  const onStick = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      const r = e.currentTarget.getBoundingClientRect(), p = plate.current, half = 62;
      const x = Math.max(half, Math.min(r.width - half, e.clientX - r.left)), y = Math.max(half, Math.min(r.height - half, e.clientY - r.top));
      if (p) { p.style.left = `${x - half}px`; p.style.top = `${y - half}px`; p.classList.add('on'); }
      at.current = { x: r.left + x, y: r.top + y }; wakeUp(); lean(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) lean(e); },
    onPointerUp: stickOff, onPointerCancel: stickOff, onLostPointerCapture: stickOff,
  };
  const gunOff = () => { gun.current = false; };
  const over = hud?.phase === 'over';
  const status = !hud ? '' : over ? '' : hud.paused ? 'Paused.' : hud.phase === 'ready' && !battle ? 'A and D or the arrows steer, W and S set the sail. Hold Space, and let go to fire: the longer, the further.' : hud.back ? '' : 'Sail into the ring of a harbour of another colour and stay there until it is yours. Mind its cannon.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal ahoy" onClick={(e) => e.stopPropagation()} data-ahoy={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-ports={hud?.ports ?? ''} data-won={over ? String(hud!.won === hud!.mine) : undefined} data-net={battle ? hud?.net ?? '' : undefined}>
        <GameHead game="ahoy" counted={!battle} fameOpt="" duel={!!battle} title={battle ? 'Pirates with friends' : 'Pirates'} about={<>{battle ? 'A battle between people: up to four from this chat, each on their own device. Whoever came first starts it; the computer sails the ships that stay empty. Where the ships are goes from device to device end-to-end encrypted, through the same server that carries calls; it sees who is in the battle, not the battle. Hits are what each device reports. Under the sea there is a chat and a voice call for the people in this battle only; nothing of them is kept. ' : ''}Four pirates, four little ships, four harbours. Your ship sails by itself; you steer it, and the gun at the bow fires straight ahead. Hold the gun and the ball flies further: the yellow ring shows where it will come down. Three hits sink a ship. Every pirate has a harbour with a house and a flag in their colour. The coloured water between the buoys is the harbour: sail into another one and stay in it until the circle is full, and it is yours; while its owner is in it, it cannot be taken. The cannon on the island fires by itself at strangers who come near, for whoever owns the harbour now; a red ring shows where its ball will come down, and a hit silences it for twelve seconds. Whoever sinks comes back in a harbour that is still theirs, and with none left there is one spare ship; after that the pirate is out. In your own harbour the ship is mended. After four and a half minutes a storm comes up, and then whoever sinks stays down; after seven minutes whoever holds most harbours wins. Hold all four harbours, or be the last one afloat, and you win. On a computer: A and D or the left and right arrows steer, W and S or up and down set more or less sail, Space is the gun, P pauses. On a phone, held in two hands: the left thumb steers anywhere on the left side, the right thumb fires. {battle ? '' : 'The other three pirates are the computer. Your best score stays on this device; nothing is sent.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="gstats ahstats">
              <div className="gstat"><span className="small muted">Harbours</span><b data-harbours>{hud.ports}/{SHIPS}</b></div>
              <div className="gstat"><span className="small muted">Sunk</span><b data-sunk>{hud.sunk}</b></div>
              <div className="gstat"><span className="small muted">Time</span><b data-time>{hud.time}</b></div>
              {!battle && <div className="gstat ahbest"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <span className="grow" />
              <div className="glives" role="img" aria-label={`Hull: ${hud.hp} of ${HP}`}>{Array.from({ length: HP }, (_, i) => <i key={i} className={i < hud.hp ? 'on' : ''} />)}</div>
            </div>
            <div className="garea aharea" ref={area}>
              <div className="gfield">
                <canvas ref={deep} className="ahdeep" aria-hidden="true" />
                <canvas ref={canvas} data-sea tabIndex={0} role="img" aria-label={`Pirates, a battle at sea. You hold ${HARBOURS(hud.ports)}, your hull has ${hud.hp} of ${HP}.`} onPointerDown={() => { wakeUp(); canvas.current?.focus(); }} />
                <div className={`ahload${load === null ? ' off' : ''}`} data-ahload={load === null ? undefined : Math.round(load * 100)} aria-hidden={load === null}>
                  <img src={poster} alt="" decoding="async" />
                  {load !== null && <div role="progressbar" aria-label="Getting the ships ready" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(load * 100)}><b>Getting the ships ready…</b><i><u style={{ transform: `scaleX(${Math.max(0.04, load)})` }} /></i></div>}
                </div>
                {!over && load === null && <>
                  <div className="ahleft" data-ahstick role="group" aria-label="Steer" {...onStick}><div className="ahplate" ref={plate}><i /></div></div>
                  <button type="button" name="ah-fire" className="ahright" tabIndex={-1} aria-label="Gun: hold, and let go to fire"
                    onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } wakeUp(); gun.current = true; }} onPointerUp={gunOff} onPointerCancel={gunOff} onLostPointerCapture={gunOff}>
                    <span><svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true"><path d="M10 34 30 14l8 8-20 20z" fill="#454d5c" stroke="#1d2430" strokeWidth="2.6" strokeLinejoin="round" /><path d="M28 12 40 24" stroke="#1d2430" strokeWidth="5" strokeLinecap="round" /><circle cx="17" cy="36" r="7" fill="#b98a50" stroke="#1d2430" strokeWidth="2.6" /><circle cx="17" cy="36" r="1.8" fill="#1d2430" /></svg></span>
                  </button>
                </>}
                {hud.note && !over && <div className="gnote" data-ahnote>{hud.note}</div>}
                {load === null && !battle && !over && (hud.paused || hud.phase === 'ready') && <div className="ghint">{hud.paused ? 'Paused. Tap or press a key to go on' : 'Tap or press a key to set sail'}</div>}
                {hud.port && !hud.note && !over && <div className={`gnote ahport${hud.port === 'guard' ? ' no' : ''}`} data-ahport={hud.port}>{hud.port === 'guard' ? 'Its owner is here: sink them, or drive them out' : `Taking the harbour: stay in the ring, ${hud.port} s`}</div>}
                {battle && hud.out && !over && hud.net === 'battle' && !hud.note && <div className="gnote" data-ahwatch>You are out. Watching the others</div>}
                {!!hud.back && !hud.note && <div className="ghint" data-ahback>A new ship in {hud.back}…</div>}
                {battle && hud.net !== 'battle' && (
                  <div className="gover ahover" data-lobby={hud.net}>
                    {hud.net === 'joining' && <b>Joining the battle…</b>}
                    {hud.net === 'lobby' && <>
                      <b>{hud.who.length > 1 ? `${hud.who.length} pirates are here` : 'Waiting for the others'}</b>
                      <ol className="bgrows">{Array.from({ length: SHIPS }, (_, i) => <li key={i} className={hud.who[i] === 'You' ? 'me' : ''}><i className={hud.who[i] ? '' : 'ahbot'} /><span>{hud.who[i] ?? 'Computer'}</span></li>)}</ol>
                      {hud.host ? <button name="ah-start" onClick={() => { sfx('tap'); session.current?.start(); countPlayLater('ahoy'); }}><Lbl d={G.play}>{hud.who.length > 1 ? 'Start the battle' : 'Start against the computer'}</Lbl></button> : <span className="small">{hud.who[0] === 'You' ? 'You start' : `${hud.who[0]} starts`} the battle.</span>}
                      <span className="small muted">{hud.host ? 'Others join from the card in the chat. ' : ''}The harbours are drawn by lot.</span>
                    </>}
                    {hud.net === 'full' && <><b>This battle is full</b><span>Four people are already in it.</span></>}
                    {hud.net === 'late' && <><b>This battle has already started</b><span>Ask for a new one in the chat.</span></>}
                    {hud.net === 'lost' && <><b>The connection was lost</b><span>The battle goes on without this device.</span></>}
                    {hud.net === 'error' && <><b>The battle could not be joined</b><span>{hud.err.replace('Races', 'Battles')}</span></>}
                    {(hud.net === 'full' || hud.net === 'late' || hud.net === 'lost' || hud.net === 'error') && <button name="ah-leave" onClick={onClose}>Back to the chat</button>}
                  </div>
                )}
                {over && (!battle || hud.net === 'battle') && (
                  <div className="gover ahover">
                    <b>{hud.won === hud.mine ? 'The sea is yours!' : hud.out && !battle ? 'Your ships are gone' : `${hud.rows[0]?.name.replace(/ \(computer\)$/, '')} rules the sea`}</b>
                    <span>{hud.time}{battle ? '' : ` · Score ${hud.score}`}</span>
                    <ol className="bgrows">{hud.rows.map((r) => <li key={r.i} className={r.i === hud.mine ? 'me' : ''}><i style={{ background: COLOURS[r.i] }} /><span>{r.name}</span><span className="muted">{HARBOURS(r.ports)}, {r.sunk} sunk</span></li>)}</ol>
                    {battle ? <button name="ah-leave" onClick={onClose}>Back to the chat</button> : <button name="ah-again" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New battle</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            {battle && session.current?.room && (hud.net === 'lobby' || hud.net === 'battle') && <GameTalk room={session.current.room} where="at sea" />}
            <div className="gstatus ahstatus" aria-live="polite">{status}</div>
            {!battle && <div className="gameacts">
              <button name="ah-new" className="secondary" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New battle</Lbl></button>
              <button name="ah-pause" className="secondary" disabled={hud.phase !== 'play'} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
              {onBattle && <button name="ah-battle" className="secondary" onClick={() => { pause(true); onBattle(); }}><Lbl d={G.duel}>{onSeek ? 'Friends' : 'With friends'}</Lbl></button>}
              {onSeek && <button name="ah-seek" className="secondary" title="Find somebody to sail with" onClick={() => { pause(true); onSeek(); }}><Lbl d={I.group}>Players</Lbl></button>}
            </div>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Ahoy = withRules('ahoy', AhoyGame);
