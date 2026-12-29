// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Box, Shape } from './model';

/** The shapes: their outline, and what they are called in a .pptx file. The proportions are the ones such files mean when they say nothing. */
export const PPTX_SHAPE: Record<Exclude<Shape, 'none' | 'path'>, string> = {
  rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rtri: 'rtTriangle', diamond: 'diamond', pent: 'homePlate', hex: 'hexagon', star: 'star5', arrow: 'rightArrow', up: 'upArrow', down: 'downArrow',
  arrow2: 'leftRightArrow', chevron: 'chevron', para: 'parallelogram', trap: 'trapezoid', plus: 'mathPlus', bubble: 'wedgeRoundRectCallout', heart: 'heart',
};
/** The ones offered in the window, with their names. */
export const OFFERED: [Shape, string][] = [['rect', 'Rectangle'], ['round', 'Rounded rectangle'], ['ellipse', 'Circle'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['hex', 'Hexagon'], ['star', 'Star'], ['heart', 'Heart'], ['arrow', 'Arrow'], ['arrow2', 'Double arrow'], ['pent', 'Step'], ['chevron', 'Chevron'], ['para', 'Slanted'], ['trap', 'Trapezium'], ['plus', 'Plus'], ['bubble', 'Speech bubble']];

const n = (v: number) => String(Math.round(v * 100) / 100);
const poly = (...p: number[]) => { let d = ''; for (let i = 0; i < p.length; i += 2) d += `${i ? 'L' : 'M'}${n(p[i])} ${n(p[i + 1])} `; return `${d}Z`; };
const K = 0.5523;
const rounded = (w: number, h: number, r: number, tail = '') => `M${n(r)} 0 L${n(w - r)} 0 Q${n(w)} 0 ${n(w)} ${n(r)} L${n(w)} ${n(h - r)} Q${n(w)} ${n(h)} ${n(w - r)} ${n(h)} ${tail}L${n(r)} ${n(h)} Q0 ${n(h)} 0 ${n(h - r)} L0 ${n(r)} Q0 0 ${n(r)} 0 Z`;

/** The outline of a box's shape on a field of `w` by `h`. */
export function outline(b: Pick<Box, 'shape' | 'path' | 'r'>, w: number, h: number): string {
  const s = Math.min(w, h), q = s / 4, t = s / 2;
  switch (b.shape) {
    case 'none': return '';
    case 'round': return rounded(w, h, s * (b.r ?? 0.1667));
    case 'ellipse': { const a = w / 2, c = h / 2, x = a * K, y = c * K; return `M0 ${n(c)} C0 ${n(c - y)} ${n(a - x)} 0 ${n(a)} 0 C${n(a + x)} 0 ${n(w)} ${n(c - y)} ${n(w)} ${n(c)} C${n(w)} ${n(c + y)} ${n(a + x)} ${n(h)} ${n(a)} ${n(h)} C${n(a - x)} ${n(h)} 0 ${n(c + y)} 0 ${n(c)} Z`; }
    case 'triangle': return poly(w / 2, 0, w, h, 0, h);
    case 'rtri': return poly(0, 0, w, h, 0, h);
    case 'diamond': return poly(w / 2, 0, w, h / 2, w / 2, h, 0, h / 2);
    case 'pent': return poly(0, 0, w - t, 0, w, h / 2, w - t, h, 0, h);
    case 'hex': return poly(q, 0, w - q, 0, w, h / 2, w - q, h, q, h, 0, h / 2);
    case 'star': { const p: number[] = []; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 0.382 : 1; p.push(w / 2 * (1 + Math.sin(a) * r * 1.0515), h * 0.5528 * (1 - Math.cos(a) * r)); } return poly(...p); }
    case 'arrow': return poly(0, h / 4, w - t, h / 4, w - t, 0, w, h / 2, w - t, h, w - t, h * 0.75, 0, h * 0.75);
    case 'up': return poly(w / 4, h, w / 4, t, 0, t, w / 2, 0, w, t, w * 0.75, t, w * 0.75, h);
    case 'down': return poly(w / 4, 0, w / 4, h - t, 0, h - t, w / 2, h, w, h - t, w * 0.75, h - t, w * 0.75, 0);
    case 'arrow2': { const e = Math.min(t, w / 2); return poly(0, h / 2, e, 0, e, h / 4, w - e, h / 4, w - e, 0, w, h / 2, w - e, h, w - e, h * 0.75, e, h * 0.75, e, h); }
    case 'chevron': return poly(0, 0, w - t, 0, w, h / 2, w - t, h, 0, h, t, h / 2);
    case 'para': return poly(q, 0, w, 0, w - q, h, 0, h);
    case 'trap': return poly(q, 0, w - q, 0, w, h, 0, h);
    case 'plus': { const a = s * 0.1176, x = w * 0.1325, y = h * 0.1325, cx = w / 2, cy = h / 2; return poly(x, cy - a, cx - a, cy - a, cx - a, y, cx + a, y, cx + a, cy - a, w - x, cy - a, w - x, cy + a, cx + a, cy + a, cx + a, h - y, cx - a, h - y, cx - a, cy + a, x, cy + a); }
    case 'bubble': return rounded(w, h, s * 0.1667, `L${n(w * 0.4167)} ${n(h)} L${n(w * 0.2917)} ${n(h * 1.125)} L${n(w * 0.1667)} ${n(h)} `);
    case 'heart': return `M${n(w / 2)} ${n(h / 4)} C${n(w * 0.7083)} ${n(-h / 3)} ${n(w * 1.5208)} ${n(h / 4)} ${n(w / 2)} ${n(h)} C${n(-w * 0.5208)} ${n(h / 4)} ${n(w * 0.2917)} ${n(-h / 3)} ${n(w / 2)} ${n(h / 4)} Z`;
    case 'path': { let i = 0; return (b.path ?? '').replace(/-?\d*\.?\d+/g, (v) => n(Number(v) / 1000 * (i++ % 2 ? h : w))); }
    default: return poly(0, 0, w, 0, w, h, 0, h);
  }
}
