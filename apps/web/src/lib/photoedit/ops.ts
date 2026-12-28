// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What PhotoEdit does to the pixels of a photo: light, colour, filters, noise, sharpness. Plain arithmetic on the
 * pixels, on the device, with no page and no canvas in it, so the same code makes the small picture on the screen
 * and the full one that is saved, and a test can run it.
 */

/** A picture as a canvas gives it: four bytes for every pixel. */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/** The sliders. Every value is -1..1 with 0 for "unchanged", except those that only go up (0..1). */
export interface Look {
  /** 0..1: how much of the automatic correction (Levels) is applied. */
  auto: number;
  exposure: number; contrast: number; highlights: number; shadows: number;
  saturation: number; warmth: number; tint: number;
  /** 0..1 */
  sharpen: number;
  /** 0..1: smooths noise and keeps edges. */
  denoise: number;
  /** -1..1: darker (or lighter) corners. */
  vignette: number;
  /** 0..1: washed-out blacks, as on old paper. */
  fade: number;
  /** 0..1: film grain. */
  grain: number;
}
export const NEUTRAL: Look = { auto: 0, exposure: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, warmth: 0, tint: 0, sharpen: 0, denoise: 0, vignette: 0, fade: 0, grain: 0 };
export const isNeutral = (l: Look): boolean => (Object.keys(NEUTRAL) as (keyof Look)[]).every((k) => !l[k]);

/** What the automatic correction found in a photo: where its darkest and lightest tones lie for red, green and blue, and how its middle must move. */
export interface Levels { lo: [number, number, number]; hi: [number, number, number]; gamma: number }
export const NO_LEVELS: Levels = { lo: [0, 0, 0], hi: [255, 255, 255], gamma: 1 };

/** A ready-made look. `m` is a colour matrix (three rows of r, g, b, plus), `look` is added to the sliders. */
export interface Filter { id: string; label: string; m?: number[]; look?: Partial<Look> }
const GREY = [0.2126, 0.7152, 0.0722, 0, 0.2126, 0.7152, 0.0722, 0, 0.2126, 0.7152, 0.0722, 0];
export const FILTERS: Filter[] = [
  { id: 'none', label: 'Original' },
  { id: 'vivid', label: 'Vivid', look: { saturation: 0.35, contrast: 0.15 } },
  { id: 'warm', label: 'Warm', look: { warmth: 0.35, saturation: 0.1 } },
  { id: 'cool', label: 'Cool', look: { warmth: -0.35, contrast: 0.05 } },
  { id: 'sunny', label: 'Sunny', m: [1.06, 0.02, 0, 6, 0, 1.02, 0, 3, 0, 0, 0.9, -4], look: { exposure: 0.08, saturation: 0.15 } },
  { id: 'film', label: 'Film', m: [1.04, 0.02, -0.02, 4, -0.01, 1, 0.02, 2, -0.03, 0.03, 0.96, 8], look: { fade: 0.35, contrast: 0.1, grain: 0.2 } },
  { id: 'fade', label: 'Faded', look: { fade: 0.7, saturation: -0.2 } },
  { id: 'vintage', label: 'Vintage', m: [0.62, 0.42, 0.1, 14, 0.3, 0.6, 0.1, 8, 0.24, 0.36, 0.3, 0], look: { fade: 0.3, vignette: 0.35 } },
  { id: 'sepia', label: 'Sepia', m: [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0] },
  { id: 'drama', label: 'Dramatic', look: { contrast: 0.5, saturation: -0.15, shadows: -0.3, highlights: 0.2, vignette: 0.4, sharpen: 0.3 } },
  { id: 'bw', label: 'Black & white', m: GREY },
  { id: 'noir', label: 'Noir', m: GREY, look: { contrast: 0.55, vignette: 0.5, grain: 0.3 } },
  { id: 'soft', label: 'Soft', m: [0.94, 0.03, 0.03, 10, 0.03, 0.94, 0.03, 10, 0.03, 0.03, 0.94, 10], look: { contrast: -0.2, denoise: 0.4 } },
];
export const filterOf = (id: string): Filter => FILTERS.find((f) => f.id === id) ?? FILTERS[0];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const LIMITS: Record<keyof Look, [number, number]> = { auto: [0, 1], exposure: [-1, 1], contrast: [-1, 1], highlights: [-1, 1], shadows: [-1, 1], saturation: [-1, 1], warmth: [-1, 1], tint: [-1, 1], sharpen: [0, 1], denoise: [0, 1], vignette: [-1, 1], fade: [0, 1], grain: [0, 1] };
/** A look from outside (a number may be missing or nonsense) made sound. */
export function soundLook(l: Partial<Record<keyof Look, unknown>> | null | undefined): Look {
  const out = { ...NEUTRAL };
  for (const k of Object.keys(NEUTRAL) as (keyof Look)[]) { const v = l?.[k]; if (typeof v === 'number' && Number.isFinite(v)) out[k] = clamp(v, LIMITS[k][0], LIMITS[k][1]); }
  return out;
}
/** The sliders with a filter laid over them at a strength of 0..1. */
export function withFilter(l: Look, f: Filter, strength: number): Look {
  if (!f.look || !strength) return l;
  const out = { ...l };
  for (const k of Object.keys(f.look) as (keyof Look)[]) out[k] = clamp(l[k] + f.look[k]! * strength, LIMITS[k][0], LIMITS[k][1]);
  return out;
}

