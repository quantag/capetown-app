// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BALL_R, BODY_UP, GROUND, H, MID, TOUCHES, W, ringAt, type Game, type Happened, type Side } from '../lib/games/volley';
import beachUrl from '../assets/volley/beach.webp';
import { ballPanels, nameTags, seeded, type View } from './volleyView';

/**
 * The other look of Volleyball, which a player who is 18 may choose: a painted beach (assets/volley/beach.webp, the
 * court of 400 by 300 points at 3.62 pixels a point) and two sportswomen in beachwear. They are drawn here with
 * lines and curves, joint by joint, so every move flows into the next and the arms reach for the ball. The rules, the
 * places and the sizes are those of lib/games/volley.ts: the look changes nothing in a match.
 */
type C = CanvasRenderingContext2D;
const INK = '#3b1c14';
let beach: HTMLImageElement | null = null;
/** Fetches the picture of the beach, once. */
export async function loadBeach(): Promise<void> {
  if (beach) return;
  const im = new Image(); im.src = beachUrl; await im.decode(); beach = im;
}

// ---- The two players -------------------------------------------------------------------------------------------

/**
 * Where the joints are, looking to the right, from the point between the feet, y upwards negative: the hip, how far
 * the back leans forward, how far the head is tilted, the far and the near foot, the far and the near hand.
 */
type Joints = [hx: number, hy: number, lean: number, tilt: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number];
interface Kit { skin: [string, string, string]; suit: string; suitDark: string; trim: string; hair: [string, string, string]; eye: string }
const KITS: [Kit, Kit] = [
  { skin: ['#b8683c', '#dd9158', '#f3b57d'], suit: '#16a3a0', suitDark: '#0b7478', trim: '#ffffff', hair: ['#371a10', '#5b2d1a', '#8a4a2a'], eye: '#5a3216' },
  { skin: ['#c97a4b', '#eca36c', '#fbc794'], suit: '#e2383f', suitDark: '#a81d2c', trim: '#ffffff', hair: ['#b97a1e', '#eab648', '#ffe08a'], eye: '#2b78c9' },
];
const THIGH = 24, SHIN = 23.5, UPPER = 16, FORE = 15.5, BACK = 27;
type P = [number, number];
/** The joint between two bones that reach from `a` towards `b`; the end comes back too, as the bones may be too short. */
function bend(a: P, b: P, l1: number, l2: number, way: number): [P, P] {
  let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 0.01;
  const max = (l1 + l2) * 0.995; if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * way;
  return [[a[0] + (dx * k + dy * h) / d, a[1] + (dy * k - dx * h) / d], [a[0] + dx, a[1] + dy]];
}
/** A limb: round joints of the given widths with straight sides between them. */
function limb(pts: [number, number, number][]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y, r], i) => {
    p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2);
    if (!i) return;
    const [x0, y0, r0] = pts[i - 1], a = Math.atan2(y - y0, x - x0), nx = -Math.sin(a), ny = Math.cos(a);
    // The same way round as the circles, or the parts would cut holes into each other.
    p.moveTo(x0 - nx * r0, y0 - ny * r0); p.lineTo(x - nx * r, y - ny * r); p.lineTo(x + nx * r, y + ny * r); p.lineTo(x0 + nx * r0, y0 + ny * r0); p.closePath();
  });
  return p;
}
/** Fills a shape in three tones with a dark line round it; the light comes from the upper left (`l` is -1 where mirrored). */
function tone(c: C, p: Path2D, [dark, mid, light]: readonly string[], l: number, by = 1, inside?: () => void) {
  c.strokeStyle = INK; c.lineWidth = 1.7; c.stroke(p); c.fillStyle = dark; c.fill(p);
  c.save(); c.clip(p);
  c.save(); c.translate(-1.5 * by * l, -0.9 * by); c.fillStyle = mid; c.fill(p); c.restore();
  c.save(); c.translate(-4.3 * by * l, -1.8 * by); c.fillStyle = light; c.globalAlpha = 0.75; c.fill(p); c.restore();
  inside?.(); c.restore();
}
const dot = (c: C, x: number, y: number, rx: number, ry: number, colour: string, turn = 0) => { c.fillStyle = colour; c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, 7); c.fill(); };
const line = (c: C, colour: string, w: number, path: (c: C) => void) => { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); path(c); c.stroke(); };

