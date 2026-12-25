// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The place where Hanoi is played: a wooden terrace over a river at sunset, with green rock mountains in the mist,
 * lanterns and blossoms. Painted by our own code onto a canvas once per size; nothing here moves (what moves is in
 * hanoiView.ts). Units: the field is 400 wide and `h` high.
 */
import { alpha, darker, lighter, mix } from './paint';

type C = CanvasRenderingContext2D;
const W = 400;
/** Always the same "random" numbers, so the place looks the same every time. */
function dice(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

const WOOD = '#6d3a28';

/** A soft cloud of mist, `rx` by `ry` around (x, y). */
function mist(c: C, x: number, y: number, rx: number, ry: number, colour: string, a: number) {
  c.save(); c.translate(x, y); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, alpha(colour, a)); g.addColorStop(0.5, alpha(colour, a * 0.55)); g.addColorStop(1, alpha(colour, 0));
  c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
}
/** A tree top: small round leaves, lit from above. */
function bush(c: C, x: number, y: number, r: number, colour: string, rnd: () => number) {
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * r, dx = Math.cos(a) * q * 1.15, dy = Math.sin(a) * q * 0.8;
    const lit = 0.5 - dy / (r * 1.7) + (rnd() - 0.5) * 0.25;
    c.fillStyle = lit > 0.62 ? lighter(colour, (lit - 0.6) * 0.6) : darker(colour, Math.max(0, 0.6 - lit) * 0.6);
    c.beginPath(); c.arc(x + dx, y + dy, r * (0.16 + rnd() * 0.16), 0, Math.PI * 2); c.fill();
  }
}
/** A steep green rock, `w` wide and `hh` high, standing on `base`. `air`: how much the haze takes of it (0..1). */
function rock(c: C, x: number, base: number, w: number, hh: number, air: number, seed: number) {
  const rnd = dice(seed), haze = '#c9a9a4', green = mix('#3c6b45', haze, air), stone = mix('#c3a79b', haze, air * 0.8);
  // The outline: steep sides, a round top, a little uneven.
  const N = 26, pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, up = Math.pow(1 - Math.pow(Math.abs(t), 2.7), 0.72); pts.push([x + t * w / 2, base - hh * up * (0.93 + rnd() * 0.09)]); }
  c.beginPath(); c.moveTo(x - w / 2, base); for (const [px, py] of pts) c.lineTo(px, py); c.lineTo(x + w / 2, base); c.closePath();
  const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, darker(green, 0.12)); g.addColorStop(0.45, lighter(green, 0.12)); g.addColorStop(1, darker(green, 0.25));
  c.fillStyle = g; c.fill();
  if (air < 0.75) {
    c.save(); c.clip();
    const count = Math.round(w * hh / 2.6), dot = 0.75 + w * 0.0055, soft = 1 - air * 0.75;
    for (let i = 0; i < count; i++) {
      const px = x + (rnd() - 0.5) * w, py = base - rnd() * hh * 1.05, side = (px - x) / w;
      c.fillStyle = alpha(rnd() < 0.5 - side * 0.7 ? lighter(green, (0.08 + rnd() * 0.2) * soft) : darker(green, (0.1 + rnd() * 0.3) * soft), 0.7);
      c.beginPath(); c.arc(px, py, dot * (0.6 + rnd()), 0, Math.PI * 2); c.fill();
    }
    // Bare stone where the wall is too steep for trees: tall pale strokes with dark cracks.
    for (const [ox, ow, oy, oh] of [[0.1, 0.24, 0.3, 0.5], [-0.26, 0.12, 0.2, 0.36]]) {
      for (let i = 0; i < 24; i++) {
        const px = x + (ox + (rnd() - 0.5) * ow) * w, top = base - hh * (oy + oh * (0.62 + rnd() * 0.38)), len = hh * oh * (0.35 + rnd() * 0.5);
        c.strokeStyle = alpha(i % 4 === 0 ? darker(stone, 0.4 * soft) : i % 3 ? stone : lighter(stone, 0.2), 0.7); c.lineWidth = w * (i % 4 === 0 ? 0.007 : 0.02); c.lineCap = 'round';
        c.beginPath(); c.moveTo(px, top); c.quadraticCurveTo(px + (rnd() - 0.5) * w * 0.04, top + len / 2, px + (rnd() - 0.5) * w * 0.03, top + len); c.stroke();
      }
    }
    c.restore();
    // Trees that stand out over the edge.
    for (const [px, py] of pts) if (base - py > hh * 0.15) { c.fillStyle = rnd() < 0.5 ? lighter(green, 0.06) : darker(green, 0.08 * soft); c.beginPath(); c.arc(px, py, dot * (1.1 + rnd() * 1.4), 0, Math.PI * 2); c.fill(); }
  }
}
function pagoda(c: C, x: number, y: number, s: number) {
  c.fillStyle = '#7d6a5c'; c.fillRect(x - s * 0.5, y - s * 0.12, s, s * 0.14);
  for (let i = 0; i < 4; i++) {
    const w = s * (0.62 - i * 0.12), top = y - s * (0.52 + i * 0.4), hh = s * 0.4;
    c.fillStyle = '#a4553a'; c.fillRect(x - w / 2, top + hh * 0.25, w, hh * 0.78);
    c.fillStyle = '#ffd58a'; for (const k of [-0.25, 0.25]) c.fillRect(x + w * k - s * 0.035, top + hh * 0.5, s * 0.07, hh * 0.32);
    c.fillStyle = '#5b2d2a'; c.beginPath(); c.moveTo(x - w * 0.86, top + hh * 0.3); c.quadraticCurveTo(x - w * 0.5, top + hh * 0.2, x - w * 0.36, top); c.lineTo(x + w * 0.36, top); c.quadraticCurveTo(x + w * 0.5, top + hh * 0.2, x + w * 0.86, top + hh * 0.3); c.quadraticCurveTo(x, top + hh * 0.46, x - w * 0.86, top + hh * 0.3); c.fill();
  }
  c.strokeStyle = '#d9a441'; c.lineWidth = s * 0.05; c.beginPath(); c.moveTo(x, y - s * 1.7); c.lineTo(x, y - s * 2.02); c.stroke();
}
/** One blossom with five petals. */
export function blossom(c: C, x: number, y: number, r: number, turn: number) {
  for (let i = 0; i < 5; i++) {
    const a = turn + i * Math.PI * 0.4, px = x + Math.cos(a) * r * 0.55, py = y + Math.sin(a) * r * 0.55;
    c.save(); c.translate(px, py); c.rotate(a);
    c.beginPath(); c.ellipse(0, 0, r * 0.52, r * 0.42, 0, 0, Math.PI * 2);
    const g = c.createLinearGradient(-r * 0.5, 0, r * 0.5, 0); g.addColorStop(0, '#d85c86'); g.addColorStop(0.55, '#f39ab4'); g.addColorStop(1, '#fcc9d5'); c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(150,40,80,.35)'; c.lineWidth = r * 0.05; c.stroke(); c.restore();
  }
  c.fillStyle = '#ffe29a'; for (let i = 0; i < 6; i++) { const a = turn + i * 1.05; c.beginPath(); c.arc(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2, r * 0.075, 0, Math.PI * 2); c.fill(); }
}
/** A branch through the given points, with leaves and blossoms along it. */
function branch(c: C, pts: [number, number][], w: number, seed: number, size: number) {
  const rnd = dice(seed); c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) for (const [lw, colour] of [[1, '#4a2c22'], [0.45, '#8a5a40']] as const) {
    const a = pts[i - 1], b = pts[i]; c.strokeStyle = colour; c.lineWidth = Math.max(0.5, w * (1 - (i - 1) / pts.length) * lw);
    c.beginPath(); c.moveTo(a[0], a[1] - (lw < 1 ? w * 0.12 : 0)); c.quadraticCurveTo((a[0] + b[0]) / 2 + 2, (a[1] + b[1]) / 2 - 3, b[0], b[1] - (lw < 1 ? w * 0.12 : 0)); c.stroke();
  }
  for (let i = 1; i < pts.length; i++) {
    for (let k = 0; k < 4; k++) {
      const x = pts[i][0] + (rnd() - 0.5) * size * 3.4, y = pts[i][1] + (rnd() - 0.5) * size * 2.6, a = rnd() * Math.PI * 2, l = size * (0.75 + rnd() * 0.5);
      c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.5, -l * 0.42, l, 0); c.quadraticCurveTo(l * 0.5, l * 0.42, 0, 0); c.fillStyle = k % 2 ? '#5c8f46' : '#3f7340'; c.fill(); c.strokeStyle = 'rgba(20,50,20,.45)'; c.lineWidth = 0.4; c.beginPath(); c.moveTo(0, 0); c.lineTo(l * 0.85, 0); c.stroke(); c.restore();
    }
    for (let k = 0; k < 2; k++) blossom(c, pts[i][0] + (rnd() - 0.5) * size * 2.2, pts[i][1] + (rnd() - 0.5) * size * 1.8, size * (0.7 + rnd() * 0.35), rnd() * 6);
  }
}
/** Wood: a colour with fine long grain, inside the current clip. */
function grain(c: C, x: number, y: number, w: number, hh: number, colour: string, seed: number, n: number) {
  const rnd = dice(seed);
  for (let i = 0; i < n; i++) {
    const yy = y + rnd() * hh, x0 = x + rnd() * w * 0.8, l = w * (0.15 + rnd() * 0.5), b = (rnd() - 0.5) * 2.4;
    c.strokeStyle = alpha(rnd() < 0.6 ? darker(colour, 0.45) : lighter(colour, 0.3), 0.1 + rnd() * 0.16); c.lineWidth = 0.35 + rnd() * 0.6;
    c.beginPath(); c.moveTo(x0, yy); c.quadraticCurveTo(x0 + l / 2, yy + b, x0 + l, yy); c.stroke();
  }
}
export function brass(c: C, x0: number, x1: number) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#6b4716'); g.addColorStop(0.18, '#b98a3a'); g.addColorStop(0.4, '#ffeeb2'); g.addColorStop(0.58, '#d3a24a'); g.addColorStop(1, '#5e3c10');
  return g;
}

