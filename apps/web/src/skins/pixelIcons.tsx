// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { I } from '../ui/icons';

/**
 * Pixel drawings of our own for the icons people see most, used by the skins Y2K and Retro and downloaded with them.
 * 16 by 16: # is the outline in the colour of the text; y, r, g, b, w are fills whose colour the skin decides
 * (classes px-y ... in its CSS: real colours in Y2K, a faint tone in Retro).
 */
const ART: Partial<Record<keyof typeof I, string>> = {
  menu: `

..############
..############


..############
..############


..############
..############`,
  search: `

....#####
...#bbbbb#
..#bbwbbbb#
..#bwbbbbb#
..#bbbbbbb#
..#bbbbbbb#
...#bbbbb#
....#######
.........###
..........###
...........###
............##`,
  compose: `

...........##
..........#rr#
.........#yrr#
........#yyy#
.......#yyy#
......#yyy#
.....#yyy#
....#yyy#
...##yy#
...#w##
...###
..##`,
  back: `

.........##
........###
.......###
......###
.....###
....###
.....###
......###
.......###
........###
.........##`,
  close: `


...##....##
...###..###
....######
.....####
.....####
....######
...###..###
...##....##`,
  phone: `

..####
..#gg##
..#ggg#
..#ggg#
..#gg##
..#gg#
...#gg#....##
...#ggg#.##gg#
....#ggg##ggg#
.....#ggggggg#
......##ggggg#
........#####`,
  video: `



..#########
..#bbbbbbb#..##
..#bwwbbbb#.#b#
..#bwbbbbb###b#
..#bbbbbbb#bbb#
..#bbbbbbb###b#
..#bbbbbbb#.#b#
..#bbbbbbb#..##
..#########`,
  attach: `
.......####
......#....#
.....#.##..#
....#.#..#.#
....#.#..#.#
....#.#..#.#
....#.#..#.#
....#.#..#.#
....#.#..#.#
....#.#..#.#
....#..##..#
....#......#
.....#....#
......####`,
  smile: `

.....######
...##yyyyyy##
...#yyyyyyyy#
..#yy#yyyy#yy#
..#yy#yyyy#yy#
..#yyyyyyyyyy#
..#y#yyyyyy#y#
..#yy#yyyy#yy#
..#yyy####yyy#
...#yyyyyyyy#
...##yyyyyy##
.....######`,
  mic: `
......####
.....#rrrr#
.....#rwrr#
.....#rrrr#
.....#rrrr#
...#.#rrrr#.#
...#.#rrrr#.#
...#.#rrrr#.#
...#..####..#
....#......#
.....######
.......##
.......##
.....######`,
  send: `

..##
..#g###
..#ggg###
...#ggggg###
...#ggggggg##
...#.......gg##
...#.......gg##
...#ggggggg##
...#ggggg###
..#ggg###
..#g###
..##`,
  user: `

.....######
....#yyyyyy#
....#yyyyyy#
....#y#yy#y#
....#yyyyyy#
.....#yyyy#
......####
...###bbbb###
..#bbbbbbbbbb#
..#bbbbbbbbbb#
..#bbbbbbbbbb#
..############`,
  chats: `

..##########
.#yyyyyyyyyy#
.#y######yyy#
.#yyyyyyyyyy#
.#y####yyyyy###
.#yyyyyyyyyy#ww#
..###y######www#
....#y#.#wwwwww#
....##..#w####w#
........#wwwwww#
.........####w##
............#w#
.............##`,
  apps: `

..#####..#####
..#rrr#..#ggg#
..#rrr#..#ggg#
..#rrr#..#ggg#
..#####..#####


..#####..#####
..#bbb#..#yyy#
..#bbb#..#yyy#
..#bbb#..#yyy#
..#####..#####`,
  settings: `

......####
..##..#ww#..##
..#w##wwww##w#
...#wwwwwwww#
...#www##www#
.###ww#..#ww###
.#www#....#www#
.#www#....#www#
.###ww#..#ww###
...#www##www#
...#wwwwwwww#
..#w##wwww##w#
..##..#ww#..##
......####`,
  bookmark: `

....########
....#rrrrrr#
....#rrrrrr#
....#rrrrrr#
....#rrrrrr#
....#rrrrrr#
....#rrrrrr#
....#rr##rr#
....#r#..#r#
....##....##`,
  moon: `

......###
....##yy#
...#yyy#
...#yyy#
..#yyyy#
..#yyyy#
..#yyyyy#
..#yyyyyy#....
...#yyyyyy####
...#yyyyyyyy#
....##yyyy##
......####`,
  lock: `

.....######
....#......#
....#......#
....#......#
...##########
...#yyyyyyyy#
...#yyy##yyy#
...#yyy##yyy#
...#yyyyyyyy#
...#yyyyyyyy#
...##########`,
  bell: `
.......##
......#yy#
.....#yyyy#
....#yyyyyy#
....#ywyyyy#
....#ywyyyy#
....#yyyyyy#
....#yyyyyy#
...#yyyyyyyy#
..#yyyyyyyyyy#
..############
......#rr#
.......##`,
  group: `

...####..####
..#yyyy##yyyy#
..#yyyy##yyyy#
..#yyyy##yyyy#
...####..####
..#rrrr##bbbb#
.#rrrrr##bbbbb#
.#rrrrr##bbbbb#
.#rrrrr##bbbbb#
.##############`,
  plus: `


.......##
.......##
.......##
.......##
...##########
...##########
.......##
.......##
.......##
.......##`,
};
ART.phoneFill = ART.phone;

function draw(art: string): ReactNode {
  const runs: Record<string, string> = {};
  art.split('\n').forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const ch = row[x]; let n = 1;
      while (row[x + n] === ch) n++;
      if (ch !== '.') runs[ch] = `${runs[ch] ?? ''}M${x} ${y}h${n}v1h-${n}z`;
      x += n;
    }
  });
  return <g transform="scale(1.500)" stroke="none" shapeRendering="crispEdges">{Object.entries(runs).map(([ch, d]) => <path key={ch} d={d} className={ch === '#' ? undefined : `px-${ch}`} fill="currentColor" />)}</g>;
}

export const pixelIcons = new Map<ReactNode, ReactNode>(Object.entries(ART).map(([k, v]) => [I[k as keyof typeof I], draw(v!)]));
