// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// PhotoEdit's work on pixels and shapes, without a browser. Run: npx tsx apps/web/test/photoedit.test.ts
import { FULL, UPRIGHT, cropTo, draw, fit, inscribed, mirror, sizeOf, soundRect, turnLeft, turnRight, type Geom } from '../src/lib/photoedit/geom';
import { FILTERS, NEUTRAL, NO_LEVELS, blurred, filterOf, improved, isNeutral, levelsOf, render, soundLook, withFilter, type Look, type Pixels } from '../src/lib/photoedit/ops';
import { modelInput, soundDepth } from '../src/lib/photoedit/depth';
import { DEPTH } from '../src/lib/photoedit/depthFiles';

let failed = 0;
const ok = (name: string, v: boolean, more: unknown = '') => { if (!v) failed++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${JSON.stringify(more)}`}`); };
const near = (a: number, b: number, by = 1e-6) => Math.abs(a - b) <= by;

/** A picture made from a rule for every pixel. */
const picture = (w: number, h: number, f: (x: number, y: number) => [number, number, number]): Pixels => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y), i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  return { data, width: w, height: h };
};
const px = (p: Pixels, x: number, y: number) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3)];
const mean = (p: Pixels) => { let s = 0; for (let i = 0; i < p.data.length; i += 4) s += p.data[i] + p.data[i + 1] + p.data[i + 2]; return s / (p.data.length / 4) / 3; };
const spread = (p: Pixels) => { const m = mean(p); let s = 0; for (let i = 0; i < p.data.length; i += 4) s += (p.data[i] - m) ** 2; return Math.sqrt(s / (p.data.length / 4)); };
const look = (l: Partial<Look>): Look => ({ ...NEUTRAL, ...l });
const ramp = picture(64, 16, (x) => [x * 4, x * 4, x * 4]);
const colours = picture(32, 32, (x, y) => [40 + x * 5, 60 + y * 4, 200 - x * 3]);

// ---------- the look ----------
ok('nothing set changes nothing', render(colours, NEUTRAL).data.every((v, i) => v === colours.data[i]));
ok('the picture given is left alone', (() => { const before = [...colours.data]; render(colours, look({ exposure: 1, sharpen: 1, denoise: 1 })); return before.every((v, i) => v === colours.data[i]); })());
ok('exposure up is lighter, down is darker', mean(render(colours, look({ exposure: 0.5 }))) > mean(colours) + 10 && mean(render(colours, look({ exposure: -0.5 }))) < mean(colours) - 10);
ok('contrast up spreads the tones, down gathers them', spread(render(ramp, look({ contrast: 0.8 }))) > spread(ramp) + 3 && spread(render(ramp, look({ contrast: -0.8 }))) < spread(ramp) - 3);
for (const k of ['exposure', 'contrast', 'highlights', 'shadows', 'fade'] as const) for (const v of [-1, 1]) {
  if (k === 'fade' && v < 0) continue;
  const out = render(ramp, look({ [k]: v }));
  let rising = true; for (let x = 1; x < 64; x++) if (px(out, x, 0)[0] < px(out, x - 1, 0)[0]) rising = false;
  ok(`${k} ${v}: a lighter tone never comes out darker than a darker one`, rising);
}
ok('shadows lift the dark part and leave the light part', px(render(ramp, look({ shadows: 1 })), 14, 0)[0] > px(ramp, 14, 0)[0] + 8 && Math.abs(px(render(ramp, look({ shadows: 1 })), 60, 0)[0] - px(ramp, 60, 0)[0]) <= 2);
ok('colour all the way down is grey', (() => { const [r, g, b] = px(render(colours, look({ saturation: -1 })), 5, 5); return r === g && g === b; })());
ok('warmth moves red up and blue down', (() => { const a = px(colours, 10, 10), b = px(render(colours, look({ warmth: 0.8 })), 10, 10); return b[0] > a[0] && b[2] < a[2]; })());
ok('dark corners darken the corner and not the middle', (() => { const flat = picture(40, 40, () => [200, 200, 200]), out = render(flat, look({ vignette: 1 })); return px(out, 0, 0)[0] < 80 && px(out, 20, 20)[0] === 200; })());
ok('grain is the same every time', (() => { const a = render(colours, look({ grain: 1 })), b = render(colours, look({ grain: 1 })); return a.data.every((v, i) => v === b.data[i]) && a.data.some((v, i) => v !== colours.data[i]); })());
ok('see-through stays see-through', (() => { const p = picture(8, 8, () => [100, 100, 100]); p.data[3] = 7; return render(p, look({ exposure: 0.4, sharpen: 1, denoise: 1 })).data[3] === 7; })());