interface Face { glad: boolean; sad: boolean; blink: boolean; lx: number; ly: number }
/** Hair that swings behind: a row of points, each hanging on the one before. */
function strand(c: C, from: P, dir: number, curl: number, len: number, w: number, tones: readonly string[], l: number) {
  const pts: [number, number, number][] = []; let [x, y] = from, a = dir;
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([x, y, Math.max(0.5, w * Math.sin(Math.PI * (0.22 + 0.76 * t)))]); x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6; a += curl / 6; }
  tone(c, limb(pts), tones, l, 0.8, () => { line(c, tones[0], 0.6, (k) => { k.moveTo(pts[0][0], pts[0][1] + 1); for (const [px, py] of pts.slice(1)) k.lineTo(px, py + 1); }); });
}
/**
 * One player. `sway` is how the hair is carried by the movement. All joints are worked out from `j`, the clothes are
 * those of beach volleyball: a sports top and shorts, a headscarf or a flower.
 */
function player(c: C, who: Side, j: Joints, m: number, face: Face, sway: P) {
  const k = KITS[who], [hx, hy, lean, tilt, ax, ay, bx, by, cx, cy, dx, dy] = j, l = m, skin = k.skin, cloth = [k.suitDark, k.suit, k.suit];
  c.lineJoin = c.lineCap = 'round';
  const up: P = [Math.sin(lean), -Math.cos(lean)], at = (along: number, over: number): P => [hx + up[0] * along - up[1] * over, hy + up[1] * along + up[0] * over];
  const neck = at(BACK + 3, 0.6);
  const ht = lean * 0.45 + tilt, head: P = [neck[0] + Math.sin(ht) * 8.4 + 0.6, neck[1] - Math.cos(ht) * 8.4];
  const leg = (side: number, x: number, y: number) => {
    const hip: P = [hx + side * 2.4, hy + 0.5], [knee, ankle] = bend(hip, [x, y - 3], THIGH, SHIN, 1);
    // The foot first, the leg over it.
    const flat = Math.min(1, Math.max(0, -y / 8)), toe: P = [ankle[0] + 6.4 - flat * 2.4, ankle[1] + 1.4 + flat * 3.8];
    tone(c, limb([[ankle[0] - 1.6, ankle[1] + 1, 1.9], [toe[0], toe[1], 1.5]]), skin, l, 0.5);
    const p = limb([[hip[0], hip[1], 5.8], [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2, 5], [knee[0], knee[1], 3.4], [knee[0] * 0.64 + ankle[0] * 0.36 - 0.9, knee[1] * 0.64 + ankle[1] * 0.36, 3.5], [ankle[0], ankle[1], 1.9]]);
    // The leg of the shorts goes a third of the way down.
    const a = Math.atan2(knee[1] - hip[1], knee[0] - hip[0]);
    tone(c, p, skin, l, 0.8, () => { c.save(); c.translate(hip[0], hip[1]); c.rotate(a); c.fillStyle = k.trim; c.fillRect(-9, -9, 16.4, 18); c.fillStyle = k.suitDark; c.fillRect(-9, -9, 15.2, 18); c.fillStyle = k.suit; c.fillRect(-9, m > 0 ? -2 : -9, 15.2, 11); c.restore(); });
  };
  const arm = (side: number, x: number, y: number) => {
    const s = at(BACK - 1.6, side * 3.2), [elbow, hand] = bend(s, [x, y], UPPER, FORE, x > s[0] - 2 ? -1 : 1);
    const a = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]), p = limb([[s[0], s[1], 3.8], [elbow[0], elbow[1], 2.6], [hand[0], hand[1], 1.8]]);
    tone(c, p, skin, l, 0.6, () => { c.save(); c.translate(hand[0], hand[1]); c.rotate(a); c.fillStyle = who ? k.suit : '#ffffff'; c.fillRect(-4.6, -4, 3, 8); c.fillStyle = who ? k.suitDark : '#8fd8e6'; c.fillRect(-3.4, -4, 0.7, 8); c.restore(); });
    // The hand: a palm, fingers together, and a thumb.
    const f = (r: number, len: number): P => [hand[0] + Math.cos(a + r) * len, hand[1] + Math.sin(a + r) * len];
    tone(c, limb([[...f(0, 1), 2.1], [...f(0.12, 4.6), 1.2]]), skin, l, 0.4); line(c, skin[1], 1.3, (q) => { q.moveTo(...f(-0.5, 1.4)); q.lineTo(...f(-0.9, 3.4)); });
  };

  arm(1, cx, cy); leg(1, ax, ay);
  // The hair that hangs behind the shoulders.
  const back = Math.PI - 0.15 - sway[0] * 0.5, fall = Math.atan2(Math.sin(back) + 0.35 - sway[1] * 0.9, Math.cos(back));
  if (who) { for (const [o, len] of [[5, 25], [1, 28], [-2, 24]] as const) strand(c, [head[0] - 4, head[1] + o], fall - 0.75, -0.7, len, 4, k.hair, l); }
  else { strand(c, [head[0] - 5.5, head[1] - 3.5], fall + 0.25, -1.2, 28, 4.4, k.hair, l); strand(c, [head[0] - 5.5, head[1] - 4.5], fall + 0.55, -1.7, 22, 3.2, k.hair, l); }

  // The body: from the hips over the waist to the shoulders.
  tone(c, limb([[neck[0] - up[0] * 4, neck[1] - up[1] * 4, 2.6], [neck[0] + 0.4, neck[1] - 2, 2.5]]), skin, l, 0.5);
  const body = limb([[hx, hy, 6.4], [...at(10.5, 0), 5.1], [...at(18, 0.3), 6], [...at(BACK - 3, -1.2), 5], [...at(BACK - 3, 1.6), 5]]), turn = Math.atan2(up[0], -up[1]);
  tone(c, body, skin, l, 1, () => {
    c.save(); c.translate(hx, hy); c.rotate(turn);
    // Shorts with a white band, and a top with broad straps.
    c.fillStyle = k.suitDark; c.fillRect(-12, -3, 24, 14); c.fillStyle = k.suit; c.fillRect(m > 0 ? -12 : -4, -3, 16, 14); c.fillStyle = k.trim; c.fillRect(-12, -4.2, 24, 1.4);
    c.fillStyle = k.suitDark; c.fillRect(-12, -BACK - 6, 24, 16); c.fillStyle = k.suit; c.fillRect(m > 0 ? -12 : -3, -BACK - 6, 15, 16); c.fillStyle = k.trim; c.fillRect(-12, -BACK + 9.4, 24, 1.3);
    // The round neckline.
    c.fillStyle = k.trim; c.beginPath(); c.ellipse(1.6, -BACK - 3.4, 4.6, 5.2, 0, 0, 7); c.fill(); c.fillStyle = skin[1]; c.beginPath(); c.ellipse(1.6, -BACK - 4, 3.7, 4.6, 0, 0, 7); c.fill();
    c.restore();
  });

  leg(-1, bx, by);
  // Over the hip the shorts are one piece: no line where the leg begins.
  c.save(); c.translate(hx - 1.2, hy - 0.6); c.fillStyle = k.suit; c.beginPath(); c.arc(0, 0, 5.3, 0, 7); c.fill(); c.restore();
  headOf(c, who, k, head, ht * 0.8, l, face, sway);
  arm(-1, dx, dy);
}
function headOf(c: C, who: Side, k: Kit, [x, y]: P, turn: number, l: number, f: Face, sway: P) {
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(0.86, 0.9);
  const skin = k.skin, skull = new Path2D();
  // The face, three quarters to the right: a forehead, a cheek and a chin.
  skull.moveTo(-6.6, -1.5); skull.bezierCurveTo(-7, -9, 6.6, -10, 7, -2.2); skull.bezierCurveTo(7.3, 1.4, 6.9, 4, 5.2, 7); skull.bezierCurveTo(4.2, 8.9, 2, 9, 0.2, 7.6); skull.bezierCurveTo(-3.4, 5.2, -6.2, 2.4, -6.6, -1.5); skull.closePath();
  tone(c, skull, skin, l, 0.7);
  for (const [ex, w] of [[0.6, 1.4], [4.9, 1.05]] as const) {
    if (f.blink || f.glad) { line(c, INK, 0.75, (q) => { q.moveTo(ex - w, 0); q.quadraticCurveTo(ex, f.glad ? -1.8 : 1.1, ex + w, 0); }); continue; }
    dot(c, ex, -0.2, w, 1.1, '#ffffff'); dot(c, ex + 0.2 + f.lx * 0.4, -0.2 + f.ly * 0.3, w * 0.55, 0.95, k.eye); dot(c, ex + 0.2 + f.lx * 0.45, -0.2 + f.ly * 0.3, w * 0.3, 0.5, '#20100c');
    line(c, INK, 0.7, (q) => { q.moveTo(ex - w - 0.3, -0.9); q.quadraticCurveTo(ex, -2.1, ex + w + 0.2, -0.8); });
  }
  const sad = f.sad ? 1 : 0;
  line(c, k.hair[0], 0.8, (q) => { q.moveTo(-1.5, -3.2 + sad); q.quadraticCurveTo(0.6, -4.4 - sad * 0.4, 2, -3.5 - sad); q.moveTo(4, -3.5 - sad); q.quadraticCurveTo(5.4, -4.2, 6.3, -3.1 + sad * 0.7); });
  line(c, skin[0], 0.6, (q) => { q.moveTo(3.5, 0.6); q.quadraticCurveTo(4.6, 2.5, 3.3, 2.7); });
  if (f.sad) line(c, INK, 0.7, (q) => { q.moveTo(1.6, 5.9); q.quadraticCurveTo(3.1, 4.7, 4.5, 5.8); });
  else {
    const w = f.glad ? 1.15 : 1, mouth = new Path2D(); mouth.moveTo(0.9, 4.3); mouth.quadraticCurveTo(3, 4.9, 4.9 * w, 4.1); mouth.quadraticCurveTo(4.6, 6.3 * w, 2.9, 6.4 * w); mouth.quadraticCurveTo(1.3, 6.1, 0.9, 4.3);
    c.fillStyle = '#7d1f22'; c.fill(mouth); c.save(); c.clip(mouth); c.fillStyle = '#ffffff'; c.fillRect(0, 3.8, 6, 1.4); c.restore(); line(c, '#a8433c', 0.6, (q) => { q.moveTo(0.7, 4.1); q.quadraticCurveTo(3, 4.9, 5 * w, 4); });
  }
  dot(c, -3.6, 1, 1.1, 1.6, skin[1]); line(c, skin[0], 0.5, (q) => { q.ellipse(-3.6, 1, 1.1, 1.6, 0, 1, 5); }); line(c, '#f7c53a', 0.65, (q) => { q.arc(-3.5, 3.7, 1.1, 0, 7); });
  if (who) {
    // Hair at the temple, and the red scarf over it, tied behind.
    const lock = new Path2D(); lock.moveTo(-3, -4); lock.quadraticCurveTo(-5.4, 0, -4.4, 5); lock.quadraticCurveTo(-8.4, 3, -7.6, -3); lock.closePath(); tone(c, lock, k.hair, l, 0.4);
    const fl = sway[0] * 4, red = ['#96152a', '#d5283a', '#ef5560'];
    for (const [ex, ey] of [[-15, -7], [-14.5, -0.5]] as const) { const tail = new Path2D(); tail.moveTo(-6.6, -4.4); tail.quadraticCurveTo(-10, ey - 2, ex - fl * 0.4, ey - 1.6 - sway[1] * 5); tail.lineTo(ex + 1.6 - fl * 0.4, ey + 1.8 - sway[1] * 5); tail.quadraticCurveTo(-9.500, ey + 2, -6.6, -2.6); tail.closePath(); tone(c, tail, red, l, 0.5); }
    const cap = new Path2D(); cap.moveTo(-7.4, -2.4); cap.bezierCurveTo(-8.6, -12.4, 6.6, -12.6, 7.4, -4.4); cap.quadraticCurveTo(2.4, -6.8, -7.4, -2.4); cap.closePath(); tone(c, cap, red, l, 0.7);
    dot(c, 1.6, -7.8, 1.5, 1.3, '#ffffff'); c.fillStyle = '#ffffff'; c.fillRect(0.9, -7.1, 1.5, 1.3); dot(c, 1.1, -7.8, 0.4, 0.45, INK); dot(c, 2.2, -7.8, 0.4, 0.45, INK);
    dot(c, -7.1, -3.6, 1.8, 1.8, INK); dot(c, -7.1, -3.6, 1.2, 1.2, red[1]);
  } else {
    // Hair combed back into a tail, and a flower.
    const cap = new Path2D(); cap.moveTo(6.9, -3.4); cap.bezierCurveTo(4.4, -5.6, 0.6, -5.8, -1.8, -2.6); cap.quadraticCurveTo(-3, 0, -5, 1.4); cap.bezierCurveTo(-9, 0, -8.6, -10.4, -0.6, -10); cap.bezierCurveTo(4, -10, 7.4, -7.4, 6.9, -3.4); cap.closePath(); tone(c, cap, k.hair, l, 0.7, () => { line(c, k.hair[0], 0.5, (q) => { q.moveTo(5, -5.6); q.quadraticCurveTo(0, -8.6, -5.6, -4.6); q.moveTo(1.6, -5.4); q.quadraticCurveTo(-2, -6.4, -6, -3); }); });
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3; dot(c, -4.4 + Math.cos(a) * 2, -5 + Math.sin(a) * 2, 1.9, 1.5, '#d98a12', a); dot(c, -4.4 + Math.cos(a) * 1.9, -5 + Math.sin(a) * 1.9, 1.5, 1.15, '#ffc933', a); }
    dot(c, -4.4, -5, 1, 1, '#d5283a');
  }
  c.restore();
}