/** The measures of the table the pegs stand on. */
export interface Table { back: number; front: number; low: number; mid: number }
export function table(h: number): Table {
  const deep = Math.min(74, 50 + (h - 260) * 0.12), low = h - 13, front = low - 29, back = front - deep;
  return { back, front, low, mid: back + deep * 0.56 };
}

export function paintScene(c: C, h: number, pegs: number[]) {
  const T = table(h), rail = T.back - 24, hz = rail - Math.min(46, h * 0.13);
  const rnd = dice(7);
  // The sky and the low sun.
  const sky = c.createLinearGradient(0, 0, 0, hz + 10);
  sky.addColorStop(0, '#c9a3bd'); sky.addColorStop(0.35, '#eda79f'); sky.addColorStop(0.72, '#fbb487'); sky.addColorStop(1, '#fdd3a0');
  c.fillStyle = sky; c.fillRect(0, 0, W, h);
  for (let i = 0; i < 16; i++) mist(c, rnd() * W, hz * (0.12 + rnd() * 0.6), 34 + rnd() * 60, 2 + rnd() * 3.4, i % 3 ? '#ffd9b8' : '#d98f9b', 0.45);
  const sx = 157, sy = hz - Math.min(74, h * 0.2);
  mist(c, sx, sy, 90, 80, '#fff0b8', 0.75);
  c.beginPath(); c.arc(sx, sy, 12.5, 0, Math.PI * 2); const sg = c.createLinearGradient(0, sy - 12, 0, sy + 12); sg.addColorStop(0, '#fff6cf'); sg.addColorStop(1, '#ffd68a'); c.fillStyle = sg; c.fill();
  // Mountains, the far ones first, with mist between the rows.
  const k = Math.min(1.35, hz / 150);
  for (const [x, w, hh, s] of [[120, 66, 40, 3], [176, 54, 30, 4], [214, 60, 52, 5], [22, 80, 66, 6], [262, 80, 44, 8]]) rock(c, x, hz + 6, w, hh * k, 0.86, s);
  mist(c, 180, hz - 4, 190, 20, '#ffd9bd', 0.8);
  for (const [x, w, hh, s] of [[104, 60, 40, 11], [312, 104, 104, 12], [372, 84, 84, 13], [172, 40, 26, 14]]) rock(c, x, hz + 8, w, hh * k, 0.5, s);
  mist(c, 330, hz - 8, 120, 22, '#f0cfc2', 0.75); mist(c, 90, hz - 2, 100, 16, '#f0cfc2', 0.7);
  for (const [x, w, hh, s] of [[64, 74, 84, 21], [246, 82, 86, 22]]) rock(c, x, hz + 12, w, hh * k, 0.2, s);
  mist(c, 60, hz + 4, 110, 17, '#eed8cd', 0.85); mist(c, 236, hz + 6, 120, 16, '#eed8cd', 0.85);
  // The land: fields, woods, the river that winds towards the terrace.
  const land = c.createLinearGradient(0, hz, 0, T.back + 10); land.addColorStop(0, '#8fae7a'); land.addColorStop(0.45, '#6d9a52'); land.addColorStop(1, '#3f6d3c');
  c.fillStyle = land; c.fillRect(0, hz + 8, W, h - hz);
  mist(c, 200, hz + 9, 260, 9, '#ecd9c6', 0.9);
  const L = T.back + 6 - hz;
  for (let i = 0; i < 9; i++) { const y = hz + L * (0.3 + i * 0.075); c.strokeStyle = i % 2 ? 'rgba(190,215,120,.55)' : 'rgba(60,100,50,.4)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(80, y - 3, 168, y + 1); c.stroke(); }
  c.beginPath(); c.moveTo(168, hz + 9); c.bezierCurveTo(196, hz + L * 0.3, 170, hz + L * 0.42, 200, hz + L * 0.62); c.bezierCurveTo(214, hz + L * 0.8, 206, hz + L, 210, h); c.lineTo(396, h); c.bezierCurveTo(360, hz + L * 0.95, 350, hz + L * 0.68, 268, hz + L * 0.52); c.bezierCurveTo(210, hz + L * 0.4, 218, hz + L * 0.26, 186, hz + 9); c.closePath();
  const riv = c.createLinearGradient(0, hz, 0, T.back); riv.addColorStop(0, '#ffdcae'); riv.addColorStop(0.5, '#efb7a0'); riv.addColorStop(1, '#9fb3b4'); c.fillStyle = riv; c.fill();
  c.save(); c.clip(); for (let i = 0; i < 34; i++) { const y = hz + L * (0.3 + rnd() * 0.75); c.strokeStyle = `rgba(255,240,215,${0.2 + rnd() * 0.35})`; c.lineWidth = 0.6; const x = 180 + rnd() * 180; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 6 + rnd() * 22, y); c.stroke(); } c.restore();
  for (let i = 0; i < 16; i++) bush(c, 14 + i * 9.4 + rnd() * 5, hz + 12 + rnd() * 4, 4 + rnd() * 3.4, mix('#4f7f49', '#c9b39a', 0.28), rnd);
  for (let i = 0; i < 12; i++) bush(c, 246 + i * 13 + rnd() * 6, hz + 11 + rnd() * 5, 4.500 + rnd() * 4, mix('#4f7f49', '#c9b39a', 0.24), rnd);
  // The hill with the pagoda.
  rock(c, 356, hz + L * 0.55, 74, 40 * Math.min(1.2, k), 0.1, 31); pagoda(c, 356, hz + L * 0.55 - 38 * Math.min(1.2, k), 10.5);
  for (let i = 0; i < 9; i++) bush(c, 4 + i * 23 + rnd() * 8, T.back - 6 - rnd() * 14 + Math.abs(i - 4) * -1.2, 9 + rnd() * 5, '#3f7440', rnd);
  for (let i = 0; i < 5; i++) bush(c, 346 + i * 14, T.back - 14 - i * 5 - rnd() * 6, 10 + rnd() * 5, '#3a6d3c', rnd);
  mist(c, 120, hz + L * 0.36, 130, 7, '#f3e2d2', 0.55);

  // The rail of the terrace, and its floor.
  const beam = (x: number, y: number, w: number, hh: number, colour = WOOD) => { const g = c.createLinearGradient(0, y, 0, y + hh); g.addColorStop(0, lighter(colour, 0.24)); g.addColorStop(0.25, colour); g.addColorStop(1, darker(colour, 0.35)); c.fillStyle = g; c.fillRect(x, y, w, hh); };
  const post = (x: number, y: number, w: number, hh: number, colour = WOOD) => { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, darker(colour, 0.3)); g.addColorStop(0.35, lighter(colour, 0.16)); g.addColorStop(1, darker(colour, 0.4)); c.fillStyle = g; c.fillRect(x, y, w, hh); };
  for (let x = 26; x < W; x += 24.5) post(x, rail + 4, 4.5, 34);
  beam(0, rail, W, 6); beam(0, rail + 13, W, 3.5);
  const fl = T.back + 14, floor = c.createLinearGradient(0, fl, 0, h); floor.addColorStop(0, '#9b6149'); floor.addColorStop(1, '#5d3223');
  c.fillStyle = floor; c.fillRect(0, fl, W, h - fl); c.save(); c.beginPath(); c.rect(0, fl, W, h - fl); c.clip(); grain(c, -40, fl, W + 80, h - fl, '#8a5540', 41, 90); c.restore();
  c.strokeStyle = 'rgba(40,16,10,.4)'; c.lineWidth = 0.8; for (const q of [0.12, 0.32, 0.6, 0.9]) { const y = fl + (h - fl) * q; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }

  // The table: its top, seen a little from above, and its carved front.
  c.save(); c.shadowColor = 'rgba(20,6,2,.65)'; c.shadowBlur = 12; c.shadowOffsetY = 5; c.fillStyle = '#3a1a10'; c.beginPath(); c.roundRect(8, T.front - 4, W - 16, T.low - T.front + 4, 5); c.fill(); c.restore();
  c.beginPath(); c.moveTo(34, T.back); c.lineTo(W - 34, T.back); c.quadraticCurveTo(W - 25, T.back, W - 21, T.back + 7); c.lineTo(W - 8, T.front - 4); c.quadraticCurveTo(W - 7, T.front + 2, W - 14, T.front + 2); c.lineTo(14, T.front + 2); c.quadraticCurveTo(7, T.front + 2, 8, T.front - 4); c.lineTo(21, T.back + 7); c.quadraticCurveTo(25, T.back, 34, T.back); c.closePath();
  const top = c.createLinearGradient(0, T.back, 0, T.front); top.addColorStop(0, '#8d4a35'); top.addColorStop(0.5, '#7c3f2c'); top.addColorStop(1, '#8a4a33'); c.fillStyle = top; c.fill();
  c.save(); c.clip(); grain(c, 0, T.back, W, T.front - T.back, '#7c3f2c', 51, 150); mist(c, 200, T.back + 4, 200, 16, '#ffd0a0', 0.3); c.restore();
  c.strokeStyle = 'rgba(255,205,160,.4)'; c.lineWidth = 0.9; c.stroke();
  c.beginPath(); c.roundRect(8, T.front, W - 16, T.low - T.front, [2, 2, 6, 6]); const fr = c.createLinearGradient(0, T.front, 0, T.low); fr.addColorStop(0, '#8a4731'); fr.addColorStop(0.16, '#6a3122'); fr.addColorStop(1, '#46190f'); c.fillStyle = fr; c.fill();
  c.save(); c.clip(); grain(c, 0, T.front, W, T.low - T.front, '#6a3122', 61, 70); c.restore();
  // Carved waves between the numerals.
  const my = (T.front + T.low) / 2 + 1;
  const swirl = (x: number, dir: number) => {
    for (const [o, colour] of [[0.7, 'rgba(255,190,140,.28)'], [0, 'rgba(38,10,4,.75)']] as const) {
      c.strokeStyle = colour; c.lineWidth = 1.1; c.lineCap = 'round'; c.beginPath();
      c.moveTo(x, my + 5 + o); c.bezierCurveTo(x + dir * 10, my + 5 + o, x + dir * 14, my - 8 + o, x + dir * 24, my - 6 + o); c.bezierCurveTo(x + dir * 32, my - 4 + o, x + dir * 30, my + 5 + o, x + dir * 24, my + 3 + o); c.bezierCurveTo(x + dir * 20, my + 1 + o, x + dir * 24, my - 2 + o, x + dir * 26, my + o);
      c.moveTo(x + dir * 5, my + 7 + o); c.bezierCurveTo(x + dir * 18, my + 7 + o, x + dir * 18, my - 2 + o, x + dir * 21, my - 3 + o); c.stroke();
    }
  };
  const m1 = (pegs[0] + pegs[1]) / 2, m2 = (pegs[1] + pegs[2]) / 2;
  for (const m of [m1, m2]) { swirl(m - 40, 1); swirl(m + 40, -1); } swirl(pegs[0] - 14, -0.75); swirl(pegs[2] + 14, 0.75);
  c.font = "700 19px Georgia, 'Times New Roman', serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
  pegs.forEach((x, i) => { const s = ['I', 'II', 'III'][i]; c.fillStyle = 'rgba(25,6,2,.8)'; c.fillText(s, x + 0.8, my + 1.4); c.fillStyle = '#f7e3bb'; c.fillText(s, x, my + 0.3); });
  // Brass on the corners.
  for (const d of [1, -1]) {
    c.save(); c.translate(d > 0 ? 7 : W - 7, 0); c.scale(d, 1);
    c.beginPath(); c.moveTo(0, T.front - 5); c.quadraticCurveTo(3, T.front + 1, 14, T.front + 2); c.quadraticCurveTo(21, T.front + 5, 15, T.front + 11); c.quadraticCurveTo(25, T.front + 12, 23, T.front + 20); c.quadraticCurveTo(31, T.front + 21, 29, T.low + 1); c.lineTo(5, T.low + 1); c.quadraticCurveTo(0, T.low, 0, T.low - 5); c.closePath();
    const g = c.createLinearGradient(0, T.front, 26, T.low); g.addColorStop(0, '#f3d58c'); g.addColorStop(0.4, '#c2913f'); g.addColorStop(1, '#7a5118'); c.fillStyle = g; c.fill(); c.strokeStyle = '#4b2c08'; c.lineWidth = 0.9; c.stroke();
    c.strokeStyle = 'rgba(80,45,8,.7)'; c.lineWidth = 1; c.beginPath(); c.arc(9, T.front + 12, 3.4, 0, 5); c.moveTo(20, T.low - 6); c.arc(16.5, T.low - 6, 3.4, 0, 5); c.stroke(); c.restore();
  }

  // The pillars and the edge of the roof.
  for (const x of [0, W - 11]) {
    post(x, 0, 11, T.back + 10, '#74402d');
    c.fillStyle = brass(c, x - 3, x + 14); c.beginPath(); c.roundRect(x - 3, T.back - 2, 17, 6, 3); c.roundRect(x - 2, T.back + 4, 15, 9, 2); c.fill();
  }
  for (const d of [1, -1]) { c.save(); c.translate(d > 0 ? 0 : W, 0); c.scale(d, 1); beam(0, 0, 52, 6, '#5c2f21'); beam(0, 8, 36, 5, '#6b3828'); beam(8, 14, 16, 4, '#5c2f21'); post(20, 6, 6, 10, '#6b3828'); post(40, 5, 5, 5, '#6b3828'); c.restore(); }
  branch(c, [[34, 4], [58, 14], [76, 26], [88, 32], [98, 22]], 3.2, 71, 6); branch(c, [[62, 12], [84, 8], [106, 10], [118, 6]], 2.2, 72, 5);
  const by = rail - 8; branch(c, [[8, by], [22, by - 14], [38, by - 24], [54, by - 32]], 2.8, 73, 5.4);
  for (let i = 0; i < 4; i++) blossom(c, 384 + (i % 2) * 8, rail - 4 - i * 6, 4.4, i);
}

