// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { battleOf, netApply, netMoveOf, netNow, netParse, netRnd, netStates, netText, type NetState } from '../lib/games/salvoNet';
import { H, MIN_POWER, MODES, W, WALK, WEAPONS, alive, cloneGame, settle, fire, gameFrom, human, isMode, keptOf, loadSalvo, newGame, run, saveSalvo, scoreOf, setAim, setWeapon, teamHp, walk, type Bests, type Game, type Happened, type Mode, type WeaponId } from '../lib/games/salvo';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { keyOf } from '../lib/games/keys';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { I } from './icons';
import { sfx } from '../lib/gameSound';
import { salvoView, TEAM_COLOURS } from './salvoView';

/** With the keys: how fast the barrel turns (radians a second) and how fast holding Space fills the power. */
const KEY_TURN = 1.3, KEY_CHARGE = 0.62;
/** Space held longer than this (ms) fills the power; a shorter tap fires the shot as it is aimed. */
const SPACE_HOLD = 220;
interface Hud { mode: Mode; phase: Game['phase']; team: 0 | 1; mine: boolean; hp0: number; hp1: number; n0: number; n1: number; wind: number; turn: number; weapon: WeaponId; ammo: number; score: number; best: number; winner?: 0 | 1 | -1; note: string }

/**
 * Salvo, the artillery battle (rules, the computer's play and storage in lib/games/salvo.ts). On your turn: drag
 * back anywhere on the field like a slingshot and let go to fire; the arrows under the field walk. On a keyboard
 * the arrows walk and turn the barrel and Space, held, fills the power. Nothing leaves the device.
 */
/**
 * A battle with somebody over the network, as this window sees it (ui/SalvoNet.tsx feeds it from the chat): the
 * number the hill comes from, the moves so far, which team is played here, the other person's name, how it ended
 * if it has, and how a move and giving up go out.
 */
export interface SalvoNetPlay { seed: number; moves: string[]; seat: 0 | 1; them: string; over?: { winner?: 'me' | 'them'; text: string }; send: (mv: string) => Promise<void>; resign: () => void }

