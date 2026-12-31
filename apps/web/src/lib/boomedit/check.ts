// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { EXIT, SWITCH, customGame, levelFaults, reachable, type Fault } from '../games/cellars';
import type { Level } from '../games/cellarsLevels';
import { floorAt, height, signAt, toLevel, width, type BoomMap } from './model';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/**
 * A level walked through as a player would: a key opens its doors only once it can be fetched, and a gate opens only
 * once its switch can be reached. Gives the game as it stands at the end (the keys that were found), the cells that
 * were reached, and `near`: does a cell lie beside one of those. Only for a level that levelFaults has nothing against.
 */
export function walked(level: Level) {
  const g = customGame(level), from = Math.floor(g.y) * g.w + Math.floor(g.x), near = (open: ArrayLike<unknown>, i: number) => [i - g.w, i % g.w < g.w - 1 ? i + 1 : -1, i + g.w, i % g.w ? i - 1 : -1].some((j) => j >= 0 && open[j]);
  let open = reachable(g, from, false);
  for (let more = true; more;) {
    more = false; open = reachable(g, from, false);
    for (const i of g.items) if ((i.kind === 'red' || i.kind === 'blue' || i.kind === 'yellow') && !g.keys[i.kind] && open[Math.floor(i.y) * g.w + Math.floor(i.x)]) {
      // What this key opens is no door any more for the next round.
      g.keys[i.kind] = true; more = true;
      for (const v of g.movers) { if (v.trap === i.kind) v.trap = ''; if (v.key === i.kind) v.key = ''; }
    }
    if (!g.switched && g.kind.some((k, i) => k === SWITCH && near(open, i))) { g.switched = true; more = true; for (const v of g.movers) v.gate = false; }
  }
  return { g, open, from, near };
}
/**
 * What keeps a map from being played to its end; an empty list: nothing. The game's own check comes last (levelFaults):
 * it asks whether everything could be reached if all doors were open. Here it is walked through as a player would:
 * a key opens its doors only once it can be fetched, and a gate opens only once its switch can be reached. So a key
 * behind its own door is found.
 */
export function mapFaults(m: BoomMap): Fault[] {
  const out: Fault[] = [];
  // A door or a lift with no floor beside it has no height to stand at, and the game could not build it. The same for a lift cell among lift cells only.
  for (let y = 0; y < height(m); y++) for (let x = 0; x < width(m); x++) {
    const s = signAt(m, x, y); if (!'DrbyGSE()&'.includes(s)) continue;
    const beside = SIDES.filter(([ax, ay]) => floorAt(m, x + ax, y + ay)).length;
    if (!beside) out.push({ text: `${s === 'E' ? 'The lift' : 'The door'} at ${x},${y} has no floor beside it.`, x, y });
  }
  if (out.length) return out;
  try {
    const level = toLevel(m), faults = levelFaults(level);
    if (faults.length) return faults;
    const { g, open, near } = walked(level);
    // A door that can never be opened is a mistake also where the way out can be reached without it.
    const x = g.kind.indexOf(EXIT);
    for (const i of g.items) if ((i.kind === 'red' || i.kind === 'blue' || i.kind === 'yellow') && !g.keys[i.kind] && g.movers.some((v) => v.key === i.kind)) out.push({ text: `The ${i.kind} key at ${Math.floor(i.x)},${Math.floor(i.y)} lies behind a door that cannot be opened yet.`, x: Math.floor(i.x), y: Math.floor(i.y) });
    const sw = g.kind.indexOf(SWITCH); if (sw >= 0 && !g.switched && g.movers.some((v) => v.gate)) out.push({ text: 'The gate switch lies behind a door that cannot be opened yet.', x: sw % g.w, y: Math.floor(sw / g.w) });
    if (!out.length && !near(open, x)) out.push({ text: 'The way out cannot be reached.', x: x % g.w, y: Math.floor(x / g.w) });
    return out;
  } catch { return [{ text: 'This map cannot be played yet.' }]; }
}
