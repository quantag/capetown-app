// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The levels of Boom, drawn by us (the rules that read them are in cellars.ts).
 *
 * `plan` is the level from above, one sign per cell. `#` is the level's own wall and B M R W A K I are other
 * walls (brick, metal, rock, wood, a wall with a lamp, a stained wall, pipes). D is a door, r b y doors that
 * want the red, blue or yellow key, S a door that looks like a wall, G a gate that only the switch T opens,
 * E a lift, X the switch that ends the level. Every other sign is a kind of floor from `legend`: its floor
 * and ceiling height, its light (0 to 15), its pictures, and what standing on it costs.
 *
 * `things` says what stands where, as a sign and a cell: P you, z husk, d hound, w warden, u butcher,
 * F the furnace, O barrel; r b y keys, h medical kit, v vial, a armour, c bullets, x shells, o rockets,
 * 2 shotgun, 3 ripper, 4 launcher, g gold; l lamp, k bones, n a hanging chain, t a mine cart.
 */
/** Wall pictures by number (painted in ui/cellarsView.ts). */
export const W_STONE = 0, W_BRICK = 1, W_METAL = 2, W_ROCK = 3, W_WOOD = 4, W_DOOR = 5, W_DOOR_RED = 6, W_DOOR_BLUE = 7, W_DOOR_YELLOW = 8,
  W_SWITCH = 9, W_SWITCH_ON = 10, W_EXIT = 11, W_GATE = 12, W_LAMP = 13, W_STAINED = 14, W_PIPES = 15;
/** Floor and ceiling pictures by number. The sky is a ceiling that is not there. */
export const F_STONE = 0, F_DIRT = 1, F_METAL = 2, F_WOOD = 3, F_TOXIC = 4, F_ROCK = 5, F_TILE = 6, F_SKY = 7;

export interface SectorDef { f?: number; c?: number; l?: number; ft?: number; ct?: number; wt?: number; hurt?: number }
export interface Level { name: string; /** Seconds within which every second saved brings points. */ par: number; /** Where you look at the start. */ face: number; wall: number; floor: number; roof: number; legend: Record<string, SectorDef>; plan: string[]; things: string }