function SalvoGame({ onClose, duel, onChallenge, onFriend, net, talk }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void; onFriend?: () => void; net?: SalvoNetPlay; talk?: ReactNode }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState<Mode | 'end' | null>(null);
  const game = useRef<Game | null>(null);
  const best = useRef<Bests>({});
  const mode = useRef<Mode>('medium');
  const note = useRef('');
  const noteAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const hold = useRef(0);
  // As a challenge: the land, the wind and the computer's aim come from the challenge's seed, so everyone in the
  // chat fights the same battle. A game put away goes on from the start of its turn (or with the shot that was
  // already fired), with the random numbers as they stood there.
  const rng = useRef<Seeded | null>(null);
  // With somebody over the network: the only chance in the rules is the wind, and it comes from the card, so both
  // devices get the same. `shown` is how many moves this window has taken in; `pending` is the position that the
  // shot now flying ends in (what the firing device worked out), taken over when the shot has been shown.
  const netNow_ = useRef(net); netNow_.current = net;
  const shown = useRef(-1);
  const pending = useRef<NetState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rnd = () => (net ? netRnd(net.seed, () => game.current)() : rng.current ? rng.current.rnd() : Math.random());
  const mark = useRef(0);
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const names = (g: Game): [string, string] => (net ? (net.seat === 0 ? ['You', net.them] : [net.them, 'You']) : g.mode === 'two' ? ['Blue', 'Orange'] : ['You', 'Computer']);

  const show = () => {
    const g = game.current; if (!g) return;
    const vs = g.mode !== 'two', score = vs ? scoreOf(g) : 0;
    if (duel && !sent.current) duel.live?.(g.dealt);
    if (vs && g.phase === 'over' && !duel) { best.current[g.mode] = Math.max(best.current[g.mode] ?? 0, score); fameBest('salvo', g.mode, best.current[g.mode]!); }
    const n: Hud = { mode: g.mode, phase: g.phase, team: g.team, mine: human(g), hp0: teamHp(g, 0), hp1: teamHp(g, 1), n0: alive(g, 0).length, n1: alive(g, 1).length, wind: g.wind, turn: g.turn, weapon: g.weapon[g.team], ammo: g.ammo[g.team], score, best: (vs && best.current[g.mode]) || 0, winner: g.winner, note: note.current };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  const keep = () => {
    const g = game.current; if (!g || net) return;
    const k = keptOf(g);
    if (duel) { if (k && !sent.current) duel.save({ k, n: mark.current }); return; }
    saving.current = saving.current.then(() => saveSalvo(best.current, mode.current, k)).catch(() => {});
  };
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; setDone(true); setAsk(null); duel.finish({ v: g.phase === 'over' ? scoreOf(g) : g.dealt }); if (g.phase !== 'over') { g.phase = 'over'; g.winner = 1; } show(); };
  const say = (g: Game) => { const [a, b] = names(g); note.current = net ? (g.team === net.seat ? 'Your turn' : `${net.them}\u2019s turn`) : g.mode === 'two' ? `${g.team ? b : a}'s turn` : g.team ? 'The computer\u2019s turn' : 'Your turn'; noteAt.current = performance.now(); };
  const put = (g: Game) => { game.current = g; if (import.meta.env.DEV) (window as unknown as { __salvo?: unknown }).__salvo = game; say(g); show(); };
  const fresh = (m: Mode = mode.current) => { mode.current = m; hold.current = 0; setAsk(null); put(newGame(m, rnd)); keep(); sfx('start'); canvas.current?.focus(); };
  const pick = (w: WeaponId) => { const g = game.current; if (g && human(g) && setWeapon(g, w)) { sfx('tap'); show(); } canvas.current?.focus(); };
  // My shot in a battle over the network: worked out to its end at once and sent, so that leaving cannot take it
  // back; the window then shows the same shot at its own pace.
  const sendShot = (g: Game): boolean => {
    const n = netNow_.current!, st = netNow(n.seed, n.moves), c = cloneGame(g), at = { x: c.units[c.who].x, y: c.units[c.who].y }, had = c.craters.length;
    if (!fire(c)) return false;
    const fired = c.fired!;
    settle(c, netRnd(n.seed, () => c));
    const text = netText(netMoveOf(c, at, fired, had)), mv = netParse(text), next = mv && netApply(st, mv);
    if (!next) { setErr('That shot could not be sent.'); return false; }
    pending.current = next; shown.current = st.n + 1; setErr(null);
    n.send(text).catch((e: Error) => { setErr(e.message); pending.current = null; shown.current = st.n; const back = battleOf(n.seed, st, n.seat); if (back) put(back); });
    return true;
  };
  const shoot = () => { const g = game.current; if (!g || !human(g) || (net && (net.over || g.units[g.who].air || !sendShot(g)))) return; const out: Happened = {}; if (fire(g, out)) { mark.current = rng.current?.n ?? 0; sfx('shoot'); keep(); show(); } canvas.current?.focus(); };

  // Over the network: every new move of the other person is shown as the shot it was, then its outcome is taken
  // over. On opening, their last shot is shown again, so that I see what happened while I was away.
  useEffect(() => {
    if (!net) return;
    const all = netStates(net.seed, net.moves), n = all.length - 1, g0 = game.current;
    if (shown.current === n) { if (net.over && g0 && g0.phase !== 'over' && !pending.current) { g0.phase = 'over'; note.current = ''; show(); } return; }
    const theirs = n > 0 && all[n - 1].team !== net.seat && (shown.current < 0 || n === shown.current + 1);
    const mv = theirs ? netParse(net.moves[n - 1]) : null, g = battleOf(net.seed, all[mv ? n - 1 : n], net.seat);
    shown.current = n; pending.current = null;
    if (!g) return;
    if (mv) {
      const u = g.units[g.who];
      u.x = mv.x; u.y = mv.y; g.weapon[g.team] = mv.w; g.angle[g.team] = mv.a; g.power[g.team] = mv.p;
      if (fire(g)) { pending.current = all[n]; sfx('shoot'); }
    }
    if (net.over && !pending.current) g.phase = 'over';
    put(g);
    if (pending.current || g.phase === 'over') { note.current = ''; show(); }
  }, [net?.moves.length, !!net?.over]);

  useEffect(() => {
    let live = true;
    if (net) return;
    if (duel) {
      const sv = duel.saved as { k?: unknown; n?: unknown } | undefined;
      const old = gameFrom(sv?.k), n = old && Number.isInteger(sv?.n) && Number(sv?.n) >= 0 ? Number(sv?.n) : 0;
      rng.current = seeded(duel.seed, old ? n : 0);
      mode.current = isMode(duel.opt) && duel.opt !== 'two' ? duel.opt : 'medium';
      const g = old && old.mode === mode.current ? old : newGame(mode.current, rnd);
      mark.current = rng.current.n;
      put(g);
      return () => { keep(); };
    }
    loadSalvo().then((s) => { if (!live) return; best.current = s.best; mode.current = s.game?.mode ?? s.mode; put(s.game ?? newGame(mode.current)); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const keys = new Set<string>();
    let raf = 0, last = 0, carry = 0, sky = 0;
    // The picture itself is in ui/salvoView.ts. A field that is taller than the land (a phone held upright) shows
    // that much more sky above it.
    const view = salvoView(cv);
    const fit = () => { sky = view.fit(); };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    if (import.meta.env.DEV) (window as unknown as { __salvoView?: unknown }).__salvoView = view;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      let g = game.current; if (!g) { last = now; return; }
      // A long gap (the tab was in the background) must not let the game jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      if (human(g) && !sent.current) {
        const dir = (keys.has('right') || hold.current > 0 ? 1 : 0) - (keys.has('left') || hold.current < 0 ? 1 : 0);
        if (dir) walk(g, dir, dt);
        const up = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0), t = g.team;
        if (up) setAim(g, g.angle[t] + up * KEY_TURN * dt * (Math.cos(g.angle[t]) >= 0 ? 1 : -1), g.power[t]);
        if (space && !charging && now - space > SPACE_HOLD) { charging = true; setAim(g, g.angle[t], MIN_POWER); }
        if (charging) { const p = Math.min(1, g.power[t] + KEY_CHARGE * dt); setAim(g, g.angle[t], p); if (p >= 1) { charging = false; space = 0; shoot(); } }
      }
      if (!sent.current) {
        const out: Happened = {};
        carry = run(g, carry + dt, rnd, out);
        // Over the network: the shot has been shown, now the position that the firing device worked out counts.
        const nt = netNow_.current;
        // My fighter walked off the land before it fired: the turn is over all the same, and the other side is told.
        if (nt && !pending.current && (out.turn || out.over) && !nt.over) {
          const st = netNow(nt.seed, nt.moves);
          if (st.team === nt.seat && shown.current === st.n && st.winner === undefined) {
            const u = g.units[st.who], x0 = st.units[st.who][1];
            const text = netText(netMoveOf(g, { x: Math.max(x0 - WALK, Math.min(x0 + WALK, u.x)), y: Math.min(H, u.y) }, [g.angle[st.team], g.power[st.team], 0], g.craters.length)), mv = netParse(text), next = mv && netApply(st, mv);
            if (next) { pending.current = next; shown.current = st.n + 1; nt.send(text).catch((e: Error) => setErr(e.message)); }
          }
        }
        if (nt && pending.current && (out.turn || out.over)) {
          const ng = battleOf(nt.seed, pending.current, nt.seat); pending.current = null;
          if (ng) { if (nt.over) ng.phase = 'over'; game.current = g = ng; out.over = ng.phase === 'over'; out.turn = !out.over; }
        }
        if (out.fired) { mark.current = rng.current?.n ?? 0; sfx('shoot'); keep(); }
        if (out.boom) sfx('boom'); else if (out.bounce) sfx('bounce');
        if (out.splash) sfx('pop');
        if (out.died) sfx('hurt');
        if (out.turn) { hold.current = 0; mark.current = rng.current?.n ?? 0; say(g); keep(); if (human(g)) sfx('turn'); }
        if (out.over && g.mode !== 'two' && !duel) fameDone('salvo', g.mode, scoreOf(g));
        if (out.over) { note.current = ''; sfx(nt ? (g.winner === nt.seat ? 'win' : 'over') : g.mode === 'two' || g.winner === 0 ? 'win' : 'over'); show(); keep(); end(); }
        if (out.fired || out.boom || out.died || out.turn || out.splash) show();
      }
      if (note.current && now - noteAt.current > 2600) { note.current = ''; show(); }
      view.draw(g, dt, pull);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: left and right walk, up and down turn the barrel, 1 2 3 choose the weapon. Space fires:
    // a tap sends the shot as it is aimed; held longer than a moment it fills the power from the bottom and
    // fires when let go. Space is the game's own key in this window, also when a button of the game has the focus.
    let charging = false, space = 0;
    const name = (e: KeyboardEvent) => ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' } as Record<string, string>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const tg = e.target as HTMLElement | null;
      if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
      const k = name(e);
      if (k) { keys.add(k); e.preventDefault(); return; }
      const fireKey = e.key === ' ' && (!tg || tg.tagName !== 'BUTTON' || !!tg.closest('.salvo .body'));
      if (tg?.tagName === 'BUTTON' && !fireKey) return;
      const g = game.current; if (!g || !human(g)) return;
      if (fireKey) { e.preventDefault(); if (tg?.tagName === 'BUTTON') cv.focus(); if (!e.repeat && !g.units[g.who].air) space = performance.now(); }
      else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); shoot(); }
      else if (e.key >= '1' && e.key <= '3') pick((Number(e.key) - 1) as WeaponId);
    };
    const onUp = (e: KeyboardEvent) => { const k = name(e); if (k) keys.delete(k); if (e.key === ' ' && (charging || space)) { e.preventDefault(); charging = false; space = 0; shoot(); } };
    const away = () => { keys.clear(); charging = false; space = 0; drag = null; pull = null; hold.current = 0; };
    const hidden = () => { if (document.hidden) { away(); keep(); } };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse: press anywhere on the field, pull back like a slingshot (the further, the stronger)
    // and let go to fire. Back at the start and let go: nothing is fired. The field takes the whole gesture for
    // itself (CSS touch-action: none, and the touch events are cancelled here), so the page does not scroll.
    let drag: { id: number; x: number; y: number; armed: boolean } | null = null;
    let pull: { x0: number; y0: number; x1: number; y1: number } | null = null;
    const aim = (e: PointerEvent) => {
      const g = game.current; if (!g || !drag || !human(g)) return;
      const r = cv.getBoundingClientRect(), dx = drag.x - e.clientX, dy = drag.y - e.clientY, len = Math.hypot(dx, dy), max = Math.max(60, Math.min(150, r.width * 0.36));
      drag.armed = len >= 14;
      pull = drag.armed ? { x0: (drag.x - r.left) * W / r.width, y0: (drag.y - r.top) * W / r.width - sky, x1: (e.clientX - r.left) * W / r.width, y1: (e.clientY - r.top) * W / r.width - sky } : null;
      if (!drag.armed) return;
      let a = Math.atan2(-dy, dx); if (a < -Math.PI / 2) a += Math.PI * 2;
      setAim(g, a, MIN_POWER + (1 - MIN_POWER) * Math.min(1, (len - 14) / (max - 14)));
    };
    const down = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      const g = game.current; if (!g || !human(g) || sent.current) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, armed: false };
      try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    };
    const move = (e: PointerEvent) => { if (drag?.id === e.pointerId) aim(e); };
    const up = (e: PointerEvent) => { if (drag?.id !== e.pointerId) return; if (e.type === 'pointerup') aim(e); const go = drag.armed && e.type === 'pointerup'; drag = null; pull = null; if (go) shoot(); };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over' || (!!net?.over && !pending.current);
  const two = hud?.mode === 'two';
  const [nameA, nameB] = net ? (net.seat === 0 ? ['You', net.them] : [net.them, 'You']) : two ? ['Blue', 'Orange'] : ['You', 'Computer'];
  const status = !hud ? '' : over ? '' : hud.mine ? 'Drag back on the field like a slingshot and let go to fire, or press Space. The arrows walk.' : net ? (hud.phase === 'aim' ? `Waiting for ${net.them}. You can close this window; the battle stays in your chat.` : '') : hud.phase === 'aim' ? 'The computer is aiming.' : '';
  const won = !hud || !over ? '' : net ? (net.over?.winner === 'me' || (!net.over && hud.winner === net.seat) ? 'You win!' : net.over?.winner === 'them' || (!net.over && hud.winner !== -1) ? `${net.them} wins` : 'No winner') : hud.winner === -1 ? 'Nobody is left' : two ? `${hud.winner ? nameB : nameA} wins` : hud.winner === 0 ? 'You win!' : duel && done && hud.n0 > 0 ? 'Finished' : 'The computer wins';
  const walkBtn = (dir: -1 | 1) => (
    <button name={dir < 0 ? 'sv-left' : 'sv-right'} className="secondary svwalk" aria-label={dir < 0 ? 'Walk left' : 'Walk right'} disabled={!hud?.mine}
      onPointerDown={(e) => { hold.current = dir; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } }} onPointerUp={() => { hold.current = 0; }} onPointerCancel={() => { hold.current = 0; }} onContextMenu={(e) => e.preventDefault()}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={dir < 0 ? 'M14.500 5.500 8 12l6.500 6.500' : 'M9.500 5.500 16 12l-6.500 6.500'} /></svg>
    </button>
  );
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal gside salvo" onClick={(e) => e.stopPropagation()} data-salvo={hud?.phase ?? ''} data-mode={hud?.mode ?? ''} data-team={hud?.team ?? ''} data-turn={hud?.turn ?? ''} data-mine={hud ? String(hud.mine) : ''} data-winner={hud?.winner ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined} data-net={net ? net.seat : undefined} data-moves={net ? net.moves.length : undefined}>
        <GameHead game="salvo" coins={!two} counted={!net} duel={!!duel} fame={!net} fameOpt={!hud || two ? 'medium' : hud.mode} title={net ? `Artillery with ${net.them}` : duel ? 'Artillery challenge' : 'Artillery'} about={<>{net ? `A battle with ${net.them}, each at their own device: you take turns, and a turn can wait as long as it likes. Every shot travels through your chat, end-to-end encrypted. ` : ''}{duel ? 'A challenge: everyone in the chat fights the computer on the same hill, with the same wind. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}Two teams of three oddballs take turns. On your turn you may walk a little, then aim and fire: drag back anywhere on the field like a slingshot, the further the stronger, and let go. On a keyboard the arrows walk and turn the barrel, and Space fires: a tap sends the shot as it is aimed, held it fills the power from the bottom. The rocket bends with the wind, the bomb bounces and bursts after three seconds, and each team has two crushers. A blast bites into the hill and throws whoever is near; who falls into the water is out. The game and your best scores stay on this device; nothing is sent.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            {!duel && !net && <div className="seg svmodes" role="radiogroup" aria-label="Who you play against">
              {MODES.map((m) => <button key={m.id} type="button" role="radio" aria-checked={hud.mode === m.id} name={`sv-mode-${m.id}`} className={hud.mode === m.id ? 'on' : ''} onClick={() => { if (m.id === hud.mode) return; if (hud.turn > 1 && !over) setAsk(m.id); else fresh(m.id); }}>{m.name}</button>)}
            </div>}
            <div className="gstats svstats">
              <div className={`gstat svteam${hud.team === 0 && !over ? ' on' : ''}`} style={{ ['--team' as string]: TEAM_COLOURS[0] }}><span className="small muted">{nameA} · {hud.n0}</span><b data-hp0>{hud.hp0}</b></div>
              <div className={`gstat svteam${hud.team === 1 && !over ? ' on' : ''}`} style={{ ['--team' as string]: TEAM_COLOURS[1] }}><span className="small muted">{nameB} · {hud.n1}</span><b data-hp1>{hud.hp1}</b></div>
              <span className="grow" />
              {!two && <div className="gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>}
              {!two && !duel && <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
            </div>
            <div className="garea svarea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Artillery, turn ${hud.turn}. ${nameA} ${hud.hp0}, ${nameB} ${hud.hp1}.`} />
                {hud.note && !over && <div className="gnote" data-svnote>{hud.note}</div>}
                {over && (
                  <div className="gover">
                    <b>{won}</b>
                    {!two && <span>Score {hud.score}</span>}
                    {net?.over && <span data-svhow>{net.over.text}</span>}
                    {duel || net ? <button name="duel-close" onClick={onClose}>{net ? 'Close' : 'Back to the chat'}</button> : <button name="sv-again" onClick={() => fresh()}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="svbar">
              {walkBtn(-1)}{walkBtn(1)}
              <div className="seg svweapons" role="radiogroup" aria-label="Weapon">
                {WEAPONS.map((w, i) => <button key={w.name} type="button" role="radio" aria-checked={hud.weapon === i} name={`sv-weapon-${i}`} className={hud.weapon === i ? 'on' : ''} disabled={!hud.mine || (i === 2 && !hud.ammo)} onClick={() => pick(i as WeaponId)}>{w.name}{i === 2 && <span className="small muted">{hud.ammo}</span>}</button>)}
              </div>
              <button name="sv-fire" disabled={!hud.mine} onClick={shoot}>Fire</button>
            </div>
            <div className="gstatus" data-svstatus aria-live="polite">{err ? <span className="error">{err}</span> : status}</div>
            <div className="gameacts">
              {net ? (over ? null : ask === 'end'
                ? <><span className="small">Give up this battle? {net.them} wins.</span><button name="sv-resign-yes" className="danger" onClick={() => { setAsk(null); net.resign(); }}>Give up</button><button name="sv-resign-no" className="secondary" onClick={() => setAsk(null)}>Keep playing</button></>
                : <button name="sv-resign" className="secondary" onClick={() => setAsk('end')}><Lbl d={G.flag}>Give up</Lbl></button>)
              : duel && done ? null : ask === 'end'
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => setAsk(null)}>Keep playing</button></>
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="sv-new-yes" className="danger" onClick={() => fresh(ask)}>Start over</button><button name="sv-new-no" className="secondary" onClick={() => setAsk(null)}>Keep playing</button></>
                : <>{duel ? <button name="duel-finish" className="secondary" onClick={() => setAsk('end')}><Lbl d={G.flag}>Finish now</Lbl></button> : <button name="sv-new" className="secondary" onClick={() => { if (hud.turn > 1 && !over) setAsk(hud.mode); else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>}
                  {!duel && !two && onChallenge && <button name="sv-duel" className="secondary" onClick={() => onChallenge(hud.mode)}><Lbl d={G.cup}>Challenge</Lbl></button>}
                  {!duel && onFriend && <button name="sv-friend" className="secondary" onClick={onFriend}><Lbl d={I.group}>Players</Lbl></button>}</>}
            </div>
            {talk}
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Salvo = withRules('salvo', SalvoGame);