// ---------- noise and sharpness ----------
const noisy = picture(48, 48, (x, y) => { const n = ((x * 7919 + y * 104729) % 13) - 6, v = (x < 24 ? 60 : 190) + n; return [v, v, v]; });
const half = (p: Pixels, left: boolean) => { let s = 0, n = 0; const m = left ? 60 : 190; for (let y = 4; y < 44; y++) for (let x = left ? 4 : 28; x < (left ? 20 : 44); x++) { s += (p.data[(y * 48 + x) * 4] - m) ** 2; n++; } return Math.sqrt(s / n); };
const calm = render(noisy, look({ denoise: 1 }));
ok('less noise: flat parts get calmer', half(calm, true) < half(noisy, true) * 0.6 && half(calm, false) < half(noisy, false) * 0.6, [half(noisy, true), half(calm, true)]);
ok('less noise: an edge stays an edge', px(calm, 20, 24)[0] < 90 && px(calm, 27, 24)[0] > 160, [px(calm, 20, 24), px(calm, 27, 24)]);
const edge = picture(48, 8, (x) => (x < 24 ? [100, 100, 100] : [150, 150, 150]));
const sharp = render(edge, look({ sharpen: 1 }));
ok('sharper: an edge gets steeper, a flat part stays', px(sharp, 23, 4)[0] < 100 && px(sharp, 24, 4)[0] > 150 && px(sharp, 5, 4)[0] === 100, [px(sharp, 23, 4), px(sharp, 24, 4)]);
ok('a blur keeps a flat picture flat', blurred(picture(9, 9, () => [77, 77, 77]).data, 9, 9, 2).every((v, i) => (i & 3) === 3 || v === 77));

// ---------- the automatic part ----------
const dull = picture(64, 64, (x, y) => { const v = 70 + ((x + y) % 64); return [v + 20, v, v - 10]; });
const lv = levelsOf(dull), fixed = render(dull, look({ auto: 1 }), lv);
ok('a dull photo gets its whole range', spread(fixed) > spread(dull) * 1.5, [spread(dull), spread(fixed)]);
ok('a colour cast gets smaller', (() => { const cast = (p: Pixels) => { let r = 0, b = 0; for (let i = 0; i < p.data.length; i += 4) { r += p.data[i]; b += p.data[i + 2]; } return (r - b) / (p.data.length / 4) / (spread(p) || 1); }; return Math.abs(cast(fixed)) < Math.abs(cast(dull)); })());
ok('a photo of few tones is not torn apart', (() => { const fog = picture(32, 32, (x) => [200 + (x % 4), 200 + (x % 4), 200 + (x % 4)]), l = levelsOf(fog); return l.hi[0] - l.lo[0] >= 96; })());
ok('half of it is half of it', (() => { const a = px(dull, 10, 10)[0], full = px(fixed, 10, 10)[0], halfway = px(render(dull, look({ auto: 0.5 }), lv), 10, 10)[0]; return Math.abs(halfway - (a + full) / 2) <= 1; })());
ok('Improve sets its parts and can be seen as set', improved(NEUTRAL).auto === 1 && improved(NEUTRAL).sharpen > 0 && !isNeutral(improved(NEUTRAL)) && isNeutral(NEUTRAL));
ok('an empty picture has plain levels', JSON.stringify(levelsOf({ data: new Uint8ClampedArray(0), width: 0, height: 0 })) === JSON.stringify(NO_LEVELS));