/** A paper lantern hanging from (0, 0), about 58 high and 32 wide. */
export function lantern(c: C) {
  c.strokeStyle = '#6b2018'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(0, -16); c.lineTo(0, 0); c.stroke();
  const cap = (y: number, w: number) => { c.fillStyle = brass(c, -w, w); c.beginPath(); c.roundRect(-w, y, w * 2, 4, 1.5); c.fill(); c.strokeStyle = '#5e3c10'; c.lineWidth = 0.5; c.stroke(); };
  c.beginPath(); c.ellipse(0, 16, 16.5, 14, 0, 0, Math.PI * 2);
  const g = c.createRadialGradient(0, 18, 1, 0, 16, 17); g.addColorStop(0, '#ffe08e'); g.addColorStop(0.35, '#ff8a55'); g.addColorStop(0.75, '#e23d31'); g.addColorStop(1, '#a81f22'); c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(120,18,18,.6)'; c.lineWidth = 0.7; for (const q of [16.5, 10.5, 4]) { c.beginPath(); c.ellipse(0, 16, q, 14, 0, 0, Math.PI * 2); c.stroke(); }
  c.strokeStyle = 'rgba(255,190,140,.3)'; c.lineWidth = 0.4; for (const y of [8, 12, 16, 20, 24]) { const w = 16.5 * Math.sqrt(1 - ((y - 16) / 14) ** 2); c.beginPath(); c.moveTo(-w, y); c.quadraticCurveTo(0, y + 2.4, w, y); c.stroke(); }
  cap(0, 6.5); cap(28, 6);
  c.strokeStyle = '#c43328'; c.lineWidth = 0.8; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 0.5, 34); c.lineTo(i * 1.1, 54); c.stroke(); }
  c.fillStyle = '#e2463a'; c.beginPath(); c.roundRect(-1.8, 32, 3.6, 6, 1.4); c.fill();
}
export function boat(c: C) {
  c.fillStyle = 'rgba(70,60,70,.3)'; c.beginPath(); c.ellipse(0, 3.6, 10, 1.4, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#4b2f24'; c.beginPath(); c.moveTo(-11, -1.6); c.quadraticCurveTo(0, 2.4, 11, -1.8); c.quadraticCurveTo(7, 4, 0, 4); c.quadraticCurveTo(-7, 4, -11, -1.6); c.fill();
  c.fillStyle = '#a07a4e'; c.beginPath(); c.moveTo(-5, 1); c.quadraticCurveTo(-4.6, -4.6, 0, -4.6); c.quadraticCurveTo(4.6, -4.6, 5, 1); c.closePath(); c.fill(); c.strokeStyle = '#5d4128'; c.lineWidth = 0.5; c.stroke();
}