/**
 * Looks at a photo and says how its tones should be stretched: the darkest part becomes black, the lightest white,
 * a colour cast is halved, and a photo that is dark or pale in the middle is moved towards the middle.
 */
export function levelsOf(p: Pixels): Levels {
  const d = p.data, n = p.width * p.height, step = Math.max(1, Math.floor(n / 120_000));
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let count = 0;
  for (let i = 0; i < n; i += step) {
    const o = i * 4, r = d[o], g = d[o + 1], b = d[o + 2];
    hist[0][r]++; hist[1][g]++; hist[2][b]++; hist[3][Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++; count++;
  }
  if (!count) return NO_LEVELS;
  const at = (h: Uint32Array, share: number) => { let sum = 0; const want = count * share; for (let i = 0; i < 256; i++) { sum += h[i]; if (sum >= want) return i; } return 255; };
  const lumLo = at(hist[3], 0.004), lumHi = at(hist[3], 0.996);
  const lo: number[] = [], hi: number[] = [];
  for (let c = 0; c < 3; c++) {
    // Half the way from the tone of the whole photo to the channel's own: enough to take a cast out, not enough to turn a sunset grey.
    let a = (at(hist[c], 0.004) + lumLo) / 2, z = (at(hist[c], 0.996) + lumHi) / 2;
    // A photo with few tones (fog, a white wall) is not torn apart.
    if (z - a < 96) { const mid = (a + z) / 2; a = Math.max(0, Math.min(a, mid - 48)); z = Math.min(255, Math.max(z, mid + 48)); }
    lo.push(a); hi.push(z);
  }
  const span = Math.max(1, lumHi - lumLo), median = clamp((at(hist[3], 0.5) - lumLo) / span, 0.05, 0.95);
  // Half of what would bring the middle tone to 0.46.
  const gamma = clamp(Math.sqrt(Math.log(0.46) / Math.log(median)), 0.7, 1.45);
  return { lo: lo as [number, number, number], hi: hi as [number, number, number], gamma };
}

/** One table per colour: all the tone work of a look, for every value a byte can have. */
function tables(l: Look, lv: Levels): Uint8Array[] {
  const gains = [1 + 0.22 * l.warmth + 0.1 * l.tint, 1 - 0.16 * l.tint, 1 - 0.22 * l.warmth + 0.1 * l.tint];
  const gain = Math.pow(2, l.exposure * 1.4);
  return [0, 1, 2].map((c) => {
    const t = new Uint8Array(256), span = Math.max(1, lv.hi[c] - lv.lo[c]);
    for (let i = 0; i < 256; i++) {
      let v = i / 255;
      if (l.auto) v += (Math.pow(clamp((i - lv.lo[c]) / span, 0, 1), lv.gamma) - v) * l.auto;
      v *= gains[c] * gain;
      if (v > 1) v = 1;
      // Shadows move the dark quarter, highlights the light one; both leave black and white where they are.
      if (l.shadows) v += l.shadows * 0.105 * v * (1 - v) ** 3 * (256 / 27);
      if (l.highlights) v += l.highlights * 0.105 * v ** 3 * (1 - v) * (256 / 27);
      if (l.contrast > 0) v += (v * v * (3 - 2 * v) - v) * l.contrast; else if (l.contrast < 0) v += (0.5 - v) * -l.contrast * 0.6;
      if (l.fade) v = v * (1 - 0.22 * l.fade) + 0.11 * l.fade;
      t[i] = Math.round(clamp(v, 0, 1) * 255);
    }
    return t;
  });
}

/** A box blur of the three colours, run twice, which is close to a soft round blur. Alpha is copied. */
export function blurred(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  const a = new Uint8ClampedArray(src.length), b = new Uint8ClampedArray(src.length);
  const pass = (from: Uint8ClampedArray, to: Uint8ClampedArray, len: number, lines: number, step: number, lineStep: number) => {
    const size = 2 * r + 1;
    for (let line = 0; line < lines; line++) {
      const start = line * lineStep;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += from[start + clamp(k, 0, len - 1) * step + c];
        for (let i = 0; i < len; i++) {
          to[start + i * step + c] = sum / size;
          sum += from[start + Math.min(len - 1, i + r + 1) * step + c] - from[start + Math.max(0, i - r) * step + c];
        }
      }
    }
  };
  pass(src, a, w, h, 4, w * 4); pass(a, b, h, w, w * 4, 4);
  pass(b, a, w, h, 4, w * 4); pass(a, b, h, w, w * 4, 4);
  for (let i = 3; i < src.length; i += 4) b[i] = src[i];
  return b;
}

