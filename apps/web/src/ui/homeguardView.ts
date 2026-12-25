// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BOXES, ENTRIES, H, SPOTS, W, can, type Burglar, type Effect, type Game, type Happened, type Job, type P } from '../lib/games/homeguard';
import { feather, head, LINE, person, picture, thing, trainPicture, type Look } from './homeguardArt';
import houseUrl from '../assets/homeguard/house.webp';
import chairUrl from '../assets/homeguard/chair.webp';

type C = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
/** Parts of the house picture that hide whoever stands behind them: the outline, and where the part meets the floor. */
const FRONT: { p: [number, number][]; y: number }[] = [
  { p: [[1302, 250], [1350, 250], [1354, 277], [1379, 277], [1402, 284], [1404, 366], [1380, 368], [1376, 404], [1270, 404], [1274, 368], [1250, 364], [1250, 282], [1275, 277], [1302, 277]], y: 404 },
  { p: [[392, 647], [430, 647], [434, 652], [488, 647], [488, 720], [392, 720]], y: 719 },
  { p: [[637, 342], [673, 342], [673, 410], [637, 410]], y: 410 }, { p: [[1000, 341], [1037, 341], [1037, 410], [1000, 410]], y: 410 },
  { p: [[688, 604], [724, 604], [724, 752], [688, 752]], y: 752 }, { p: [[977, 602], [1015, 602], [1018, 620], [1018, 752], [977, 752]], y: 752 },
  { p: [[1310, 640], [1380, 640], [1376, 676], [1372, 708], [1318, 708], [1314, 676]], y: 708 },
  { p: [[618, 584], [640, 569], [669, 578], [669, 606], [664, 624], [628, 631], [600, 632], [586, 606]], y: 632 },
  { p: [[720, 690], [746, 668], [776, 690], [772, 736], [724, 740]], y: 746 }, { p: [[924, 690], [952, 668], [980, 690], [976, 740], [928, 736]], y: 746 },
  { p: [[764, 741], [792, 741], [792, 797], [764, 799]], y: 800 }, { p: [[902, 741], [929, 741], [929, 799], [902, 797]], y: 800 },
  { p: [[606, 776], [630, 764], [656, 776], [652, 826], [644, 880], [618, 880], [610, 826]], y: 880 }, { p: [[1034, 776], [1058, 764], [1084, 776], [1080, 826], [1072, 880], [1046, 880], [1038, 826]], y: 880 },
];
const round = (x: number, y: number, rx: number, ry: number) => Array.from({ length: 14 }, (_, i): [number, number] => [x + Math.cos(i / 14 * TAU) * rx, y + Math.sin(i / 14 * TAU) * ry]);
for (const [x, y, rx, ry] of [[532, 842, 62, 45], [1157, 844, 58, 44], [72, 896, 72, 66], [1598, 896, 74, 66], [14, 182, 50, 78], [8, 520, 50, 74], [8, 740, 42, 76], [1662, 118, 50, 52], [1660, 320, 50, 74], [1664, 546, 48, 72], [1668, 740, 44, 74]]) FRONT.push({ p: round(x, y, rx, ry), y: y + ry });
/** Where lights stand in the picture: x, y, size, colour, how much it flickers. */
const LAMPS: [number, number, number, string, number][] = [[434, 552, 190, '#ff9a3c', 0.22], [232, 190, 150, '#ffd27a', 0.03], [610, 540, 150, '#ffc65a', 0.06], [1405, 548, 130, '#ffd27a', 0.03], [630, 818, 105, '#ffb347', 0.08], [1058, 818, 105, '#ffb347', 0.08], [840, 135, 190, '#ffc65a', 0.06], [363, 470, 60, '#ffc65a', 0.2], [500, 470, 60, '#ffc65a', 0.2], [1306, 330, 230, '#ffcf8a', 0.02], [848, 520, 260, '#ffb870', 0.02], [1168, 640, 210, '#ffb870', 0.02]];
const TREE = [[575, 494], [607, 499], [640, 490], [566, 535], [582, 534], [606, 528], [628, 522], [652, 507], [631, 552], [548, 543]];
const WORD: Record<Effect, string[]> = { slip: ['WHOOPS!', 'ZIIIP!'], stuck: ['STUCK!', 'SQUELCH!'], bonk: ['BONK!', 'CLANG!'], fright: ['BOO!', 'EEEK!'], feathers: ['POOF!', 'CLUCK!'], tangle: ['TANGLED!', 'TWANG!'], soak: ['SPLASH!', 'BRRR!'] };
const SAY: Record<Effect, string[]> = { slip: ['My back!', 'Who left this here?'], stuck: ['My shoe!', 'I cannot move!'], bonk: ['I see stars...', 'Ding dong?'], fright: ['Who is there?!', 'A ghost!'], feathers: ['Bock, bock?', 'I am a chicken!'], tangle: ['Get it off me!', 'So pretty. So tight.'], soak: ['Cold! Cold!', 'Who turned the light off?'] };
const POSE: Record<Effect, Look['pose']> = { slip: 'fall', stuck: 'stuck', bonk: 'dizzy', fright: 'scared', feathers: 'flap', tangle: 'tangled', soak: 'dizzy' };
interface Bit { k: 'feather' | 'star' | 'drop' | 'puff' | 'marble' | 'bubble' | 'snow' | 'spark'; x: number; y: number; vx: number; vy: number; t: number; life: number; s: number; g: number; c: string }
interface Word { x: number; y: number; t: number; text: string; big: boolean; colour: string }
interface Talk { b: number; t: number; text: string }
const COLOURS = ['#3f9be0', '#e2553f', '#4fb457', '#f0b42e', '#a463d6'];

export interface Seen { game: Game; /** Lit up: the thing the pointer or the keys are on. */ hot?: Job }