/** What each move looks like; `s` runs from 0 to 1 and round again. */
function posed(pose: Pose, s: number, back: boolean): Joints {
  const w = Math.sin(s * Math.PI * 2), v = Math.cos(s * Math.PI * 2);
  switch (pose) {
    case 'run': { const d = back ? -1 : 1, lift = (q: number) => -Math.max(0, q) * 10; return [-1 + d, -42 - Math.abs(w) * 1.6, back ? 0.05 : 0.36, 0, v * 19 * d, lift(-w), -v * 19 * d, lift(w), 7 - v * 15 * d, -50 + w * 2, 7 + v * 15 * d, -50 - w * 2]; }
    case 'up': return [-2, -43, 0.1, -0.25, -15, -10, -3, -1, 14, -92, 7, -96];
    case 'down': return [-2, -44, 0.14, 0, -9, -3, 7, 0, 21, -72, -16, -70];
    case 'land': return [-6, -31, 0.5, -0.1, -14, 0, 11, 0, 20, -42, 13, -38];
    case 'glad': return [0, -45 - Math.abs(w) * 4, -0.05, -0.12, -8, -Math.abs(w) * 4, 8, -Math.abs(w) * 4, 15 + v, -102, -15 + v, -101];
    case 'sad': return [-5, -41, 0.6, 0.4, -8, 0, 9, 0, 11, -35, 5, -34];
    case 'dive': return [-6, -20, 1.32, -0.5, -48, -20, -46, -11, 42, -30, 44, -24];
    case 'lie': return [-12, -7, 1.5, -0.75, -56, -4, -54, -1, 36, -4, 38, -2];
    default: return [-5, -37 + w * 0.7, 0.42, -0.1, -16, 0, 13, 0, 23, -45 + w, 19, -42 + w];
  }
}
type Pose = 'stand' | 'run' | 'up' | 'down' | 'land' | 'glad' | 'sad' | 'dive' | 'lie';

