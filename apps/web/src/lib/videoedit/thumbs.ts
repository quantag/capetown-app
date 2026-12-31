// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Painter, type Layer } from './gl';
import { drawn } from './media';
import { EFFECTS, TRANSITIONS } from './model';

/** The small pictures of the two libraries: every effect on a drawn morning, every transition half way from the morning to the evening. Made once, when a library is first opened. */
let made: { effects: string[]; transitions: string[] } | null = null;
export function libraryPictures(): { effects: string[]; transitions: string[] } {
  if (made) return made;
  const out = { effects: [] as string[], transitions: [] as string[] };
  try {
    const W = 96, H = 120, p = new Painter(W, H), a = drawn(0, W * 2, H * 2), b = drawn(1, W * 2, H * 2);
    p.put('a', a, a.width, a.height); p.put('b', b, b.width, b.height);
    const layer = (key: string, fx = 0): Layer => ({ key, fx, power: 1, time: 0.37, prog: 0.8, fit: 'cover', x: 0.5, y: 0.5, scale: 1, opacity: 1 });
    EFFECTS.forEach((_, i) => { p.draw(layer('a', i), null, -1, 0, []); out.effects.push(p.canvas.toDataURL('image/jpeg', 0.75)); });
    TRANSITIONS.forEach((_, i) => { p.draw(layer('a'), layer('b'), i, 0.5, []); out.transitions.push(p.canvas.toDataURL('image/jpeg', 0.75)); });
    p.end();
    made = out;
  } catch (e) { console.warn(e); }
  return out;
}