/** Work that can be kept between two renders of the same photo: the photo with its noise smoothed. */
export interface Kept { of?: Uint8ClampedArray; denoise?: number; smooth?: Uint8ClampedArray }

/**
 * Makes the picture a look describes. The pixels given are left as they are; a new picture comes back.
 * `kept` saves work while a slider is dragged.
 */
export function render(src: Pixels, look: Look, levels: Levels = NO_LEVELS, filter: Filter = FILTERS[0], strength = 1, kept: Kept = {}): Pixels {
  const { width: w, height: h } = src, l = withFilter(look, filter, strength), long = Math.max(w, h);
  let from = src.data;
  if (l.denoise > 0) {
    if (kept.of !== src.data || kept.denoise !== l.denoise || !kept.smooth) {
      const soft = blurred(from, w, h, Math.max(1, Math.round(long / 700))), out = new Uint8ClampedArray(from.length), edge = 6 + 26 * l.denoise;
      for (let i = 0; i < from.length; i++) {
        if ((i & 3) === 3) { out[i] = from[i]; continue; }
        const d = from[i] - soft[i], m = d < 0 ? -d : d;
        // A small difference from its surroundings is noise and is taken down; a large one is an edge and stays.
        out[i] = m >= edge ? from[i] : soft[i] + d * (1 - l.denoise * (1 - (m / edge) ** 2));
      }
      kept.of = src.data; kept.denoise = l.denoise; kept.smooth = out;
    }
    from = kept.smooth;
  }
  const out = new Uint8ClampedArray(from.length), [tr, tg, tb] = tables(l, levels);
  const sat = l.saturation >= 0 ? 1 + l.saturation * 1.2 : 1 + l.saturation, m = filter.m && strength > 0 ? filter.m : null, keep = 1 - strength;
  const vig = l.vignette, cx = (w - 1) / 2, cy = (h - 1) / 2, far = 1 / (cx * cx + cy * cy || 1), grain = l.grain * 44;
  const plain = sat === 1 && !m && !vig && !grain;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      let r: number = tr[from[i]], g: number = tg[from[i + 1]], b: number = tb[from[i + 2]];
      if (!plain) {
        if (sat !== 1) { const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = lum + (r - lum) * sat; g = lum + (g - lum) * sat; b = lum + (b - lum) * sat; }
        if (m) {
          const R = m[0] * r + m[1] * g + m[2] * b + m[3], G = m[4] * r + m[5] * g + m[6] * b + m[7], B = m[8] * r + m[9] * g + m[10] * b + m[11];
          r = r * keep + R * strength; g = g * keep + G * strength; b = b * keep + B * strength;
        }
        if (vig) {
          const d = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) * far, t = d <= 0.2 ? 0 : (d - 0.2) / 0.8, f = t * t * (3 - 2 * t);
          if (vig > 0) { const k = 1 - 0.8 * vig * f; r *= k; g *= k; b *= k; } else { const k = -0.7 * vig * f; r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
        }
        if (grain) {
          // The same speck for the same pixel every time, so the picture does not flicker while a slider moves.
          let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
          const add = ((n & 1023) / 1023 - 0.5) * grain; r += add; g += add; b += add;
        }
      }
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = from[i + 3];
    }
  }
  if (l.sharpen > 0) {
    const soft = blurred(out, w, h, Math.max(1, Math.round(long / 1400))), amount = l.sharpen * 1.7;
    for (let i = 0; i < out.length; i++) {
      if ((i & 3) === 3) continue;
      const d = out[i] - soft[i];
      if (d > 2 || d < -2) out[i] = out[i] + d * amount;
    }
  }
  return { data: out, width: w, height: h };
}

/** What the Improve button sets: the automatic tones, a little less noise, a little more sharpness and colour. */
export function improved(l: Look): Look {
  return { ...l, auto: 1, denoise: Math.max(l.denoise, 0.25), sharpen: Math.max(l.sharpen, 0.35), saturation: Math.max(l.saturation, 0.08) };
}