// ---------- filters ----------
ok('every filter has its own name and id', new Set(FILTERS.map((f) => f.id)).size === FILTERS.length && new Set(FILTERS.map((f) => f.label)).size === FILTERS.length && FILTERS[0].id === 'none');
ok('black and white is grey', (() => { const [r, g, b] = px(render(colours, NEUTRAL, NO_LEVELS, filterOf('bw')), 9, 9); return Math.abs(r - g) <= 1 && Math.abs(g - b) <= 1; })());
ok('a filter at no strength changes nothing', FILTERS.every((f) => render(colours, NEUTRAL, NO_LEVELS, f, 0).data.every((v, i) => v === colours.data[i])));
ok('every filter but the first changes the picture', FILTERS.slice(1).every((f) => render(colours, NEUTRAL, NO_LEVELS, f, 1).data.some((v, i) => v !== colours.data[i])));
ok('an unknown filter is no filter', filterOf('nonsense').id === 'none');
ok('a filter adds to the sliders within their limits', withFilter(look({ contrast: 0.9 }), filterOf('noir'), 1).contrast === 1 && withFilter(look({}), filterOf('noir'), 0.5).vignette === 0.25);
ok('a look from outside is made sound', (() => { const l = soundLook({ exposure: 9, contrast: 'x', sharpen: -3, grain: NaN } as any); return l.exposure === 1 && l.contrast === 0 && l.sharpen === 0 && l.grain === 0; })());

