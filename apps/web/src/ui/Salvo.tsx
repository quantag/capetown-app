// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { battleOf, netApply, netMoveOf, netNow, netParse, netRnd, netStates, netText, type NetState } from '../lib/games/salvoNet';
import { H, MIN_POWER, MODES, R, W, WALK, WATER, WEAPONS, alive, cloneGame, settle, fire, gameFrom, human, isMode, keptOf, loadSalvo, newGame, preview, run, saveSalvo, scoreOf, setAim, setWeapon, teamHp, walk, type Bests, type Game, type Happened, type Mode, type WeaponId } from '../lib/games/salvo';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { keyOf } from '../lib/games/keys';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { alpha, darker, ground, halo, lighter, mix, readPal, type Pal } from './paint';

/** The two teams: blue and orange. Mid tones, so they show on a dark and on a light sky. */
const TEAMS = ['#3d8fd9', '#e2673a'];
/** The land layer is painted at this many dots for each step of the game's own grid, so that its edge stays sharp. */
const LAYER = 2;
/** With the keys: how fast the barrel turns (radians a second) and how fast holding Space fills the power. */
const KEY_TURN = 1.3, KEY_CHARGE = 0.62;
/** Space held longer than this (ms) fills the power; a shorter tap fires the shot as it is aimed. */
const SPACE_HOLD = 220;
/** The fighters: each team has three oddballs of its own colours, blue-ish against orange-ish. */
const BODY = [['#3d8fd9', '#2fb3c2', '#7377e6'], ['#e2673a', '#e39a22', '#de4f72']];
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