/** Draws Home Guard. The house is the person's own picture; everything that moves is drawn over it. */
export class HomeGuardView {
  private house = picture(houseUrl);
  private chair = picture(chairUrl);
  private t = 0; private camX = W / 2; private bits: Bit[] = []; private words: Word[] = []; private talks: Talk[] = []; private shake = 0; private flash = 0; private cheer = 0; private siren = 0;
  private flakes = Array.from({ length: 90 }, (_, i) => ({ x: (i * 397.3) % W, y: (i * 211.7) % H, v: 26 + (i * 13) % 30, r: 1.4 + (i % 5) * 0.55 }));
  private glow = new Map<string, HTMLCanvasElement>();
  /** Points of the picture per CSS pixel, and the part of it that is shown. */
  scale = 1; left = 0; top = 0; width = W; height = H;

  clear() { this.bits = []; this.words = []; this.talks = []; this.shake = this.flash = this.siren = this.cheer = 0; this.camX = -1; }
  /** The point of the house under a point of the field (CSS pixels from its corner). */
  at(x: number, y: number): P { return { x: this.left + x * this.scale, y: this.top + y * this.scale }; }
  /** What a tap means: the nearest thing that can be done there. */
  hit(g: Game, p: P): Job | undefined {
    let best: Job | undefined, bd = Infinity;
    const reach = Math.max(38, 25 * this.scale);
    const test = (j: Job, x: number, y: number, r = reach) => { if (!can(g, j)) return; const d = Math.hypot(x - p.x, y - p.y); if (d < r && d < bd) { bd = d; best = j; } };
    SPOTS.forEach((s, i) => { test({ at: 'spot', i }, s.x, s.y, reach * 1.15); if (s.door) test({ at: 'spot', i }, s.x, s.y - 60); });
    BOXES.forEach((b, i) => { test({ at: 'box', i }, b.ix, b.iy); test({ at: 'box', i }, b.ix, b.iy + 26); });
    test({ at: 'chair', i: 0 }, 236, 690, reach * 1.4); test({ at: 'chair', i: 0 }, 228, 604);
    test({ at: 'bar', i: 0 }, 848, 740, reach * 2); test({ at: 'lock', i: 0 }, 1306, 165, reach * 1.3); test({ at: 'lock', i: 0 }, 1306, 92); test({ at: 'phone', i: 0 }, 1342, 583, reach * 1.2); test({ at: 'phone', i: 0 }, 1338, 498);
    return best;
  }