export const LEVELS: Level[] = [
  {
    name: 'Pithead', par: 150, face: 0, wall: W_STONE, floor: F_STONE, roof: F_WOOD,
    legend: {
      _: { c: 2.6, ct: F_SKY, ft: F_DIRT, l: 12, wt: W_ROCK },
      '.': { c: 1.2, l: 9 }, ',': { l: 5 }, ';': { f: 0.6, c: 1.6, l: 5 },
      1: { f: 0.2, c: 1.6 }, 2: { f: 0.4, c: 1.6 }, 3: { f: 0.6, c: 1.6 },
      '=': { f: 0.6, c: 1.6, l: 10, ft: F_WOOD },
      '-': { f: -0.8, c: 1.2, l: 7, ft: F_ROCK, wt: W_ROCK },
    },
    plan: [
      'RRRRRRRRRRRRRRRRRRRRRR',
      'R______R############RR',
      'R______R......#====S;#',
      'R______R......#====#;#',
      'R______D......123==###',
      'R______R......#====#RR',
      'R______R......#====#RR',
      'RRRRRRRR###D########RR',
      'RRRRRRRR#,,,,,#RRRRRRR',
      'RRRRRRRR#,###,######RR',
      'RRRRRRRR#,,,#,r..E--#R',
      'RRRRRRRR####A,#..E--XR',
      'RRRRRRRRRRR#,,#..E--#R',
      'RRRRRRRRRRR##########R',
    ],
    things: 'P2,4 z5,2 c3,6 t5,6 l1,1 l6,1 z12,2 z12,6 O13,3 h9,6 c8,2 z17,6 r18,2 g15,6 g15,2 220,3 x20,2 d9,8 a11,10 g10,10 k13,12 v12,12 c15,12 z16,10 z19,10 z18,12 h15,10',
  },
  {
    name: 'Winding house', par: 220, face: 0, wall: W_METAL, floor: F_METAL, roof: F_METAL,
    legend: {
      '.': { c: 1.2, l: 9 }, ',': { l: 4, ft: F_STONE }, ':': { c: 1.4, l: 12, ft: F_TILE },
      '~': { f: -0.2, c: 2, l: 11, ft: F_TOXIC, hurt: 5 }, '+': { c: 2, l: 10 },
      w: { f: 1.1, c: 1.7, l: 9 }, '=': { f: 0.8, c: 1.8, l: 10, ft: F_TILE }, E: { l: 9 },
    },
    plan: [
      'MMMMMMMMMMMMMMMMMMMMMMMM',
      'M....M~~~~~~~~M=====MMMM',
      'M....M~~~~~~~~w=====MMMM',
      'M....D++++++++M=====MMMM',
      'M....M~~~~+~~~w=====MMMM',
      'M....M~~~~+~~~M==MMMMMMM',
      'MMDMMMMMMM+MMMM==MMMMMMM',
      'M,,,,M........E==MMMMMMM',
      'M,,,,M........E==MMMMMMM',
      'M,,,,M........IMMMMMMMMM',
      'T,,,,M........IMMMMMMMMM',
      'M,,,,MMMMGGMMMMMMMMMMMMM',
      'MMSMMMM:::::::MMMMMMMMMM',
      'MM,,MMM:::::::b....MMMMM',
      'MMMMMMM:::::::M....XMMMM',
      'MMMMMMM:::::::M....MMMMM',
      'MMMMMMMMMMMMMMMMMMMMMMMM',
    ],
    things: 'P2,2 23,4 x1,5 c4,1 d2,9 d4,8 x1,10 c4,10 k3,7 h1,7 z9,3 z13,3 w15,2 w15,4 z8,8 z12,10 d7,10 h13,10 O9,9 O10,9 z16,6 b19,1 v19,4 g17,1 g19,3 g2,13 a3,13 u10,14 313,15 c7,15 c7,12 h13,12 z17,13 d17,15 n10,8 l7,7',
  },
  {
    name: 'Galleries', par: 320, face: 0, wall: W_ROCK, floor: F_ROCK, roof: F_ROCK,
    legend: {
      '.': { c: 1.2, l: 8 }, ',': { c: 1.1, l: 4 },
      _: { c: 3, ct: F_SKY, ft: F_DIRT, l: 13 }, '=': { f: 1, c: 3, ct: F_SKY, ft: F_WOOD, l: 13, wt: W_WOOD },
      1: { f: 0.2, c: 2.2, ft: F_WOOD, wt: W_WOOD }, 2: { f: 0.4, c: 2.2, ft: F_WOOD, wt: W_WOOD }, 3: { f: 0.6, c: 2.2, ft: F_WOOD, wt: W_WOOD }, 4: { f: 0.8, c: 2.2, ft: F_WOOD, wt: W_WOOD },
      '-': { f: -1, c: 0.5, l: 7 }, '~': { f: -1.2, c: 0.5, l: 11, ft: F_TOXIC, hurt: 6 }, E: { c: 1.2 },
    },
    plan: [
      'RRRRRRRRRRRRRRRRRRRRRRRRRR',
      'R....R,,,,,,R________R...R',
      'R....R,RRRR,R________r...X',
      'R....D,R,,,,D________R...R',
      'R....R,R,RRRR________RRRRR',
      'RRRRRR,R,R===========RRRRR',
      'R,,,,,,R,1234=RRRRRRRRRRRR',
      'R,RRRRRRRRRRRRRRRRRRRRRRRR',
      'R..........E-------RRRRRRR',
      'R..........E-------RRRRRRR',
      'R..........R--~~~--RRRRRRR',
      'R..........R--~~~--RRRRRRR',
      'R..........R-------RRRRRRR',
      'RRRRyRRRRRRRRRRRRRRRRRRRRR',
      'RRR,,,RRRRRRRRRRRRRRRRRRRR',
      'RRR,,,S,,RRRRRRRRRRRRRRRRR',
      'RRRRRRRRRRRRRRRRRRRRRRRRRR',
    ],
    things: 'P2,2 21,4 x4,1 h1,1 c4,4 d8,1 d11,2 z16,1 z19,4 d18,2 w20,3 w16,5 w19,5 y20,5 z8,5 d2,6 u8,10 z3,9 z9,12 w5,11 O6,10 O7,10 h1,12 x10,8 c1,8 w14,8 w17,12 d13,11 r18,10 v12,12 g18,8 g15,12 44,14 o3,15 o5,15 a7,15 h8,15 u23,1 u23,3 h13,1 x13,4 k17,3 t15,3 l3,10',
  },
  {
    name: 'The furnace', par: 380, face: 0, wall: W_BRICK, floor: F_TILE, roof: F_STONE,
    legend: {
      '.': { c: 1.2, l: 8 }, ',': { l: 4, ft: F_STONE }, ':': { c: 1.6, l: 10 },
      '=': { f: 0.6, c: 1.6, l: 11, ft: F_METAL, wt: W_METAL }, 1: { f: 0.2, c: 1.6, ft: F_METAL, wt: W_METAL }, 2: { f: 0.4, c: 1.6, ft: F_METAL, wt: W_METAL },
      '~': { f: -0.2, c: 1.6, l: 12, ft: F_TOXIC, hurt: 6 }, w: { f: 0.95, c: 1.5, l: 10 },
      _: { c: 3, ct: F_SKY, ft: F_DIRT, l: 12 },
    },
    plan: [
      'BBBBBBBBBBBBBBBBBBBBBBBB',
      'B...B:::::::12=B_______B',
      'B...D:::::::::=w_______B',
      'B...B:::::::::=B_______B',
      'BBBBB~~~~::~~~~B_______B',
      'BBBBB::::::::::G_______B',
      'BBBBB::::::::::G_______B',
      'BBBBB::::::::::B_______B',
      'BBBBBBBBBDBBBBBB_______B',
      'B,,,,,,,,,,,,,BB_______B',
      'B,BBBBBBBBBBB,BB_______B',
      'B,B........B,,BB_______B',
      'T,D........BBBBBBBByBBBB',
      'B,B........BBBBBBBB.BBBB',
      'BBBBBBBBBBBBBBBBBBBXBBBB',
    ],
    things: 'P2,2 a1,1 h3,3 c1,3 x3,1 w14,3 w6,6 z7,2 z12,6 z13,3 d8,6 d12,7 O10,6 414,1 o14,2 d5,9 d11,9 u7,12 o4,11 o9,13 a10,11 h3,13 x10,13 c5,13 36,11 g12,11 h13,11 F19,6 w21,2 w17,10 u21,9 y19,10 h16,1 h22,11 o16,11 o22,1 O18,3 O20,8 k8,1 n9,5 l9,11',
  },
];