export function Salvo({ onClose, duel, onChallenge, onFriend, net, talk }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void; onFriend?: () => void; net?: SalvoNetPlay; talk?: ReactNode }) {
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
    const c = cv.getContext('2d'); if (!c) return;
    const keys = new Set<string>();
    let raf = 0, last = 0, carry = 0, clock = 0;
    let col: Pal = readPal(cv);
    // The land is painted once into a layer of its own and each new hole is cut out of it.
    const layer = document.createElement('canvas'); layer.width = W * LAYER; layer.height = H * LAYER;
    const lc = layer.getContext('2d')!;
    let landOf: Game | null = null, holes = 0;
    const themed = new MutationObserver(() => { col = readPal(cv); landOf = null; });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // A field that is taller than the land (a phone held upright) shows that much more sky above it.
    let sky = 0, css = 1;
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } sky = Math.max(0, h * W / w - H); css = Math.max(0.2, cv.clientWidth / W); };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const soil = () => (col.dark ? '#7a5a3c' : '#b08556'), grass = () => (col.dark ? '#5d9a3f' : '#6fb04a');
    const hole = (x: number, y: number, r: number) => {
      lc.globalCompositeOperation = 'source-atop'; lc.fillStyle = darker(soil(), 0.5);
      lc.beginPath(); lc.arc(x, y, r + 3, 0, Math.PI * 2); lc.fill();
      lc.globalCompositeOperation = 'destination-out';
      lc.beginPath(); lc.arc(x, y, r, 0, Math.PI * 2); lc.fill();
      lc.globalCompositeOperation = 'source-over';
    };
    const paintLand = (g: Game) => {
      if (landOf !== g) {
        landOf = g; holes = 0;
        lc.setTransform(LAYER, 0, 0, LAYER, 0, 0); lc.globalCompositeOperation = 'source-over';
        lc.clearRect(0, 0, W, H);
        const outline = () => { lc.beginPath(); lc.moveTo(0, g.top[0]); for (let x = 1; x < W; x++) lc.lineTo(x, g.top[x]); lc.lineTo(W, g.top[W - 1]); };
        outline(); lc.lineTo(W, H); lc.lineTo(0, H); lc.closePath();
        const fill = lc.createLinearGradient(0, 110, 0, H); fill.addColorStop(0, lighter(soil(), 0.08)); fill.addColorStop(1, darker(soil(), 0.45));
        lc.fillStyle = fill; lc.fill();
        // Stones in the soil, the same for the same land.
        lc.save(); lc.clip();
        for (let i = 0; i < 90; i++) { const sx = (i * 131 + g.land % 97) % W, sy = 130 + (i * 73 + g.land % 61) % (H - 130), sr = 1.5 + (i % 4); lc.fillStyle = alpha(i % 3 ? '#000000' : '#ffffff', i % 3 ? 0.1 : 0.07); lc.beginPath(); lc.ellipse(sx, sy, sr * 1.5, sr, 0, 0, Math.PI * 2); lc.fill(); }
        lc.restore();
        lc.lineJoin = 'round'; lc.lineCap = 'round';
        outline(); lc.strokeStyle = darker(grass(), 0.2); lc.lineWidth = 6; lc.stroke();
        lc.save(); lc.translate(0, -1.4); outline(); lc.strokeStyle = lighter(grass(), 0.12); lc.lineWidth = 2.6; lc.stroke(); lc.restore();
      }
      for (; holes * 3 < g.craters.length; holes++) hole(g.craters[holes * 3], g.craters[holes * 3 + 1], g.craters[holes * 3 + 2]);
    };
    const text = (s: string, x: number, y: number, fill: string, px: number) => {
      c.font = `800 ${px}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      c.lineWidth = 2.6; c.strokeStyle = col.dark ? 'rgba(0,0,0,.7)' : 'rgba(255,255,255,.85)'; c.lineJoin = 'round'; c.strokeText(s, x, y);
      c.fillStyle = fill; c.fillText(s, x, y);
    };
    // An oddball: a soft blob in one of its team's colours with eyes that follow what is going on. Three kinds:
    // eyes on stalks, one big eye under a tuft, and a wide one with horns and a grin. They breathe, blink, look at
    // the flying shot, and open their mouths when they are thrown.
    const eye = (x: number, y: number, r: number, lx: number, ly: number, shut: boolean) => {
      if (shut) { c.strokeStyle = '#1b1410'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.stroke(); return; }
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#1b1410'; c.lineWidth = 0.9; c.stroke();
      c.fillStyle = '#1b1410'; c.beginPath(); c.arc(x + lx * r * 0.42, y + ly * r * 0.42, r * 0.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x + lx * r * 0.42 - r * 0.15, y + ly * r * 0.42 - r * 0.18, r * 0.16, 0, Math.PI * 2); c.fill();
    };
    const oddball = (u: Game['units'][number], i: number, lx: number, ly: number, active: boolean) => {
      const kind = (i >> 1) % 3, tone = BODY[u.team][kind], x = u.x, foot = u.y + R;
      const breath = u.air ? 1.12 : 1 + 0.05 * Math.sin(clock * 4 + i * 1.7);
      const rx = [9, 7.6, 10.6][kind] / breath, ry = [8.6, 10.6, 7.4][kind] * breath, cy = foot - ry, top = cy - ry;
      const shut = !u.air && (clock + i * 1.3) % 3.7 < 0.13, low = u.hp < 35;
      const ink = darker(tone, 0.5);
      // Feet, and arms in the air when it flies.
      c.fillStyle = ink; c.beginPath(); c.ellipse(x - rx * 0.45, foot - 0.6, 3, 1.7, 0, 0, Math.PI * 2); c.ellipse(x + rx * 0.45, foot - 0.6, 3, 1.7, 0, 0, Math.PI * 2); c.fill();
      if (u.air) { c.strokeStyle = ink; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - rx + 1, cy); c.lineTo(x - rx - 4, cy - 6); c.moveTo(x + rx - 1, cy); c.lineTo(x + rx + 4, cy - 6); c.stroke(); c.lineCap = 'butt'; }
      if (kind === 0) { c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - 3, top + 2); c.lineTo(x - 4.4, top - 3.5); c.moveTo(x + 3, top + 2); c.lineTo(x + 4.4, top - 3.5); c.stroke(); }
      if (kind === 1) { c.strokeStyle = ink; c.lineWidth = 1.2; c.lineCap = 'round'; c.beginPath(); for (const d of [-1, 0, 1]) { c.moveTo(x + d * 1.5, top + 1.5); c.quadraticCurveTo(x + d * 3, top - 3, x + d * 4.5 + Math.sin(clock * 3 + i) * 0.8, top - 4.5); } c.stroke(); c.lineCap = 'butt'; }
      if (kind === 2) { c.fillStyle = lighter(tone, 0.55); for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x + d * rx * 0.75, top + 3.4); c.lineTo(x + d * rx * 0.62, top - 3); c.lineTo(x + d * rx * 0.3, top + 1.4); c.closePath(); c.fill(); } }
      const body = c.createRadialGradient(x - rx * 0.3, cy - ry * 0.4, 1, x, cy, Math.max(rx, ry) + 1); body.addColorStop(0, lighter(tone, 0.32)); body.addColorStop(1, darker(tone, 0.14));
      c.fillStyle = body; c.beginPath(); c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = ink; c.lineWidth = 1.3; c.stroke();
      // The mouth: a grin, a worried one when hurt badly, a round one in the air.
      const my = cy + ry * 0.48, mx = x + lx * 1.4;
      if (u.air) { c.fillStyle = '#2a1414'; c.beginPath(); c.ellipse(mx, my, 2, 2.6, 0, 0, Math.PI * 2); c.fill(); }
      else if (kind === 2 && !low) { c.fillStyle = '#2a1414'; c.beginPath(); c.moveTo(mx - 5, my - 1.6); c.quadraticCurveTo(mx, my + 4.4, mx + 5, my - 1.6); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.fillRect(mx - 2.4, my - 1.4, 1.9, 1.9); c.fillRect(mx + 0.5, my - 1.4, 1.9, 1.9); }
      else { c.strokeStyle = '#2a1414'; c.lineWidth = 1.1; c.lineCap = 'round'; c.beginPath(); if (low) { c.moveTo(mx - 2.8, my + 1.2); c.quadraticCurveTo(mx, my - 1.6, mx + 2.8, my + 1.2); } else { c.moveTo(mx - 2.8, my - 0.6); c.quadraticCurveTo(mx, my + 2.4, mx + 2.8, my - 0.6); } c.stroke(); c.lineCap = 'butt'; }
      if (kind === 0) { eye(x - 4.4, top - 4.2, 3.3, lx, ly, shut); eye(x + 4.4, top - 4.2, 3.3, lx, ly, shut); }
      else if (kind === 1) eye(x + lx * 0.8, cy - ry * 0.28, 4.7, lx, ly, shut);
      else { eye(x - 3.6 + lx, cy - ry * 0.3, 3.5, lx, ly, shut); eye(x + 3.8 + lx, cy - ry * 0.36, 2.5, lx, ly, shut); }
      if (active) { c.strokeStyle = alpha(TEAMS[u.team], 0.9); c.lineWidth = 1.2; c.beginPath(); c.ellipse(x, foot + 0.5, 12, 2.4, 0, 0, Math.PI * 2); c.stroke(); }
    };
    const draw = (g: Game) => {
      const k = cv.width / W;
      c.setTransform(k, 0, 0, k, 0, 0);
      ground(c, W, H + sky, col);
      c.translate(0, sky);
      const label = Math.max(9.5, 11 / css);
      if (col.dark) { c.fillStyle = alpha(col.text, 0.5); for (let i = 0; i < 40; i++) { const sx = (i * 97 + 31) % W, sy = (i * 57 + (i % 7) * 23) % (190 + sky) - sky; c.globalAlpha = 0.3 + (i % 4) * 0.15; c.fillRect(sx, sy, i % 5 === 0 ? 1.3 : 0.8, i % 5 === 0 ? 1.3 : 0.8); } c.globalAlpha = 1; }
      else { c.fillStyle = 'rgba(255,255,255,.8)'; for (const [cx, cy, cw] of [[90, 60, 40], [330, 96, 54], [520, 50, 34]]) { const x = ((cx + clock * 4 * (g.wind || 0.2)) % (W + 120) + W + 120) % (W + 120) - 60; c.beginPath(); c.ellipse(x, cy, cw, cw * 0.28, 0, 0, Math.PI * 2); c.ellipse(x + cw * 0.45, cy - cw * 0.15, cw * 0.55, cw * 0.26, 0, 0, Math.PI * 2); c.fill(); } }
      // The wind: an arrow in the top corner, as long as the wind is strong.
      const wl = Math.abs(g.wind) * 46, wx = W - 34 - label, wy = 17 - sky + (label - 9.5);
      c.font = `700 ${label - 0.5}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = col.muted; c.fillText(g.wind ? 'WIND' : 'NO WIND', wx, wy - 5);
      if (g.wind) {
        const d = Math.sign(g.wind);
        c.strokeStyle = col.text; c.fillStyle = col.text; c.lineWidth = 2.4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(wx - d * wl / 2, wy + 3); c.lineTo(wx + d * wl / 2, wy + 3); c.stroke();
        c.beginPath(); c.moveTo(wx + d * (wl / 2 + 6), wy + 3); c.lineTo(wx + d * wl / 2, wy - 1.5); c.lineTo(wx + d * wl / 2, wy + 7.5); c.closePath(); c.fill();
        c.lineCap = 'butt';
      }
      paintLand(g);
      c.drawImage(layer, 0, 0, W, H);
      const t = g.team, me = g.units[g.who], aiming = g.phase === 'aim' && !me.dead, a = g.angle[t], p = g.power[t];
      for (let i = 0; i < g.units.length; i++) {
        const u = g.units[i]; if (u.dead) continue;
        const act = aiming && i === g.who;
        // Where it looks: along its own aim, or at the shot in the air, or at whoever has the turn.
        const at = act ? { x: u.x + Math.cos(a) * 50, y: u.y - Math.sin(a) * 50 } : g.shot ?? (aiming ? me : { x: W / 2, y: u.y });
        const ld = Math.hypot(at.x - u.x, at.y - u.y) || 1, lx = at === u ? 0 : (at.x - u.x) / ld, ly = at === u ? 0 : (at.y - u.y) / ld;
        oddball(u, i, lx, ly, act);
        if (act) { c.strokeStyle = col.dark ? '#d9dee6' : '#3a4049'; c.lineWidth = 3.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(u.x + Math.cos(a) * 3, u.y - 2 - Math.sin(a) * 3); c.lineTo(u.x + Math.cos(a) * (R + 5), u.y - 2 - Math.sin(a) * (R + 5)); c.stroke(); c.lineCap = 'butt'; }
        text(String(u.hp), u.x, u.y - R - 13, TEAMS[u.team], label);
        if (act) {
          const by = u.y - R - 16.5 - label + Math.sin(clock * 5) * 2;
          c.fillStyle = TEAMS[u.team]; c.beginPath(); c.moveTo(u.x, by + 5); c.lineTo(u.x - 4.5, by - 1); c.lineTo(u.x + 4.5, by - 1); c.closePath(); c.fill();
          // How far it can still walk.
          if (g.walk < WALK) { c.fillStyle = alpha(col.text, 0.25); c.fillRect(u.x - 10, u.y + R + 5, 20, 2); c.fillStyle = TEAMS[u.team]; c.fillRect(u.x - 10, u.y + R + 5, 20 * g.walk / WALK, 2); }
        }
      }
      if (aiming && !me.air) {
        // The power as an arrow, and for a person the first stretch of the way the shot will take.
        const mx = me.x + Math.cos(a) * (R + 5), my = me.y - 2 - Math.sin(a) * (R + 5), len = 10 + 44 * p;
        const tone = mix('#f3c63d', '#e2452f', (p - MIN_POWER) / (1 - MIN_POWER));
        if (human(g)) { c.fillStyle = alpha(col.text, 0.7); for (const [i, pt] of preview(g).entries()) { c.globalAlpha = 0.75 - i * 0.07; c.beginPath(); c.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2); c.fill(); } c.globalAlpha = 1; }
        c.strokeStyle = tone; c.lineWidth = 3; c.lineCap = 'round';
        c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + Math.cos(a) * len, my - Math.sin(a) * len); c.stroke(); c.lineCap = 'butt';
        const ex = mx + Math.cos(a) * (len + 5), ey = my - Math.sin(a) * (len + 5);
        c.fillStyle = tone; c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex - Math.cos(a - 0.5) * 8, ey + Math.sin(a - 0.5) * 8); c.lineTo(ex - Math.cos(a + 0.5) * 8, ey + Math.sin(a + 0.5) * 8); c.closePath(); c.fill();
      }
      if (pull) { c.strokeStyle = alpha(col.text, 0.45); c.lineWidth = 1.4; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(pull.x0, pull.y0); c.lineTo(pull.x1, pull.y1); c.stroke(); c.setLineDash([]); c.fillStyle = alpha(col.text, 0.5); c.beginPath(); c.arc(pull.x0, pull.y0, 3, 0, Math.PI * 2); c.fill(); }
      const s = g.shot;
      if (s) {
        const w = WEAPONS[s.w];
        if (w.fuse) {
          c.fillStyle = col.dark ? '#dfe4ea' : '#2a2f36'; c.beginPath(); c.arc(s.x, s.y, 3.6, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#e2452f'; c.fillRect(s.x - 0.8, s.y - 6.4, 1.6, 3);
          text(String(Math.max(1, Math.ceil(w.fuse - s.t))), s.x, s.y - 9, col.text, 10);
        } else {
          const sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp, big = s.w === 2 ? 1.5 : 1;
          for (let i = 1; i <= 5; i++) { c.fillStyle = alpha(col.text, 0.22 - i * 0.035); c.beginPath(); c.arc(s.x - ux * i * 5, s.y - uy * i * 5, (2.6 - i * 0.3) * big, 0, Math.PI * 2); c.fill(); }
          halo(c, s.x, s.y, 10 * big, '#f3a63d', 0.5);
          c.strokeStyle = s.w === 2 ? '#e2452f' : col.dark ? '#eef1f5' : '#2a2f36'; c.lineWidth = 3.4 * big; c.lineCap = 'round';
          c.beginPath(); c.moveTo(s.x - ux * 3.5 * big, s.y - uy * 3.5 * big); c.lineTo(s.x + ux * 3.5 * big, s.y + uy * 3.5 * big); c.stroke(); c.lineCap = 'butt';
        }
      }
      // The water in front of everything that can fall into it.
      const sea = c.createLinearGradient(0, WATER, 0, H); sea.addColorStop(0, alpha(col.dark ? '#2f7fc4' : '#3d9be0', 0.82)); sea.addColorStop(1, alpha(col.dark ? '#184a7a' : '#2a78bd', 0.95));
      c.fillStyle = sea; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) c.lineTo(x, WATER + Math.sin(x * 0.07 + clock * 1.6) * 1.6);
      c.lineTo(W, H); c.closePath(); c.fill();
      for (const f of g.fx) {
        const q = f.t / 0.6;
        if (f.water) { c.strokeStyle = alpha('#ffffff', 0.8 * (1 - q)); c.lineWidth = 1.6; for (const d of [-1, 0, 1]) { c.beginPath(); c.moveTo(f.x + d * 3, WATER); c.quadraticCurveTo(f.x + d * f.r * q, WATER - f.r * 1.6 * Math.sin(q * Math.PI), f.x + d * f.r * 1.3 * q, WATER); c.stroke(); } continue; }
        const r = f.r * (0.55 + 0.6 * Math.min(1, q * 1.6));
        const gr = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, r); gr.addColorStop(0, alpha('#ffffff', 0.95 * (1 - q))); gr.addColorStop(0.35, alpha('#ffd75a', 0.9 * (1 - q))); gr.addColorStop(0.75, alpha('#f0702c', 0.6 * (1 - q))); gr.addColorStop(1, alpha('#f0702c', 0));
        c.fillStyle = gr; c.beginPath(); c.arc(f.x, f.y, r, 0, Math.PI * 2); c.fill();
      }
      for (const o of g.pops) { c.globalAlpha = Math.max(0, 1 - o.t / 1.3); text(`\u2212${o.n}`, o.x, o.y - 8 - o.t * 22, '#e2452f', label + 2.5); c.globalAlpha = 1; }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      let g = game.current; if (!g) { last = now; return; }
      // A long gap (the tab was in the background) must not let the game jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; clock += dt;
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
      if (note.current && now - noteAt.current > 1800) { note.current = ''; show(); }
      draw(g);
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
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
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
      <div className="modal gamemodal salvo" onClick={(e) => e.stopPropagation()} data-salvo={hud?.phase ?? ''} data-mode={hud?.mode ?? ''} data-team={hud?.team ?? ''} data-turn={hud?.turn ?? ''} data-mine={hud ? String(hud.mine) : ''} data-winner={hud?.winner ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined} data-net={net ? net.seat : undefined} data-moves={net ? net.moves.length : undefined}>
        <GameHead game="salvo" duel={!!duel} fame={!net} fameOpt={!hud || two ? 'medium' : hud.mode} title={net ? `Salvo with ${net.them}` : duel ? 'Salvo challenge' : 'Salvo'} about={<>{net ? `A battle with ${net.them}, each at their own device: you take turns, and a turn can wait as long as it likes. Every shot travels through your chat, end-to-end encrypted. ` : ''}{duel ? 'A challenge: everyone in the chat fights the computer on the same hill, with the same wind. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}Two teams of three oddballs take turns. On your turn you may walk a little, then aim and fire: drag back anywhere on the field like a slingshot, the further the stronger, and let go. On a keyboard the arrows walk and turn the barrel, and Space fires: a tap sends the shot as it is aimed, held it fills the power from the bottom. The rocket bends with the wind, the bomb bounces and bursts after three seconds, and each team has two crushers. A blast bites into the hill and throws whoever is near; who falls into the water is out. The game and your best scores stay on this device; nothing is sent.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            {!duel && !net && <div className="seg svmodes" role="radiogroup" aria-label="Who you play against">
              {MODES.map((m) => <button key={m.id} type="button" role="radio" aria-checked={hud.mode === m.id} name={`sv-mode-${m.id}`} className={hud.mode === m.id ? 'on' : ''} onClick={() => { if (m.id === hud.mode) return; if (hud.turn > 1 && !over) setAsk(m.id); else fresh(m.id); }}>{m.name}</button>)}
            </div>}
            <div className="gstats svstats">
              <div className={`gstat svteam${hud.team === 0 && !over ? ' on' : ''}`} style={{ ['--team' as string]: TEAMS[0] }}><span className="small muted">{nameA} · {hud.n0}</span><b data-hp0>{hud.hp0}</b></div>
              <div className={`gstat svteam${hud.team === 1 && !over ? ' on' : ''}`} style={{ ['--team' as string]: TEAMS[1] }}><span className="small muted">{nameB} · {hud.n1}</span><b data-hp1>{hud.hp1}</b></div>
              <span className="grow" />
              {!two && <div className="gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>}
              {!two && !duel && <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
            </div>
            <div className="garea svarea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Salvo, turn ${hud.turn}. ${nameA} ${hud.hp0}, ${nameB} ${hud.hp1}.`} />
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
                  {!duel && onFriend && <button name="sv-friend" className="secondary" onClick={onFriend}><Lbl d={G.play}>Play a friend</Lbl></button>}</>}
            </div>
            {talk}
          </>}
        </div>
      </div>
    </div>
  );
}