// ---------- shape ----------
ok('upright keeps the size', JSON.stringify(sizeOf(400, 300, UPRIGHT)) === '[400,300]');
ok('a quarter turn swaps the sides', JSON.stringify(sizeOf(400, 300, turnRight(UPRIGHT))) === '[300,400]');
ok('four turns right are none', JSON.stringify(turnRight(turnRight(turnRight(turnRight({ ...UPRIGHT, crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }))))) === JSON.stringify({ ...UPRIGHT, crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }) || (() => { const g = turnRight(turnRight(turnRight(turnRight({ ...UPRIGHT, crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } })))); return near(g.crop.x, 0.1, 1e-9) && near(g.crop.y, 0.2, 1e-9) && near(g.crop.w, 0.3, 1e-9) && near(g.crop.h, 0.4, 1e-9) && g.turns === 0; })());
ok('left undoes right', (() => { const g = turnLeft(turnRight({ ...UPRIGHT, flipH: true, crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } })); return g.turns === 0 && g.flipH && !g.flipV && near(g.crop.x, 0.1, 1e-9) && near(g.crop.y, 0.2, 1e-9); })());
ok('a crop follows a turn to the right', (() => { const c = turnRight({ ...UPRIGHT, crop: { x: 0, y: 0, w: 0.25, h: 0.5 } }).crop; return near(c.x, 0.5) && near(c.y, 0) && near(c.w, 0.5) && near(c.h, 0.25); })());
ok('mirroring moves the crop to the other side and turns the tilt round', (() => { const g = mirror({ ...UPRIGHT, angle: 5, crop: { x: 0.1, y: 0, w: 0.3, h: 1 } }); return g.flipH && g.angle === -5 && near(g.crop.x, 0.6); })());
ok('straightening leaves less', inscribed(400, 300, 0) === 1 && inscribed(400, 300, 10) < 1 && near(inscribed(400, 300, 10), inscribed(400, 300, -10)) && inscribed(400, 300, 45) < inscribed(400, 300, 10));
ok('what is left of a tilted photo lies inside it', (() => { for (const deg of [1, 7, 20, 45]) { const k = inscribed(400, 300, deg), a = deg * Math.PI / 180, W = 400 * k, H = 300 * k; if (W * Math.cos(a) + H * Math.sin(a) > 400 + 1e-6 || W * Math.sin(a) + H * Math.cos(a) > 300 + 1e-6) return false; } return true; })());
ok('a square crop of a wide photo', (() => { const c = cropTo(400, 300, UPRIGHT, 1); return near(c.w * 400, c.h * 300) && near(c.h, 1) && near(c.x, 0.125); })());
ok('a wide crop of a tall photo', (() => { const g = turnRight(UPRIGHT), c = cropTo(400, 300, g, 16 / 9), [w, h] = sizeOf(400, 300, { ...g, crop: c }); return near(w / h, 16 / 9, 1e-6) && near(c.w, 1); })());
ok('a crop is kept inside the picture and not too small', (() => { const c = soundRect({ x: 0.9, y: -1, w: 0.5, h: 0 }); return near(c.x, 0.5) && c.y === 0 && c.w === 0.5 && c.h > 0; })());
ok('fitting never enlarges by itself', fit(400, 300, 4000, 1e9) === 1 && fit(400, 300, 200, 1e9) === 0.5 && near(fit(400, 300, 1e9, 30_000), 0.5) && fit(400, 300, 4000, 1e9, 2) === 2);
// Where a corner of the photo lands: the pen is played by a small matrix.
const landed = (g: Geom, sw: number, sh: number, x: number, y: number) => {
  let m = [1, 0, 0, 1, 0, 0]; const mul = (n: number[]) => { const [a, b, c, d, e, f] = m; m = [a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3], a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f]; };
  let at = [0, 0];
  draw({ scale: (sx, sy) => mul([sx, 0, 0, sy, 0, 0]), translate: (tx, ty) => mul([1, 0, 0, 1, tx, ty]), rotate: (a) => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]), drawImage: (_s, dx, dy) => { const px = dx + x, py = dy + y; at = [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]]; } }, null, sw, sh, g, 1);
  return at.map((v) => Math.round(v * 1000) / 1000);
};
ok('upright: the top left corner is the top left corner', JSON.stringify(landed(UPRIGHT, 400, 300, 0, 0)) === '[0,0]');
ok('turned right: the top left corner goes to the top right', JSON.stringify(landed(turnRight(UPRIGHT), 400, 300, 0, 0)) === '[300,0]');
ok('mirrored: the top left corner goes to the top right', JSON.stringify(landed(mirror(UPRIGHT), 400, 300, 0, 0)) === '[400,0]');
ok('cropped: the corner of the crop is the corner of the result', JSON.stringify(landed({ ...UPRIGHT, crop: { x: 0.25, y: 0.5, w: 0.5, h: 0.5 } }, 400, 300, 100, 150)) === '[0,0]');
ok('the whole picture is the whole picture', FULL.w === 1 && FULL.h === 1);

// ---------- depth ----------
ok('the model gets three planes of the square', (() => { const n = DEPTH.side * DEPTH.side, rgba = new Uint8ClampedArray(n * 4).fill(255), t = modelInput(rgba); return t.length === n * 3 && near(t[0], (1 - 0.485) / 0.229, 1e-5) && near(t[2 * n], (1 - 0.406) / 0.225, 1e-5); })());
ok('depth comes out between 0 and 1, wild points and nonsense included', (() => { const raw = new Float32Array(100).map((_, i) => i); raw[0] = -1e9; raw[99] = 1e9; raw[50] = NaN; const d = soundDepth(raw, 10); return d.data.every((v) => v >= 0 && v <= 1) && d.data[95] > d.data[5]; })());
ok('the sums of the depth files are written whole', /^[0-9a-f]{64}$/.test(DEPTH.model.sha256) && Object.values(DEPTH.runtime).every((s) => /^[0-9a-f]{64}$/.test(s)));

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