interface Grain { x: number; y: number; vx: number; vy: number; t: number; r: number; c: string }
interface Body { j: Joints | null; m: number; sway: P; landed: number; walked: number }

/** Give the picture of the beach first (`loadBeach`). */
export function volleyBeach(cv: HTMLCanvasElement): View {
  const c = cv.getContext('2d')!, r = seeded(31), glints = Array.from({ length: 34 }, () => ({ x: r() * W, y: 122 + r() ** 1.4 * 50, w: 2 + r() * 7, p: r() * 7, f: 0.7 + r() }));
  let k = 1, grains: Grain[] = [], burst: { x: number; y: number; t: number } | null = null, still: HTMLCanvasElement | null = null, ball: HTMLCanvasElement | null = null;
  const bodies: Body[] = [0, 1].map(() => ({ j: null, m: 1, sway: [0, 0], landed: 9, walked: 0 }));
  const fit = () => {
    const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(W, Math.min(1600, Math.round(cv.clientWidth * dpr))), h = Math.round((w * H) / W);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (still && k === w / W) return;
    k = w / W;
    // The beach and the ball in the size of the screen, so that a frame only copies them.
    still = document.createElement('canvas'); still.width = w; still.height = h; const s = still.getContext('2d')!; s.imageSmoothingQuality = 'high'; s.drawImage(beach!, 0, 0, w, h);
    ball = document.createElement('canvas'); ball.width = ball.height = Math.ceil((BALL_R * 2 + 2) * k); const b = ball.getContext('2d')!; b.scale(k, k); b.translate(BALL_R + 1, BALL_R + 1); b.beginPath(); b.arc(0, 0, BALL_R, 0, 7); b.clip(); ballPanels(b);
  };
  fit();
  const dust = (x: number, y: number, n: number, up: number) => { for (let i = 0; i < n; i++) grains.push({ x: x + (Math.random() - 0.5) * 22, y: y - 1, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * up - 20, t: 0.35 + Math.random() * 0.35, r: 0.5 + Math.random() * 0.8, c: ['#ffe6a8', '#efb964', '#c98a42'][i % 3] }); if (grains.length > 160) grains = grains.slice(-160); };
  const shadow = (x: number, y: number, w: number, a: number) => dot(c, x, y, w, w * 0.2, `rgba(96,48,18,${a})`);
  const number = (n: number, x: number) => {
    c.font = '900 27px "Arial Black", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    [...String(Math.min(99, n)).padStart(2, '0')].forEach((ch, i) => { const at = x + (i ? 8.700 : -8.700); c.lineWidth = 2.4; c.strokeStyle = '#2a1208'; c.strokeText(ch, at, 32.6); c.fillStyle = '#d9b985'; c.fillText(ch, at, 32.6); c.fillStyle = '#fff3d8'; c.fillText(ch, at, 31.8); });
  };

  function draw(g: Game, dt: number, now: number, names?: (string | undefined)[]) {
    const b = g.ball, t = now / 1000, up = (y: number) => Math.max(0, Math.min(1, (GROUND - y) / 190));
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(still!, 0, 0); c.scale(k, k);
    // The sun on the water, behind the post and the net.
    c.fillStyle = '#ffffff'; for (const q of glints) { const a = Math.sin(t * q.f * 1.6 + q.p); if (a <= 0 || (q.x > 184 && q.x < 224) || (q.x < 48 && q.y > 145)) continue; c.globalAlpha = a * 0.75; c.beginPath(); c.ellipse(q.x + Math.sin(t * 0.3 + q.p) * 3, q.y, q.w * a, 0.45, 0, 0, 7); c.fill(); } c.globalAlpha = 1;
    number(g.score[0], 164.2); number(g.score[1], 235.8);
    if (g.phase === 'play' && g.stage === 'rally') for (let i = 0; i < TOUCHES; i++) { const x = (g.touch.side ? 229 : 157.500) + i * 7; dot(c, x, 47.500, 2.7, 2.7, '#2a1208'); dot(c, x, 47.500, 2, 2, i < g.touch.n ? (g.touch.n >= TOUCHES ? '#ff5a4a' : '#ffd23c') : '#8b7360'); }

    for (const p of g.players) shadow(p.x, GROUND + 1, (p.dive ? 34 : 21) - up(p.y) * 18, 0.36);
    shadow(Math.max(16, Math.min(W - 16, b.x)), GROUND + 3, 16 - up(b.y) * 9, 0.34);
    const ring = ringAt(g); if (ring !== undefined) { const w = 19 + Math.sin(now / 130); for (const [lw, colour] of [[2.6, 'rgba(59,28,20,.55)'], [1.4, '#ffffff']] as const) line(c, colour, lw, (q) => q.ellipse(ring, GROUND + 3, w, w * 0.28, 0, 0, 7)); }

    g.players.forEach((p, i) => {
      const who = i as Side, o = bodies[i], fwd = who ? -1 : 1; o.landed += dt; const runs = Math.abs(p.vx) > 25 && !p.air; o.walked = runs ? o.walked + Math.abs(p.vx) * dt : 0;
      const won = (g.phase === 'over' && g.winner === who) || (g.phase === 'play' && g.stage === 'rest' && g.server === who), lost = !won && (g.phase === 'over' || (g.phase === 'play' && g.stage === 'rest'));
      const pose: Pose = p.dive ? (p.air ? 'dive' : 'lie') : p.air && !(won && g.phase === 'over') ? (p.vy < 0 ? 'up' : 'down') : o.landed < 0.1 ? 'land' : runs ? 'run' : won ? 'glad' : lost ? 'sad' : 'stand';
      const m = p.dive || fwd, s = pose === 'run' ? (o.walked / 62) % 1 : pose === 'glad' ? (now / 900 + i * 0.3) % 1 : (now / 2600 + i * 0.4) % 1;
      const want = posed(pose, s, p.vx * m < 0);
      // The arms go to the ball when it is near, one hand a little before the other.
      const bx = (b.x - p.x) * m, by = b.y - p.y, near = Math.hypot(bx, by + 54);
      if (near < 92 && g.phase === 'play' && g.stage !== 'rest' && pose !== 'lie' && (b.x < MID) === !who) {
        const a = Math.min(1, (92 - near) / 20), q = BALL_R - 1, e = Math.atan2(-60 - by, 8 - bx), h = (z: number): P => [bx + Math.cos(e + z) * q, by + Math.sin(e + z) * q], mixTo = (at: number, [x, y]: P) => { want[at] += (x - want[at]) * a; want[at + 1] += (y - want[at + 1]) * a; };
        mixTo(8, h(-0.45)); mixTo(10, h(0.45));
        // Down into the knees, under the ball.
        if (!p.air && by > -104) { want[1] += 6 * a; want[0] -= 2 * a; }
      }
      // Quickly, but not at once: every move grows out of the one before.
      if (!o.j || o.m !== m) o.j = want; else { const f = 1 - Math.exp(-dt * (pose === 'run' ? 26 : 20)); o.j = o.j.map((x, n) => x + (want[n] - x) * f) as Joints; }
      o.m = m;
      const e = 1 - Math.exp(-dt * 7); o.sway[0] += (Math.max(-1, Math.min(1, (p.vx * m) / 200)) - o.sway[0]) * e; o.sway[1] += (Math.max(-1, Math.min(1, p.vy / 420)) - o.sway[1]) * e;
      const wave = Math.sin(t * 2.2 + i * 2) * 0.06, far = Math.hypot(bx, by + 74) || 1;
      c.save(); c.translate(p.x, p.y); c.scale(m, 1);
      player(c, who, o.j, m, { glad: pose === 'glad', sad: pose === 'sad' || pose === 'lie', blink: (now + i * 1300) % 3700 < 110, lx: bx / far, ly: (by + 74) / far }, [o.sway[0] + wave, o.sway[1] + wave]);
      c.restore();
    });
    if (g.phase !== 'ready' || Math.floor(now / 500) % 6) {
      const y = b.y + (g.stage === 'serve' ? Math.sin(now / 260) * 1.6 : 0), R = BALL_R;
      c.save(); c.translate(b.x, y); c.save(); c.rotate(b.a); c.drawImage(ball!, -R - 1, -R - 1, R * 2 + 2, R * 2 + 2); c.restore();
      // The light stays where it is, whichever way the ball is turned.
      const lit = c.createRadialGradient(-6, -7, 2, -2, -3, R * 1.25); lit.addColorStop(0, 'rgba(255,255,255,.5)'); lit.addColorStop(0.3, 'rgba(255,255,255,0)'); lit.addColorStop(0.65, 'rgba(20,30,90,.06)'); lit.addColorStop(1, 'rgba(20,30,90,.5)');
      c.fillStyle = lit; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); line(c, '#17306e', 1, (q) => q.arc(0, 0, R - 0.3, 0, 7)); c.restore();
    }
    // Above the picture: an arrow says where the ball is.
    if (b.y < -BALL_R) { const p = new Path2D(`M${b.x - 7} 11L${b.x} 3L${b.x + 7} 11Z`); c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = INK; c.stroke(p); c.fillStyle = '#ffffff'; c.fill(p); }
    if (burst) { burst.t += dt; const q = burst.t / 0.16, { x, y } = burst; if (q >= 1) burst = null; else line(c, '#ffffff', 1.6, (z) => { for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, l = 7 + q * 10; z.moveTo(x + Math.cos(a) * l, y + Math.sin(a) * l); z.lineTo(x + Math.cos(a) * (l + 4), y + Math.sin(a) * (l + 4)); } }); }
    grains = grains.filter((q) => (q.t -= dt) > 0); for (const q of grains) { q.vy += 420 * dt; q.x += q.vx * dt; q.y = Math.min(GROUND + 6, q.y + q.vy * dt); dot(c, q.x, q.y, q.r, q.r, q.c); }
    c.setTransform(1, 0, 0, 1, 0, 0); nameTags(c, g, k, names);
  }
  const happened = (g: Game, h: Happened) => {
    if (h.hit) burst = { x: (h.hit.x + g.players[h.hit.by].x) / 2, y: (h.hit.y + g.players[h.hit.by].y - BODY_UP) / 2, t: 0 };
    for (const i of h.jump ?? []) dust(g.players[i].x, GROUND, 7, 90);
    for (const i of h.land ?? []) { bodies[i].landed = 0; dust(g.players[i].x, GROUND, g.players[i].dive ? 16 : 5, g.players[i].dive ? 130 : 60); }
    for (const i of h.dive ?? []) dust(g.players[i].x, GROUND, 10, 110);
    if (h.sand) dust(g.ball.x, GROUND, 16, 150);
  };
  return { fit, draw, happened, reset: () => { grains = []; burst = null; for (const o of bodies) { o.j = null; o.landed = 9; } } };
}