  private bit(k: Bit['k'], x: number, y: number, n: number, speed: number, up = 0) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = speed * (0.4 + Math.random() * 0.8); this.bits.push({ k, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - up, t: 0, life: 0.7 + Math.random() * 0.9, s: 0.7 + Math.random() * 0.7, g: k === 'feather' ? 26 : k === 'puff' || k === 'bubble' ? -24 : 330, c: COLOURS[i % 5] }); }
    if (this.bits.length > 260) this.bits.splice(0, this.bits.length - 260);
  }
  private word(x: number, y: number, text: string, colour: string, big = true) { this.words.push({ x, y, t: 0, text, big, colour }); }
  happened(g: Game, o: Happened) {
    if (o.found) { const b = BOXES[o.found.box]; this.bit('puff', b.ix, b.iy, 5, 40); if (o.found.item) this.bit('spark', b.ix, b.iy, 9, 130, 60); }
    if (o.set) { const s = SPOTS[o.set.spot]; this.bit('spark', s.x, s.y - 10, o.set.recipe ? 14 : 6, 130, 50); if (o.set.recipe) this.word(s.x, s.y - 74, o.set.name, '#ffe27a', false); }
    for (const h of o.hit) {
      const b = g.burglars[h.b], e = h.trap.effect, i = Math.floor(Math.random() * 2);
      this.word(b.x, b.y - 128, WORD[e][i], e === 'soak' ? '#8fdcff' : e === 'fright' ? '#d5b3ff' : '#ffd23f'); this.talks = this.talks.filter((t) => t.b !== h.b); this.talks.push({ b: h.b, t: -0.7, text: SAY[e][i] }); this.shake = 0.25 + h.trap.power * 0.06;
      const has = (x: string) => h.trap.items.includes(x as never);
      this.bit('star', b.x, b.y - 70, 7, 190, 90);
      if (e === 'feathers' || has('pillow')) this.bit('feather', b.x, b.y - 60, 24, 170, 60);
      if (e === 'soak' || has('bucket')) this.bit('drop', b.x, b.y - 95, 26, 170, 70);
      if (has('marbles')) this.bit('marble', b.x, b.y - 10, 14, 210, 60);
      if (has('soap')) this.bit('bubble', b.x, b.y - 20, 14, 80, 20);
    }
    for (const i of o.scared) { const b = g.burglars[i]; this.talks = this.talks.filter((t) => t.b !== i); this.talks.push({ b: i, t: 0, text: ['I want to go home!', 'This house is haunted!', 'Never again!'][i % 3] }); }
    if (o.caught !== undefined) { this.word(g.boy.x, g.boy.y - 120, 'GOTCHA!', '#ff8a7a'); this.flash = 0.5; this.shake = 0.3; this.talks.push({ b: o.caught, t: 0, text: 'Ha ha ha!' }); }
    if (o.stolen !== undefined) { this.flash = 0.5; const b = g.burglars[o.stolen]; this.word(b.x, Math.max(120, b.y - 100), 'GONE!', '#ff8a7a'); }
    for (const i of o.drop) { const b = g.burglars[i]; this.bit('puff', b.x, b.y - 30, 8, 80); }
    for (const i of o.shut) { const b = g.burglars[i]; this.talks.push({ b: i, t: 0, text: b.kind === 'big' ? 'Step aside!' : 'Shut?!' }); }
    if (o.broke !== undefined) { const e = ENTRIES[o.broke]; this.word(e.in.x, e.in.y - 60, 'CRASH!', '#ff8a7a'); this.shake = 0.4; this.bit('puff', e.in.x, e.in.y, 14, 150); }
    if (o.stepped !== undefined) this.talks.push({ b: o.stepped, t: 0, text: 'Too simple!' });
    for (const i of o.entered) { const e = ENTRIES[g.burglars[i].entry]; this.bit('snow', e.in.x, e.in.y - 30, 10, 90); }
    if (o.police) { this.siren = 4; }
    if (o.secured && o.secured !== 'grab') { const p = o.secured === 'chair' ? { x: 848, y: 700 } : o.secured === 'lock' ? { x: 1306, y: 150 } : { x: 1342, y: 560 }; this.bit('spark', p.x, p.y, 16, 150, 40); this.word(p.x, p.y - 34, o.secured === 'phone' ? 'On their way!' : 'Secured!', '#ffe27a', false); }
    if (o.dawn) this.cheer = 99;
  }
  tick(dt: number) {
    this.t += dt; this.shake = Math.max(0, this.shake - dt); this.flash = Math.max(0, this.flash - dt); this.siren = Math.max(0, this.siren - dt);
    for (const b of this.bits) { b.t += dt; b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; const f = Math.exp(-dt * (b.k === 'feather' || b.k === 'puff' || b.k === 'bubble' ? 3 : 1)); b.vx *= f; if (b.k === 'feather') b.vy *= f; }
    this.bits = this.bits.filter((b) => b.t < b.life); for (const w of this.words) w.t += dt; this.words = this.words.filter((w) => w.t < 1.35); for (const t of this.talks) t.t += dt; this.talks = this.talks.filter((t) => t.t < 2);
    for (const f of this.flakes) { f.y += f.v * dt; f.x += Math.sin(this.t * 0.8 + f.r * 9) * 14 * dt; if (f.y > H + 6) { f.y = -6; f.x = (f.x + 613) % W; } }
  }

  draw(c: C, s: Seen) {
    const g = s.game, cw = c.canvas.width, ch = c.canvas.height, css = c.canvas.clientWidth || cw, t = this.t;
    // On a wide field the whole house; on a narrow one as much as fits, and the picture follows the boy.
    const k = Math.max(cw / W, ch / H), vw = cw / k, vh = ch / k;
    const goal = Math.max(vw / 2, Math.min(W - vw / 2, g.boy.x));
    if (this.camX < 0) this.camX = goal; else this.camX += (goal - this.camX) * 0.09;
    this.camX = Math.max(vw / 2, Math.min(W - vw / 2, this.camX));
    this.width = vw; this.height = vh; this.left = this.camX - vw / 2; this.top = (H - vh) / 2; this.scale = vw / css;
    // Signs keep a readable size on a small screen.
    const m = Math.max(1, Math.min(1.6, this.scale * 0.8));
    const jx = this.shake ? Math.sin(t * 90) * this.shake * 16 : 0, jy = this.shake ? Math.cos(t * 77) * this.shake * 11 : 0;
    c.setTransform(k, 0, 0, k, (-this.left + jx) * k, (-this.top + jy) * k);
    if (!this.house.complete || !this.house.naturalWidth) { c.fillStyle = '#7f88cf'; c.fillRect(0, 0, W, H); return; }
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.house, 0, 0, W, H);
    this.kitchenWindow(c, g); this.frontDoor(c, g);
    const toys = trainPicture(); if (g.boxes[3].item === 'train' && toys.complete && toys.naturalWidth) c.drawImage(toys, 190, 328, 114, 70); this.tracks(c, g);

    // The places for traps, then everybody by how near he is, with the parts of the house that hide him.
    const picked = g.picked.length > 0;
    SPOTS.forEach((p, i) => {
      if (g.traps[i]) { if (!p.door) this.trap(c, g, i, m); return; }
      if (g.phase !== 'prep' && !picked) return;
      const on = s.hot?.at === 'spot' && s.hot.i === i, r = (p.door ? 24 : 30) * (picked ? 1 + Math.sin(t * 5 + i) * 0.06 : 0.86);
      c.save(); c.translate(p.x, p.y); c.setLineDash([10, 8]); c.lineDashOffset = -t * 16; c.lineWidth = picked ? 4.5 : 3; c.strokeStyle = on ? '#fff' : picked ? '#ffe21f' : 'rgba(255,240,170,.5)';
      c.beginPath(); c.ellipse(0, 0, r, r * 0.58, 0, 0, TAU); if (picked) { c.fillStyle = 'rgba(255,226,31,.22)'; c.fill(); } c.stroke(); c.setLineDash([]);
      if (picked) { c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-8, 0); c.lineTo(8, 0); c.moveTo(0, -6); c.lineTo(0, 6); c.stroke(); }
      c.restore();
    });
    this.places(c, s, m);
    const list: { y: number; d: () => void }[] = [];
    const people: { x: number; y: number }[] = [g.boy, ...g.burglars.filter((b) => b.mode !== 'wait' && b.mode !== 'gone')];
    for (const f of FRONT) if (people.some((q) => q.y < f.y && q.y > f.y - 200 && Math.abs(q.x - f.p[0][0]) < 230)) list.push({ y: f.y, d: () => { c.save(); c.beginPath(); f.p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.clip(); const xs = f.p.map((q) => q[0]), ys = f.p.map((q) => q[1]), x0 = Math.max(0, Math.min(...xs) - 1), y0 = Math.max(0, Math.min(...ys) - 1), w = Math.min(W, Math.max(...xs) + 1) - x0, h = Math.min(H, Math.max(...ys) + 1) - y0; c.drawImage(this.house, x0, y0, w, h, x0, y0, w, h); c.restore(); } });
    if (g.chair === 'home') list.push({ y: 744, d: () => this.seat(c, 235, 744) }); else if (g.chair === 'door') list.push({ y: 757, d: () => this.seat(c, 848, 757) }); else if (g.chair === 'broken') list.push({ y: 700, d: () => { c.save(); c.translate(764, 640); c.rotate(-1.2); this.seat(c, 0, 40); c.restore(); } });
    SPOTS.forEach((p, i) => { if (p.door && g.traps[i]) list.push({ y: p.y + 2, d: () => this.trap(c, g, i, m) }); });
    list.push({ y: g.boy.y, d: () => this.boy(c, g) });
    g.burglars.forEach((b, i) => { if (b.mode !== 'wait' && b.mode !== 'gone') list.push({ y: b.mode === 'climb' || b.mode === 'enter' ? b.y + (b.entry === 1 ? 30 : 0) : b.y, d: () => this.burglar(c, b, i) }); });
    list.sort((a, b) => a.y - b.y); for (const l of list) l.d();

    // The night comes with the burglars; the lamps stay warm.
    const night = g.phase === 'siege' || g.phase === 'over' ? 1 : g.phase === 'prep' ? Math.max(0, 1 - g.time / 25) * 0.6 : 0;
    if (night > 0) { c.save(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = night; c.fillStyle = '#b9b4e0'; c.fillRect(0, 0, W, H); c.restore(); }
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const [x, y, r, col, fl] of LAMPS) { c.globalAlpha = (0.13 + night * 0.17) * (1 + Math.sin(t * 9 + x) * fl + Math.sin(t * 23 + y) * fl * 0.6); c.drawImage(this.light(col), x - r, y - r, r * 2, r * 2); }
    TREE.forEach(([x, y], i) => { c.globalAlpha = 0.3 + 0.3 * Math.sin(t * 3 + i * 2.1); c.drawImage(this.light(['#ffd257', '#ff7a5a', '#8ad8ff'][i % 3]), x - 20, y - 20, 40, 40); });
    c.restore();
    if (this.siren) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.3 * Math.min(1, this.siren); c.fillStyle = Math.sin(t * 16) > 0 ? '#3050ff' : '#ff3040'; c.fillRect(0, 0, W, H); c.restore(); }

    // Snow falls outside only.
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.moveTo(88, 82); c.lineTo(88, 800); c.lineTo(1586, 800); c.lineTo(1586, 82); c.closePath(); c.clip('evenodd'); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); for (const f of this.flakes) { c.moveTo(f.x + f.r, f.y); c.arc(f.x, f.y, f.r * 1.3, 0, TAU); } c.fill(); c.restore();

    for (const b of this.bits) this.piece(c, b);
    this.signs(c, s, m); this.visitors(c, g, m);
    for (const q of this.talks) { const b = g.burglars[q.b]; if (q.t < 0 || !b || b.mode === 'gone') continue; this.speech(c, b.x, Math.max(this.top + 120, b.y - (b.kind === 'big' ? 152 : 126)), q.text, m); }
    for (const w of this.words) {
      const p = Math.min(1, w.t / 0.16), z = (w.big ? 46 : 30) * (0.5 + p * 0.5 + Math.sin(p * Math.PI) * 0.25) * Math.min(m, 1.35); c.save(); c.globalAlpha = Math.min(1, (1.35 - w.t) * 3); c.font = `900 ${z}px system-ui, sans-serif`; const half = c.measureText(w.text).width / 2 + 8;
      c.translate(Math.max(this.left + half, Math.min(this.left + vw - half, w.x)), Math.max(this.top + 110, w.y) - w.t * 26); if (w.big) c.rotate(-0.09); c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = LINE; c.lineWidth = z * 0.26; c.strokeText(w.text, 0, 0); c.fillStyle = w.colour; c.fillText(w.text, 0, 0); c.restore();
    }
    if (this.flash) { c.fillStyle = `rgba(255,60,50,${this.flash * 0.5})`; c.fillRect(0, 0, W, H); }
    this.arrows(c, g, m);
  }

  private light(col: string): HTMLCanvasElement {
    let l = this.glow.get(col);
    if (!l) { l = document.createElement('canvas'); l.width = l.height = 128; const x = l.getContext('2d')!, r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, col); r.addColorStop(1, '#0000'); x.fillStyle = r; x.fillRect(0, 0, 128, 128); this.glow.set(col, l); }
    return l;
  }
  private seat(c: C, x: number, y: number) { c.fillStyle = 'rgba(38,16,14,.3)'; c.beginPath(); c.ellipse(x + 2, y - 4, 48, 11, 0, 0, TAU); c.fill(); if (this.chair.complete && this.chair.naturalWidth) c.drawImage(this.chair, x - 51, y - 112, 108, 120); }
  private kitchenWindow(c: C, g: Game) {
    const x = 1240, y = 134, w = 133, h = 64, open = g.burglars.some((b) => b.entry === 1 && (b.mode === 'enter' || b.mode === 'climb')) || (g.phase === 'siege' && g.lock !== 'locked' && g.burglars.some((b) => b.entry === 1 && b.mode !== 'wait' && b.mode !== 'come' && b.mode !== 'round'));
    c.save(); c.fillStyle = '#d9974f'; c.strokeStyle = LINE; c.lineWidth = 2.4; c.beginPath(); c.rect(x, y, w, h); c.fill(); c.stroke();
    const gr = c.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#26347f'); gr.addColorStop(1, '#5367c4'); c.fillStyle = gr; c.fillRect(x + 10, y + 7, w - 20, h - 15);
    c.save(); c.beginPath(); c.rect(x + 10, y + 7, w - 20, h - 15); c.clip(); c.fillStyle = '#dfe6ff'; c.beginPath(); c.ellipse(x + 34, y + h - 5, 34, 11, 0, 0, TAU); c.ellipse(x + 102, y + h - 3, 40, 12, 0, 0, TAU); c.fill(); for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(x + 14 + (i * 37) % (w - 28), y + 8 + (i * 23 + this.t * 14) % (h - 20), 1.5, 0, TAU); c.fill(); }
    if (open) { c.fillStyle = 'rgba(14,18,52,.75)'; c.fillRect(x + 10, y + h * 0.42, w - 20, h); } c.restore();
    c.strokeStyle = '#e8b06a'; c.lineWidth = 6; c.beginPath(); c.moveTo(x + w / 2, y + 7); c.lineTo(x + w / 2, open ? y + h * 0.42 : y + h - 8); c.moveTo(x + 10, y + h * (open ? 0.42 : 0.5)); c.lineTo(x + w - 10, y + h * (open ? 0.42 : 0.5)); c.stroke();
    c.fillStyle = '#c17f3b'; c.beginPath(); c.roundRect(x - 5, y + h - 8, w + 10, 9, 3); c.fill(); c.strokeStyle = LINE; c.lineWidth = 2; c.stroke();
    if (g.lock === 'locked') { c.translate(x + w / 2, y + h / 2 + 4); this.lock(c, '#ffd23f', 1); }
    if (g.lock === 'broken') { c.strokeStyle = '#eef3ff'; c.lineWidth = 2.4; c.beginPath(); for (const a of [0.3, 1.4, 2.6, 3.7, 5]) { c.moveTo(x + 40, y + 28); c.lineTo(x + 40 + Math.cos(a) * 26, y + 28 + Math.sin(a) * 17); } c.stroke(); }
    c.restore();
  }
  private lock(c: C, col: string, s: number) { c.save(); c.scale(s, s); c.lineWidth = 9; c.strokeStyle = LINE; c.beginPath(); c.arc(0, -8, 8.5, Math.PI, 0); c.stroke(); c.lineWidth = 4.4; c.strokeStyle = col; c.beginPath(); c.moveTo(-8.500, -2); c.arc(0, -8, 8.5, Math.PI, 0); c.lineTo(8.500, -2); c.stroke(); c.fillStyle = col; c.strokeStyle = LINE; c.lineWidth = 2.6; c.beginPath(); c.roundRect(-13, -5, 26, 19, 4); c.fill(); c.stroke(); c.fillStyle = LINE; c.beginPath(); c.arc(0, 3, 3, 0, TAU); c.fill(); c.fillRect(-1.4, 3, 2.8, 7); c.restore(); }
  private frontDoor(c: C, g: Game) {
    const open = g.chair !== 'door' && g.burglars.some((b) => b.entry === 0 && !['wait', 'come', 'round', 'shut', 'gone'].includes(b.mode)) || (g.chair === 'broken' && g.phase === 'siege');
    c.save(); c.strokeStyle = LINE; c.lineWidth = 3;
    if (open) { c.fillStyle = '#9c4630'; c.beginPath(); c.moveTo(794, 758); c.lineTo(806, 700); c.lineTo(806, 742); c.lineTo(794, 798); c.closePath(); c.fill(); c.stroke(); }
    else {
      const gr = c.createLinearGradient(0, 752, 0, 800); gr.addColorStop(0, '#c05a3b'); gr.addColorStop(1, '#8c3b28'); c.fillStyle = gr; c.beginPath(); c.roundRect(794, 756, 107, 43, 3); c.fill(); c.stroke(); c.fillStyle = '#d98a62'; c.fillRect(796, 757, 103, 6);
      c.strokeStyle = 'rgba(60,20,16,.5)'; c.lineWidth = 2.4; for (const x of [802, 868]) { c.beginPath(); c.roundRect(x, 768, 26, 24, 3); c.stroke(); }
      c.lineWidth = 9; c.strokeStyle = LINE; c.beginPath(); c.arc(848, 780, 11, 0, TAU); c.stroke(); c.lineWidth = 6; c.strokeStyle = '#3f8f4d'; c.beginPath(); c.arc(848, 780, 11, 0, TAU); c.stroke(); c.fillStyle = '#e2353f'; for (const a of [0.4, 1.7, 2.9, 4.2, 5.4]) { c.beginPath(); c.arc(848 + Math.cos(a) * 11, 780 + Math.sin(a) * 11, 2.2, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(892, 780, 3.4, 0, TAU); c.fill();
    }
    c.restore();
  }
  /** Tracks in the snow, one row for each burglar who will come. */
  private tracks(c: C, g: Game) {
    if (g.phase !== 'prep' && g.phase !== 'siege') return;
    const gone = g.phase === 'siege' ? 99 : g.prep - g.time, count = [0, 0, 0];
    g.burglars.forEach((b, i) => {
      if (b.mode !== 'wait') return;
      const n = count[b.entry]++, q = n % 2 ? 1 : -1, off = Math.ceil(n / 2) * 34 * q;
      const from = b.entry === 0 ? { x: 848 + off * 2.4 + 60 * q, y: 938 } : b.entry === 1 ? { x: 1306 + (n % 2 ? -1 : 1) * 250, y: 26 } : { x: 34 + n * 10, y: n % 2 ? 90 : 640 }, to = b.entry === 0 ? { x: 848 + off * 0.5, y: 812 } : b.entry === 1 ? { x: 1306 + (n % 2 ? -30 : 30), y: 62 } : { x: 70, y: n % 2 ? 236 : 304 };
      const len = Math.hypot(to.x - from.x, to.y - from.y), steps = Math.floor(len / 19), a = Math.atan2(to.y - from.y, to.x - from.x), show = Math.min(steps, Math.floor((gone - 0.6 - i * 0.9) * 9));
      for (let s = 0; s < show; s++) { const f = s / steps, e = s % 2 ? 6 : -6; c.save(); c.translate(from.x + (to.x - from.x) * f - Math.sin(a) * e, from.y + (to.y - from.y) * f + Math.cos(a) * e); c.rotate(a); c.fillStyle = 'rgba(58,66,150,.72)'; c.beginPath(); c.ellipse(3, 0, 7, 4.4, 0, 0, TAU); c.ellipse(-7, 0, 3.6, 3.4, 0, 0, TAU); c.fill(); c.restore(); }
    });
  }
  private trap(c: C, g: Game, i: number, m: number) {
    const p = SPOTS[i], tr = g.traps[i]!, t = this.t, z = Math.min(m, 1.25);
    c.save(); c.translate(p.x, p.y);
    c.fillStyle = 'rgba(38,16,14,.26)'; c.beginPath(); c.ellipse(0, 6, 34, 13, 0, 0, TAU); c.fill();
    const rope = tr.items.length === 2 && tr.items.includes('rope') && p.door && tr.recipe;
    if (rope) {
      const other = tr.items.find((x) => x !== 'rope') ?? 'rope', a = Math.sin(t * 2 + i) * 0.1;
      c.save(); c.translate(0, -122); c.rotate(a); c.lineCap = 'round'; for (const [col, w] of [[LINE, 8], ['#d3a05c', 4.4]] as const) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 30); c.stroke(); } c.translate(0, 52); c.scale(z, z); thing(c, other, t); c.restore();
      c.strokeStyle = 'rgba(214,170,100,.95)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-22, -2); c.quadraticCurveTo(0, 5, 22, -2); c.stroke();
    } else tr.items.forEach((it, n) => { c.save(); c.translate(tr.items.length === 2 ? (n ? 17 : -17) : 0, n ? 2 : -7); c.scale(0.92 * z, 0.92 * z); thing(c, it, t); c.restore(); });
    c.restore();
  }
  private boy(c: C, g: Game) {
    const b = g.boy, j = b.doing;
    let dx = b.dx, dy = b.dy, pose: Look['pose'];
    if (j) { const at = j.at === 'box' ? { x: BOXES[j.i].ix, y: BOXES[j.i].iy } : j.at === 'spot' ? SPOTS[j.i] : j.at === 'lock' ? { x: 1306, y: 140 } : j.at === 'phone' ? { x: 1342, y: 580 } : j.at === 'chair' ? { x: 235, y: 712 } : { x: 848, y: 760 }; dx = at.x - b.x; dy = at.y - b.y; pose = 'reach'; }
    if (g.chair === 'held') pose = 'push';
    if (g.phase === 'night') { pose = 'cheer'; dx = 0; dy = 1; } else if (g.phase === 'over') { pose = 'scared'; dx = 0; dy = 1; }
    if (g.chair === 'held' && dy < -0.5) this.seat(c, b.x, b.y - 10);
    c.save(); c.translate(b.x, b.y); if (b.safe && g.phase !== 'over') c.globalAlpha = Math.sin(this.t * 24) > 0 ? 1 : 0.45;
    person(c, 'boy', { dx, dy, moving: b.moving, t: this.t, run: true, pose, at: pose === 'scared' ? 1 : 0 }); c.restore();
    if (g.chair === 'held' && dy >= -0.5) this.seat(c, b.x + (Math.abs(b.dx) > 0.5 ? Math.sign(b.dx) * 46 : 0), b.y + (Math.abs(b.dx) > 0.5 ? 4 : 26));
  }
  private burglar(c: C, b: Burglar, i: number) {
    const t = this.t + i * 1.7; let pose: Look['pose'], at = 0, dx = b.dx, dy = b.dy;
    if (b.mode === 'hit') { pose = POSE[b.effect]; at = 1 - b.t / 2.6; dx = b.effect === 'slip' ? (b.dx < 0 ? -1 : 1) : 0.2; dy = 1; if (b.effect === 'slip') dy = 0; }
    else if (b.mode === 'laugh') { pose = 'laugh'; dx = 0; dy = 1; } else if (b.mode === 'flee') pose = 'panic'; else if (b.mode === 'take') { pose = 'reach'; dx = 0.2; dy = -1; } else if (b.mode === 'come' || b.mode === 'shut') pose = b.mode === 'shut' ? 'reach' : 'creep'; else if (b.mode === 'chase') pose = 'reach'; else if (!b.sack) pose = 'creep';
    c.save(); c.translate(b.x, b.y);
    if (b.mode === 'climb' || b.mode === 'enter') { const p = b.mode === 'enter' ? 1 - b.t / 1.1 : b.t / 0.7; if (b.entry !== 0) { c.translate(0, -Math.sin(p * Math.PI) * 24); } }
    person(c, b.kind, { dx, dy, moving: b.moving, t, run: b.mode === 'flee' || b.mode === 'chase' || b.mode === 'round', pose, at, sack: b.sack, wear: b.wear });
    const tall = b.kind === 'big' ? 156 : 124;
    if (b.mode === 'hit' && b.effect !== 'fright') for (let n = 0; n < 4; n++) { const a = this.t * 4 + n * TAU / 4; c.save(); c.translate((b.effect === 'slip' ? (b.dx < 0 ? 52 : -52) : 0) + Math.cos(a) * 30, (b.effect === 'slip' ? -42 : -tall + 4) + Math.sin(a) * 9); this.star(c, 8, '#ffd93f'); c.restore(); }
    if (b.mode === 'chase') { c.font = '900 40px system-ui, sans-serif'; c.textAlign = 'center'; c.lineWidth = 9; c.strokeStyle = LINE; c.lineJoin = 'round'; c.strokeText('!', 0, -tall - 6); c.fillStyle = '#ff5a48'; c.fillText('!', 0, -tall - 6); }
    // His nerve, as little lights over his head.
    if (b.mode !== 'come' && b.mode !== 'round' && b.mode !== 'climb' && b.mode !== 'flee' && b.mode !== 'chase' && !(b.mode === 'hit' && (b.effect === 'slip' || b.effect === 'fright'))) { const w = b.most * 13; c.fillStyle = 'rgba(30,18,28,.8)'; c.beginPath(); c.roundRect(-w / 2 - 5, -tall - 14, w + 10, 16, 8); c.fill(); for (let n = 0; n < b.most; n++) { c.fillStyle = n < b.nerve ? '#ffb52e' : 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(-w / 2 + 6.5 + n * 13, -tall - 6, 4.5, 0, TAU); c.fill(); } }
    if (b.mode === 'take') { const p = 1 - b.t / 2.6; c.lineWidth = 11; c.strokeStyle = 'rgba(30,18,28,.8)'; c.beginPath(); c.arc(44, -tall + 10, 13, 0, TAU); c.stroke(); c.lineWidth = 6; c.strokeStyle = '#ff5a48'; c.beginPath(); c.arc(44, -tall + 10, 13, -Math.PI / 2, -Math.PI / 2 + TAU * p); c.stroke(); }
    c.restore();
  }
  private star(c: C, r: number, col: string) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fillStyle = col; c.strokeStyle = LINE; c.lineWidth = 2.6; c.lineJoin = 'round'; c.stroke(); c.fill(); }
  private piece(c: C, b: Bit) {
    c.save(); c.globalAlpha = Math.min(1, (b.life - b.t) * 3); c.translate(b.x, b.y);
    if (b.k === 'feather') { c.rotate(b.t * 2.4 + b.s * 5); feather(c, 0, 0, b.s, b.s * 1.3); }
    else if (b.k === 'star') { c.rotate(b.t * 6); this.star(c, 9 * b.s, '#ffd93f'); }
    else if (b.k === 'spark') { c.rotate(b.t * 5); this.star(c, 5.5 * b.s, '#fff3b0'); }
    else if (b.k === 'marble') { c.fillStyle = b.c; c.strokeStyle = LINE; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 6 * b.s, 0, TAU); c.fill(); c.stroke(); }
    else if (b.k === 'bubble') { c.fillStyle = 'rgba(222,244,255,.6)'; c.strokeStyle = '#7fb2d8'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 10 * b.s, 0, TAU); c.fill(); c.stroke(); }
    else { c.fillStyle = b.k === 'drop' ? '#69c7f5' : b.k === 'snow' ? '#fff' : 'rgba(245,232,214,.75)'; c.beginPath(); c.arc(0, 0, (b.k === 'puff' ? 11 : 5) * b.s, 0, TAU); c.fill(); }
    c.restore();
  }
  /** A round sign with a tip, like the ones in the picture. */
  private sign(c: C, x: number, y: number, r: number, hot: boolean, inside: () => void, tip = true) {
    c.save(); c.translate(x, y + Math.sin(this.t * 3 + x) * 3); if (hot) c.scale(1.14, 1.14); c.fillStyle = hot ? '#fff' : '#ffe21f';
    if (tip) { c.beginPath(); c.moveTo(-r * 0.42, r * 0.8); c.lineTo(r * 0.42, r * 0.8); c.lineTo(0, r * 1.5); c.closePath(); c.fill(); }
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.fillStyle = '#33211f'; c.beginPath(); c.arc(0, 0, r * 0.85, 0, TAU); c.fill(); c.scale(r / 30, r / 30); inside(); c.restore();
  }
  /** The small signs on what can be searched; whoever stands before them hides them. */
  private places(c: C, s: Seen, m: number) {
    const g = s.game; if (g.phase !== 'prep' && g.phase !== 'siege') return;
    const hot = (i: number) => s.hot?.at === 'box' && s.hot.i === i, prep = g.phase === 'prep';
    BOXES.forEach((b, i) => {
      const box = g.boxes[i], on = hot(i);
      if (g.boy.doing?.at === 'box' && g.boy.doing.i === i) return;
      if (box.seen && box.item) { this.sign(c, b.ix, b.iy - 6, 21 * m, on, () => { c.scale(0.78, 0.78); thing(c, box.item!, this.t); }, false); return; }
      if (box.seen || g.chair === 'held') return;
      const r = (on ? 15 : prep ? 11 : 9) * m; c.save(); c.translate(b.ix, b.iy); c.globalAlpha = on ? 1 : prep ? 0.86 : 0.55; c.fillStyle = on ? '#fff' : '#ffe21f'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.fillStyle = '#33211f'; c.beginPath(); c.arc(0, 0, r * 0.82, 0, TAU); c.fill(); c.scale(r / 15, r / 15); c.strokeStyle = on ? '#fff' : '#ffe21f'; c.lineWidth = 2.6; c.lineCap = 'round'; c.beginPath(); c.arc(-1.500, -1.500, 4.600, 0, TAU); c.moveTo(2, 2); c.lineTo(6, 6); c.stroke(); c.restore();
    });
  }
  private signs(c: C, s: Seen, m: number) {
    const g = s.game; if (g.phase !== 'prep' && g.phase !== 'siege') return;
    const hot = (at: Job['at'], i = 0) => s.hot?.at === at && s.hot.i === i, prep = g.phase === 'prep';
    const yellow = '#ffe21f';
    if (g.chair === 'home' && prep) this.sign(c, 230, 606, 27 * m, hot('chair'), () => { c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineWidth = 6; for (const [a, l] of [[-0.62, 14], [-0.2, 18], [0.14, 18], [0.48, 15]]) { c.beginPath(); c.moveTo(Math.sin(a) * 5, 0); c.lineTo(Math.sin(a) * l + a * 4, -Math.cos(a) * l + 1); c.stroke(); } c.beginPath(); c.moveTo(7, 9); c.lineTo(14, 2); c.stroke(); c.beginPath(); c.ellipse(0, 7, 10, 10, 0, 0, TAU); c.fill(); });
    if (g.chair === 'held') this.sign(c, 848, 660, 30 * m, hot('bar'), () => { c.fillStyle = yellow; c.beginPath(); c.moveTo(-9, -15); c.lineTo(9, -15); c.lineTo(9, 1); c.lineTo(18, 1); c.lineTo(0, 18); c.lineTo(-18, 1); c.lineTo(-9, 1); c.closePath(); c.fill(); });
    if (g.lock === 'open' && prep) this.sign(c, 1306, 96, 25 * m, hot('lock'), () => this.lock(c, yellow, 0.95));
    if (!g.called) this.sign(c, 1341, 505, 27 * m, hot('phone'), () => { c.strokeStyle = yellow; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(-15, -4); c.quadraticCurveTo(0, -17, 15, -4); c.stroke(); c.fillStyle = yellow; c.beginPath(); c.moveTo(-7, -5); c.lineTo(7, -5); c.lineTo(13, 13); c.lineTo(-13, 13); c.closePath(); c.fill(); c.fillStyle = '#33211f'; c.beginPath(); c.arc(0, 5, 4, 0, TAU); c.fill(); });
    // How far the job is, over the boy.
    if (g.boy.doing) { const b = g.boy; c.save(); c.translate(b.x, b.y - 128); c.lineWidth = 13; c.strokeStyle = '#33211f'; c.beginPath(); c.arc(0, 0, 14 * m, 0, TAU); c.stroke(); c.lineWidth = 7; c.strokeStyle = yellow; c.beginPath(); c.arc(0, 0, 14 * m, -Math.PI / 2, -Math.PI / 2 + TAU * b.done); c.stroke(); c.restore(); }
  }
  /** What a burglar is after: a picture of it. */
  private want(c: C, b: Burglar) {
    if (b.hidden) { c.font = '900 34px system-ui, sans-serif'; c.textAlign = 'center'; c.fillStyle = '#8a4be0'; c.fillText('?', 0, 12); return; }
    c.lineJoin = 'round'; c.strokeStyle = LINE; c.lineWidth = 2.6;
    if (b.loot === 0) { c.fillStyle = '#d9343a'; c.beginPath(); c.roundRect(-14, -7, 28, 22, 3); c.fill(); c.stroke(); c.fillStyle = '#ffd23f'; c.fillRect(-3.5, -6, 7, 20); c.beginPath(); c.ellipse(-6, -11, 6, 4, 0.5, 0, TAU); c.ellipse(6, -11, 6, 4, -0.5, 0, TAU); c.fill(); c.stroke(); }
    else if (b.loot === 1) { c.fillStyle = '#f5d9b0'; c.beginPath(); c.moveTo(-15, 14); c.lineTo(-15, -1); c.lineTo(14, -8); c.lineTo(15, 14); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#f28fb0'; c.fillRect(-14, 3, 28, 4); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-15, 0); c.lineTo(14, -8); c.lineTo(14, -2); c.lineTo(-15, 3); c.closePath(); c.fill(); c.fillStyle = '#e2353f'; c.beginPath(); c.arc(2, -10, 4.5, 0, TAU); c.fill(); c.stroke(); }
    else { c.strokeStyle = '#a4662e'; c.lineWidth = 4; c.beginPath(); c.arc(0, -2, 15, -0.9, 1.9); c.stroke(); c.beginPath(); c.moveTo(-8, 16); c.lineTo(8, 16); c.stroke(); c.strokeStyle = LINE; c.lineWidth = 2.4; c.fillStyle = '#4aa8e0'; c.beginPath(); c.arc(-1, -2, 11.5, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#7cc254'; c.beginPath(); c.ellipse(-4, -5, 4.5, 3, 0.4, 0, TAU); c.ellipse(4, 2, 3.4, 5, 0.2, 0, TAU); c.fill(); }
  }
  /** Before they come: who comes to which door or window, and what for. */
  private visitors(c: C, g: Game, m: number) {
    if (g.phase !== 'prep' && g.phase !== 'siege') return;
    const gone = g.phase === 'siege' ? 99 : g.prep - g.time;
    ENTRIES.forEach((_, e) => {
      const list = g.burglars.map((b, i) => ({ b, i })).filter((q) => q.b.entry === e && q.b.mode === 'wait' && gone > 1.6 + q.i * 0.9); if (!list.length) return;
      const w = 96, h = 54, z = Math.min(m, 1.3), n = list.length, total = n * (h + 5);
      // Below the front door, left and right of the windows' tracks: side by side at the door, one under the other at the window on the left.
      const at = e === 0 ? 848 : e === 1 ? 1180 : 62, room = (e === 2 ? w : n * (w + 6)) * z / 2 + 12, away = at < this.left - 6 ? -1 : at > this.left + this.width + 6 ? 1 : 0;
      const px = Math.max(this.left + room, Math.min(this.left + this.width - room, at)), py = away ? (e === 0 ? 872 : e === 1 ? 150 : 270) : e === 0 ? 872 : e === 1 ? (this.width < W - 40 ? 150 : 44) : 180;
      list.forEach(({ b }, i) => {
        const x = e === 2 ? px : px + (i - (n - 1) / 2) * (w + 6) * z, y = e === 2 ? py + i * (h + 6) * z - (total - h) / 2 * z : py;
        c.save(); c.translate(Math.max(w * z / 2 + 4, x), y); if (away && (e === 2 || i === (away < 0 ? 0 : n - 1))) { const q = away * (w / 2 + 10) * z; c.fillStyle = '#ffe21f'; c.strokeStyle = LINE; c.lineWidth = 3; c.beginPath(); c.moveTo(q + away * 8, 0); c.lineTo(q - away * 14, -17); c.lineTo(q - away * 14, 17); c.closePath(); c.fill(); c.stroke(); } c.scale(z, z); c.fillStyle = 'rgba(255,253,246,.96)'; c.strokeStyle = LINE; c.lineWidth = 3.4; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 20); c.stroke(); c.fill();
        c.save(); c.translate(-22, 7); c.scale(0.66, 0.66); head(c, b.kind, 'front', { t: this.t + i }); c.restore();
        c.translate(24, 0); c.scale(0.98, 0.98); this.want(c, b); c.restore();
      });
    });
  }
  private speech(c: C, x: number, y: number, text: string, m: number) {
    const z = 20 * Math.min(m, 1.4); c.save(); c.font = `800 ${z}px system-ui, sans-serif`; const w = c.measureText(text).width + 26, h = z + 18; const q = Math.max(this.left + w / 2 + 6, Math.min(this.left + this.width - w / 2 - 6, x));
    c.fillStyle = '#fffdf6'; c.strokeStyle = LINE; c.lineWidth = 6; c.lineJoin = 'round'; c.beginPath(); c.roundRect(q - w / 2, y - h, w, h, h / 2); c.moveTo(x - 8, y - 2); c.lineTo(x + 2, y + 12); c.lineTo(x + 9, y - 2); c.stroke(); c.fill(); c.fillStyle = '#2a1719'; c.textAlign = 'center'; c.fillText(text, q, y - h / 2 + z * 0.36); c.restore();
  }
  /** On a narrow field: where the burglars are that cannot be seen. */
  private arrows(c: C, g: Game, m: number) {
    if (this.width > W - 40 || g.phase !== 'siege') return;
    const row = [0, 0];
    for (const b of g.burglars) {
      if (b.mode === 'wait' || b.mode === 'gone') continue;
      const l = b.x < this.left - 10, r = b.x > this.left + this.width + 10; if (!l && !r) continue;
      const n = row[r ? 1 : 0]++, x = l ? this.left + 34 * m : this.left + this.width - 34 * m, y = Math.max(150, Math.min(H - 120, b.y - 40)) + n * 4;
      c.save(); c.translate(x, y); c.fillStyle = b.sack ? '#ff5a48' : '#ffe21f'; c.strokeStyle = LINE; c.lineWidth = 3; c.beginPath(); const q = l ? -1 : 1; c.moveTo(q * 36 * m, 0); c.lineTo(q * 20 * m, -17 * m); c.lineTo(q * 20 * m, 17 * m); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0, 25 * m, 0, TAU); c.fill(); c.stroke(); c.scale(0.62 * m, 0.62 * m); c.translate(0, 8); head(c, b.kind, 'front', { t: this.t, wear: b.wear }); c.restore();
    }
  }
}
