// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { seeded } from './duel';

/**
 * Fashion, the outfit game: a theme, a clock and a wardrobe. Clothes are laid out on a board, dyed, moved, turned and
 * sized; then the jury looks at three things (does it fit the theme, is the outfit complete, do the colours go
 * together) and says what it liked and what was missing. A show is three themes. Everything in the wardrobe is there
 * from the start; nothing is bought. All clothes are our own drawings (ui/fashionArt.tsx).
 */

export const CATS = ['tops', 'skirts', 'pants', 'dresses', 'coats', 'shoes', 'bags', 'jewels', 'extras', 'hair', 'beauty'] as const;
export type Cat = typeof CATS[number];
export const CAT_NAME: Record<Cat, string> = { tops: 'Tops', skirts: 'Skirts', pants: 'Pants', dresses: 'Dresses', coats: 'Coats', shoes: 'Shoes', bags: 'Bags', jewels: 'Jewels', extras: 'Extras', hair: 'Hair', beauty: 'Beauty' };

/** The dyes. `fam`: colours of one family go together; the ones of '' go with everything. */
export const COLOURS: { id: string; name: string; hex: string; fam: string }[] = [
  { id: 'white', name: 'White', hex: '#f8f5ee', fam: '' }, { id: 'cream', name: 'Cream', hex: '#efdfbf', fam: '' },
  { id: 'silver', name: 'Silver', hex: '#c3ccd6', fam: '' }, { id: 'grey', name: 'Grey', hex: '#8d95a3', fam: '' }, { id: 'black', name: 'Black', hex: '#3a3644', fam: '' },
  { id: 'gold', name: 'Gold', hex: '#dcac3c', fam: '' }, { id: 'camel', name: 'Camel', hex: '#c89a62', fam: 'brown' }, { id: 'brown', name: 'Brown', hex: '#8a5a40', fam: 'brown' },
  { id: 'wine', name: 'Wine', hex: '#8f2e48', fam: 'red' }, { id: 'red', name: 'Red', hex: '#d6424a', fam: 'red' },
  { id: 'orange', name: 'Orange', hex: '#ee8537', fam: 'orange' }, { id: 'yellow', name: 'Yellow', hex: '#f5c945', fam: 'yellow' },
  { id: 'lime', name: 'Lime', hex: '#a9c942', fam: 'green' }, { id: 'green', name: 'Green', hex: '#43925a', fam: 'green' }, { id: 'mint', name: 'Mint', hex: '#93d8c0', fam: 'green' },
  { id: 'sky', name: 'Sky blue', hex: '#86c5ef', fam: 'blue' }, { id: 'blue', name: 'Blue', hex: '#4076d3', fam: 'blue' }, { id: 'navy', name: 'Navy', hex: '#2f4175', fam: 'blue' },
  { id: 'lilac', name: 'Lilac', hex: '#bba6e6', fam: 'purple' }, { id: 'purple', name: 'Purple', hex: '#7d4db8', fam: 'purple' },
  { id: 'pink', name: 'Pink', hex: '#f5a3c1', fam: 'pink' }, { id: 'magenta', name: 'Hot pink', hex: '#e34a90', fam: 'pink' },
];
const C = Object.fromEntries(COLOURS.map((c, i) => [c.id, i])) as Record<string, number>;
export const PATTERNS = ['Plain', 'Stripes', 'Dots', 'Check', 'Flowers', 'Stars', 'Wild'] as const;

export interface Piece {
  id: string; name: string; cat: Cat;
  /** The words a theme asks for. */
  tags: string[];
  /** The colour and the pattern it hangs in the wardrobe with. */
  c: number; p: number;
  /** The sheet it is drawn on, and how large a unit of it is on the board. */
  w: number; h: number; k: number;
}
const P = (cat: Cat, rows: [id: string, name: string, tags: string, colour: string, pattern?: number, w?: number, h?: number, k?: number][], w: number, h: number, k: number): Piece[] =>
  rows.map(([id, name, tags, c, p, w1, h1, k1]) => ({ id, name, cat, tags: tags.split(' '), c: C[c], p: p ?? 0, w: w1 ?? w, h: h1 ?? h, k: k1 ?? k }));

export const PIECES: Piece[] = [
  ...P('tops', [
    ['tee', 'T-shirt', 'sport school city hot trip', 'white'],
    ['tank', 'Tank top', 'beach hot sport', 'yellow'],
    ['blouse', 'Blouse with a bow', 'office school sweet retro', 'cream'],
    ['shirt', 'Shirt', 'office school city country', 'sky', 1],
    ['jumper', 'Wool jumper', 'cold cozy country', 'red'],
    ['crop', 'Frill top', 'beach hot party sweet', 'mint', 4],
    ['roll', 'Roll-neck', 'cold cozy city office', 'camel'],
    ['frill', 'Off-shoulder top', 'party sweet hot country', 'magenta'],
    ['halter', 'Sparkling top', 'party gala disco', 'silver'],
    ['jersey', 'Team shirt', 'sport', 'blue'],
    ['bandtee', 'Band shirt', 'rock city', 'black'],
  ], 120, 126, 1.2),
  ...P('skirts', [
    ['pleat', 'Pleated skirt', 'school city sport', 'navy', 3, 120, 88],
    ['maxi', 'Long skirt', 'country sweet hot beach', 'mint', 4, 120, 160],
    ['pencil', 'Pencil skirt', 'office city', 'grey', 0, 120, 116],
    ['tutu', 'Tulle skirt', 'party sweet gala disco', 'pink', 0, 140, 94],
    ['denimskirt', 'Denim skirt', 'city country rock', 'blue', 0, 120, 88],
    ['tiers', 'Frilled skirt', 'party sweet country beach', 'orange', 0, 120, 130],
    ['wrap', 'Slanted fringe skirt', 'party hot country rock', 'green', 0, 120, 160],
  ], 120, 110, 1.1),
  ...P('pants', [
    ['jeans', 'Jeans', 'city country school rock trip', 'blue'],
    ['wide', 'Wide trousers', 'office city gala', 'cream'],
    ['shorts', 'Shorts', 'beach hot sport', 'camel', 0, 120, 84],
    ['joggers', 'Joggers', 'sport cozy', 'grey'],
    ['cargo', 'Cargo pants', 'trip rain country', 'green'],
    ['flares', 'Flares', 'retro disco party', 'orange'],
    ['leather', 'Shiny trousers', 'rock party disco', 'black'],
    ['pyjama', 'Pyjama trousers', 'cozy', 'sky', 5],
  ], 120, 180, 1.05),
  ...P('dresses', [
    ['sundress', 'Summer dress', 'hot beach country sweet', 'yellow', 4, 120, 176],
    ['gown', 'Ball gown', 'gala sweet', 'lilac', 0, 160, 210, 1.08],
    ['slip', 'Evening dress', 'gala party', 'red', 0, 120, 210],
    ['shirtdress', 'Shirt dress', 'office city school', 'navy', 1, 120, 176],
    ['fringe', 'Fringe dress', 'party retro disco gala', 'gold', 0, 120, 172],
    ['knit', 'Knitted dress', 'cold cozy city', 'wine', 0, 120, 176],
    ['pinafore', 'Dungaree dress', 'school country city', 'green', 0, 120, 166],
    ['mod', 'Sixties dress', 'retro party city', 'orange', 2, 120, 160],
  ], 120, 176, 1.12),
  ...P('coats', [
    ['denim', 'Denim jacket', 'city country rock school', 'blue', 0, 140, 124],
    ['biker', 'Leather jacket', 'rock city', 'black', 0, 140, 124],
    ['raincoat', 'Raincoat', 'rain trip', 'yellow', 0, 140, 170],
    ['puffer', 'Puffer jacket', 'cold trip', 'purple', 0, 140, 132],
    ['trench', 'Trench coat', 'rain city office', 'camel', 0, 140, 184],
    ['hoodie', 'Hoodie', 'sport cozy city school', 'lime', 0, 140, 138],
    ['fluffy', 'Fluffy coat', 'cold party gala retro cozy', 'pink', 0, 140, 146],
    ['blazer', 'Blazer', 'office school city', 'navy', 0, 140, 136],
    ['cape', 'Velvet cape', 'gala cold retro', 'wine', 0, 140, 166],
    ['cardigan', 'Cardigan', 'cozy school country cold', 'cream', 0, 140, 140],
    ['windbreaker', 'Windbreaker', 'sport trip rain', 'sky', 0, 140, 126],
  ], 140, 130, 1.12),
  ...P('shoes', [
    ['sneakers', 'Sneakers', 'sport city school', 'white'],
    ['heels', 'High heels', 'gala party office', 'red'],
    ['ankle', 'Ankle boots', 'rock city office', 'brown'],
    ['wellies', 'Rubber boots', 'rain country', 'yellow'],
    ['sandals', 'Sandals', 'beach hot', 'camel'],
    ['ballet', 'Flat shoes', 'sweet office school', 'pink'],
    ['snowboots', 'Snow boots', 'cold trip', 'cream'],
    ['skates', 'Roller skates', 'retro disco sport', 'magenta'],
    ['loafers', 'Loafers', 'office school', 'brown'],
    ['cowboy', 'Riding boots', 'country rock', 'camel'],
    ['platform', 'Platform shoes', 'retro disco party', 'purple'],
    ['hiking', 'Hiking boots', 'trip rain', 'brown'],
    ['slippers', 'Fluffy slippers', 'cozy', 'lilac'],
  ], 130, 100, 0.92),
  ...P('bags', [
    ['handbag', 'Handbag', 'office city gala', 'wine'],
    ['shoulder', 'Shoulder bag', 'city party sweet', 'camel'],
    ['backpack', 'Backpack', 'school trip sport', 'blue'],
    ['clutch', 'Evening bag', 'gala party', 'gold'],
    ['tote', 'Shopping bag', 'city beach school', 'cream'],
    ['basket', 'Straw bag', 'beach country hot', 'camel'],
    ['beltbag', 'Belt bag', 'sport trip retro', 'orange'],
    ['heartbag', 'Heart bag', 'sweet party disco', 'magenta'],
    ['briefcase', 'Briefcase', 'office', 'brown'],
  ], 110, 110, 0.86),
  ...P('jewels', [
    ['hoops', 'Hoop earrings', 'party city disco', 'gold'],
    ['drops', 'Drop earrings', 'gala sweet', 'sky'],
    ['pearls', 'Pearl necklace', 'gala office retro sweet', 'white'],
    ['pendant', 'Necklace with a stone', 'gala party sweet', 'green'],
    ['bracelet', 'Bracelets', 'party beach country', 'orange'],
    ['ring', 'Ring', 'gala sweet', 'red'],
    ['tiara', 'Tiara', 'gala sweet', 'silver'],
    ['watch', 'Watch', 'office sport city', 'brown'],
    ['studs', 'Studded choker', 'rock', 'black'],
    ['shells', 'Shell necklace', 'beach hot', 'cream'],
  ], 100, 90, 0.74),
  ...P('extras', [
    ['shades', 'Sunglasses', 'beach hot city', 'black', 0, 110, 60],
    ['glasses', 'Glasses', 'office school', 'brown', 0, 110, 60],
    ['disco', 'Star glasses', 'disco party rock', 'magenta', 0, 110, 60],
    ['sunhat', 'Straw hat', 'beach hot country', 'cream', 0, 130, 80, 0.95],
    ['beanie', 'Bobble hat', 'cold cozy trip', 'red', 0, 110, 100],
    ['cap', 'Cap', 'sport city', 'blue', 0, 110, 76],
    ['beret', 'Beret', 'city retro school', 'wine', 0, 110, 70],
    ['widehat', 'Wide-brimmed hat', 'country rock', 'brown', 0, 130, 80, 0.95],
    ['scarf', 'Wool scarf', 'cold cozy', 'green', 3, 90, 130],
    ['mittens', 'Mittens', 'cold', 'red', 5, 110, 90],
    ['belt', 'Belt', 'rock country city', 'brown', 0, 120, 44],
    ['umbrella', 'Umbrella', 'rain', 'red', 2, 120, 130],
    ['bow', 'Hair bow', 'sweet school retro', 'pink', 0, 110, 80],
    ['phones', 'Headphones', 'sport disco rock city', 'purple', 0, 110, 100],
    ['socks', 'Socks', 'school sport cozy', 'white', 1, 100, 110],
    ['tie', 'Tie', 'office school', 'red', 1, 60, 130],
    ['silk', 'Silk scarf', 'retro office gala', 'orange', 4, 110, 90],
    ['gloves', 'Long gloves', 'gala retro', 'white', 0, 100, 120],
  ], 110, 90, 0.78),
  ...P('hair', [
    ['waves', 'Long waves', 'beach party sweet gala', 'brown'],
    ['bob', 'Bob', 'office city retro', 'black'],
    ['ponytail', 'Ponytail', 'sport school', 'gold'],
    ['buns', 'Two buns', 'party disco school cozy', 'magenta'],
    ['curls', 'Curls', 'retro disco city', 'brown'],
    ['braids', 'Plaits', 'country school trip', 'orange'],
    ['short', 'Short hair', 'rock office sport', 'purple'],
    ['updo', 'Pinned-up hair', 'gala office sweet', 'wine'],
  ], 120, 130, 0.86),
  ...P('beauty', [
    ['lipstick', 'Lipstick', 'gala party retro', 'red'],
    ['polish', 'Nail polish', 'party sweet city', 'magenta'],
    ['perfume', 'Perfume', 'gala sweet office', 'pink'],
    ['palette', 'Eye shadow', 'party disco gala', 'purple'],
    ['mascara', 'Mascara', 'city office party', 'black'],
    ['suncream', 'Sun cream', 'beach hot trip', 'orange'],
    ['balm', 'Lip balm', 'cold cozy sport', 'mint'],
  ], 80, 100, 0.68),
];
export const pieceOf = (id: string): Piece | undefined => PIECES.find((p) => p.id === id);

/** The boards the outfit lies on; `tags`: the themes a board belongs to. The first one is there at the start. */
export const BOARDS: { id: string; name: string; tags: string[] }[] = [
  { id: 'paper', name: 'Paper', tags: [] }, { id: 'blush', name: 'Pink stripes', tags: ['sweet', 'party'] }, { id: 'grid', name: 'Notebook', tags: ['school', 'office'] },
  { id: 'gingham', name: 'Tablecloth', tags: ['country', 'retro'] }, { id: 'beach', name: 'Beach', tags: ['beach', 'hot'] }, { id: 'snow', name: 'Snow', tags: ['cold'] },
  { id: 'rain', name: 'Rain', tags: ['rain'] }, { id: 'meadow', name: 'Meadow', tags: ['country', 'trip', 'sport'] }, { id: 'city', name: 'City', tags: ['city', 'office'] },
  { id: 'stage', name: 'Stage', tags: ['gala', 'rock'] }, { id: 'lights', name: 'Dance floor', tags: ['disco', 'party'] }, { id: 'rug', name: 'Warm rug', tags: ['cozy'] },
];

export interface Theme {
  id: string; name: string;
  /** What the player reads. It says everything the jury looks for, in words. */
  brief: string;
  want: string[]; avoid: string[];
  /** Colours the jury hopes for: with `only` most of the outfit has to be in them, else two pieces are enough. */
  colours?: string[]; only?: boolean;
  /** As many colours as possible instead of a few that go together. */
  rainbow?: boolean;
}
export const THEMES: Theme[] = [
  { id: 'beach', name: 'A day at the beach', brief: 'Light things for sun, sand and salt water.', want: ['beach', 'hot'], avoid: ['cold', 'office', 'gala'] },
  { id: 'snow', name: 'A walk in the snow', brief: 'It is freezing. Wrap up from head to toe.', want: ['cold'], avoid: ['beach', 'hot'] },
  { id: 'rain', name: 'Rain all day', brief: 'Puddles everywhere, and you want to jump into them.', want: ['rain', 'trip'], avoid: ['beach', 'gala'] },
  { id: 'gala', name: 'The big premiere', brief: 'A long carpet and many cameras. Something grand, please, with a touch of red, gold or black.', want: ['gala'], avoid: ['sport', 'rain', 'trip', 'cozy'], colours: ['red', 'wine', 'gold', 'black'] },
  { id: 'school', name: 'First day of school', brief: 'Neat, but still you.', want: ['school'], avoid: ['gala', 'beach'] },
  { id: 'office', name: 'The new job', brief: 'Your first morning at the office. Look as if you had always been there.', want: ['office'], avoid: ['beach', 'sport', 'disco'] },
  { id: 'sport', name: 'Sports day', brief: 'You will run, jump and sweat.', want: ['sport'], avoid: ['gala', 'office'] },
  { id: 'disco', name: 'Disco night', brief: 'Glitter, music and a floor of lights. Purple, hot pink, silver or gold shine best.', want: ['disco', 'party'], avoid: ['office', 'rain', 'trip'], colours: ['purple', 'magenta', 'silver', 'gold'] },
  { id: 'tea', name: 'Tea in the garden', brief: 'Cake, roses and soft colours: pink, mint, lilac or cream.', want: ['sweet'], avoid: ['rock', 'sport'], colours: ['pink', 'mint', 'lilac', 'cream'] },
  { id: 'rock', name: 'In the front row', brief: 'A loud concert, a long night. Black or red, and something with edges.', want: ['rock'], avoid: ['sweet', 'office'], colours: ['black', 'red', 'wine'] },
  { id: 'trip', name: 'Up the mountain', brief: 'Four hours to the top. Solid shoes, room for sandwiches.', want: ['trip', 'sport'], avoid: ['gala', 'beach', 'party'] },
  { id: 'sofa', name: 'Sunday on the sofa', brief: 'Nobody comes, nobody goes. Warm and soft wins.', want: ['cozy'], avoid: ['gala', 'office', 'rock'] },
  { id: 'autumn', name: 'Leaves are falling', brief: 'A walk in the woods, dressed like the trees: orange, brown, wine or yellow.', want: ['cold', 'cozy', 'country', 'rain'], avoid: ['beach'], colours: ['orange', 'brown', 'camel', 'wine', 'yellow'] },
  { id: 'city', name: 'Coffee in town', brief: 'You meet a friend, and everybody at the window looks.', want: ['city'], avoid: ['beach', 'cozy'] },
  { id: 'farm', name: 'A week on the farm', brief: 'Horses, hay and a barn dance on Saturday.', want: ['country'], avoid: ['gala', 'office', 'disco'] },
  { id: 'attic', name: "From grandmother's attic", brief: 'Old times, good times. Put on what was worn long ago.', want: ['retro'], avoid: ['sport', 'trip'] },
  { id: 'boat', name: 'On the sailing boat', brief: 'Wind and waves. A sailor wears navy, white or red.', want: ['beach', 'hot', 'city', 'trip'], avoid: ['gala', 'cozy'], colours: ['navy', 'white', 'red'] },
  { id: 'birthday', name: 'Your best friend\u2019s birthday', brief: 'Balloons, cake and dancing in the kitchen.', want: ['party', 'sweet'], avoid: ['office', 'rain', 'trip'] },
  { id: 'pink', name: 'All in pink', brief: 'Pink and hot pink from head to toe. What is worn does not matter.', want: [], avoid: [], colours: ['pink', 'magenta'], only: true },
  { id: 'blackwhite', name: 'An old photograph', brief: 'Only black, white, grey and silver. What is worn does not matter.', want: [], avoid: [], colours: ['black', 'white', 'grey', 'silver'], only: true },
  { id: 'forest', name: 'Lost in the forest', brief: 'Nobody shall find you: green and brown all over. What is worn does not matter.', want: [], avoid: [], colours: ['green', 'lime', 'mint', 'brown', 'camel'], only: true },
  { id: 'sea', name: 'As blue as the sea', brief: 'Every blue you can find. What is worn does not matter.', want: [], avoid: [], colours: ['sky', 'blue', 'navy'], only: true },
  { id: 'rainbow', name: 'After the rain, a rainbow', brief: 'As many different colours as you can, at least five. What is worn does not matter.', want: [], avoid: [], rainbow: true },
];

/** The board, in its own units, and how many things it holds. */
export const W = 400, H = 480, MAX_ITEMS = 16;
export const ROUNDS = 3, SECS = 180;
/** One thing on the board: what, where its middle is, how large and turned, the dye, the pattern, mirrored. */
export interface Item { k: string; x: number; y: number; s: number; r: number; c: number; p: number; f: boolean }
export interface Look { board: number; items: Item[] }
export const emptyLook = (): Look => ({ board: 0, items: [] });
export const S_MIN = 0.5, S_MAX = 2;

/** Where a new thing is laid: clothes in the middle, a coat beside them, small things round about where there is room. */
const SPOT: Partial<Record<Cat, [number, number]>> = { tops: [205, 150], skirts: [205, 292], pants: [205, 318], dresses: [205, 226], coats: [78, 252], shoes: [330, 424], hair: [78, 74] };
const SMALL: [number, number][] = [[335, 60], [336, 142], [336, 222], [335, 312], [66, 400], [160, 440], [250, 52], [150, 52], [72, 160], [272, 380], [140, 380], [300, 262]];
const single = (c: Cat) => !(c === 'jewels' || c === 'extras' || c === 'beauty');
/** What a new piece takes the place of: another one of its kind; a dress stands for top and skirt or pants. */
const replaces = (a: Cat, b: Cat) => (single(a) && a === b) || (a === 'skirts' && b === 'pants') || (a === 'pants' && b === 'skirts')
  || (a === 'dresses' && (b === 'tops' || b === 'skirts' || b === 'pants')) || (b === 'dresses' && (a === 'tops' || a === 'skirts' || a === 'pants'));
/** Lays a piece on the board. Null when the board is full. */
export function lay(look: Look, id: string): Look | null {
  const p = pieceOf(id); if (!p) return null;
  const old = look.items.find((i) => pieceOf(i.k)!.cat === p.cat && single(p.cat));
  const items = look.items.filter((i) => !replaces(p.cat, pieceOf(i.k)!.cat));
  if (items.length >= MAX_ITEMS) return null;
  let at: [number, number] = SPOT[p.cat] ?? [200, 240];
  if (old) at = [old.x, old.y];
  else if (!SPOT[p.cat]) {
    const free = (s: [number, number]) => Math.min(999, ...items.map((i) => Math.hypot(i.x - s[0], i.y - s[1])));
    at = SMALL.find((s) => free(s) > 52) ?? SMALL.reduce((a, b) => (free(b) > free(a) ? b : a));
  }
  const it: Item = { k: id, x: at[0], y: at[1], s: 1, r: 0, c: p.c, p: p.p, f: false };
  // Coats and hair lie under the rest, so that a small thing is never lost below them.
  return { board: look.board, items: p.cat === 'coats' || p.cat === 'hair' ? [it, ...items] : [...items, it] };
}

export interface Verdict { theme: number; whole: number; colours: number; quick: number; sum: number; stars: number; says: string[] }
export const FIT = 50, WHOLE = 30, COLOUR = 20, QUICK = 15;
/** Points a whole show can bring at most (the hall of fame and the challenge take no more). */
export const SHOW_MAX = ROUNDS * (FIT + WHOLE + COLOUR + QUICK);
/** What the jury says. The same look for the same theme always gets the same answer; there is no luck in it. */
export function judge(t: Theme, look: Look, left = 0): Verdict {
  const on = look.items.map((i) => ({ i, p: pieceOf(i.k)! })), n = on.length, says: string[] = [];
  const has = (...c: Cat[]) => on.some((x) => c.includes(x.p.cat));
  const inColours = (x: Item) => !!t.colours?.includes(COLOURS[x.c].id);
  // Every colour that is not a neutral one, by family.
  const fams = new Set(on.map((x) => COLOURS[x.i.c].fam).filter(Boolean));

  let fit = 0;
  const bad = on.filter((x) => t.avoid.some((a) => x.p.tags.includes(a)) && !t.want.some((a) => x.p.tags.includes(a)));
  if (t.rainbow) fit = Math.min(1, fams.size / 6) * Math.min(1, n / 6);
  else if (t.only) fit = n ? Math.max(0, Math.min(1, (on.filter((x) => inColours(x.i)).length / n - 0.3) / 0.6)) * Math.min(1, n / 6) : 0;
  else fit = Math.min(1, (on.filter((x) => t.want.some((a) => x.p.tags.includes(a))).length + (BOARDS[look.board].tags.some((a) => t.want.includes(a)) ? 1 : 0)) / 6);
  const theme = Math.max(0, Math.round(fit * FIT) - (n ? bad.length * 6 : 0));

  const top = has('tops', 'dresses'), low = has('skirts', 'pants', 'dresses');
  const small = (['bags', 'jewels', 'extras', 'hair', 'beauty'] as Cat[]).filter((c) => has(c)).length;
  const whole = (top ? 7 : 0) + (low ? 7 : 0) + (has('shoes') ? 8 : 0) + Math.min(2, small) * 4;

  let colours = 0;
  const few = !!t.colours && !t.only && on.filter((x) => inColours(x.i)).length < 2;
  if (n >= 3) {
    colours = t.rainbow ? (fams.size >= 5 ? 20 : fams.size * 3) : fams.size <= 3 ? 20 : fams.size === 4 ? 14 : fams.size === 5 ? 8 : 3;
    if (few) colours = Math.max(0, colours - 6);
  }

  // Praise first, then what was missing: the two things that cost most.
  if (!n) says.push('The board is empty. Next time!');
  else {
    if (theme >= 45) says.push('The theme is spot on.'); else if (theme >= 30) says.push('We can feel the theme.');
    if (whole === WHOLE) says.push('A complete outfit.');
    if (colours === COLOUR) says.push(t.rainbow ? 'What a rainbow!' : 'The colours go together beautifully.');
    const want: [number, string][] = [];
    if (bad.length) want.push([bad.length * 6, `${bad[0].p.name}: not for this theme.`]);
    if (theme + bad.length * 6 < 45) want.push([45 - theme, t.rainbow ? 'More different colours would help.' : t.only ? 'More pieces in the colours of the theme would help.' : 'More things that suit the theme would help.']);
    if (!top || !low) want.push([!top && !low ? 14 : 7, !top && !low ? 'Clothes are missing: a dress, or a top with a skirt or pants.' : !top ? 'A top is missing.' : 'A skirt or pants are missing.']);
    if (!has('shoes')) want.push([8, 'Nobody goes barefoot: shoes are missing.']);
    if (small < 2) want.push([(2 - small) * 4, 'A bag, a jewel, a hat or hair would finish it.']);
    if (n >= 3 && !t.rainbow && fams.size > 3) want.push([COLOUR - colours, `${fams.size} colours are a lot. Up to three go together, and white, grey, black, cream, silver and gold always fit.`]);
    if (few && n >= 3) want.push([6, 'Two pieces in the colours of the theme were hoped for.']);
    says.push(...want.sort((a, b) => b[0] - a[0]).slice(0, 2).map((w) => w[1]));
  }
  const base = theme + whole + colours;
  // Being quick counts only for an outfit worth looking at.
  const quick = base >= 60 ? Math.min(QUICK, Math.floor(Math.max(0, left) / 8)) : 0;
  return { theme, whole, colours, quick, sum: base + quick, stars: !n ? 0 : base >= 90 ? 5 : base >= 75 ? 4 : base >= 55 ? 3 : base >= 35 ? 2 : 1, says };
}

/** A show: its themes, how far it is, and what the rounds brought. */
export interface Show { themes: number[]; round: number; left: number; pts: number[]; look: Look; phase: 'card' | 'dress' | 'judged'; hung: Look[] }
/** `rnd` is seeded in a challenge, so that everybody gets the same three themes. A colour theme comes at most once. */
export function newShow(rnd: () => number): Show {
  const out: number[] = [], shut = (t: Theme) => !!t.only || !!t.rainbow;
  while (out.length < ROUNDS) {
    const k = Math.min(THEMES.length - 1, Math.floor(rnd() * THEMES.length));
    if (out.includes(k) || (shut(THEMES[k]) && out.some((o) => shut(THEMES[o])))) continue;
    out.push(k);
  }
  return { themes: out, round: 0, left: SECS, pts: [], look: emptyLook(), phase: 'card', hung: [] };
}
export const showSum = (s: Show) => s.pts.reduce((a, b) => a + b, 0);
export const showFor = (seed: string) => newShow(seeded(seed).rnd);

// ---- kept on this device (and the same on the person's other devices, lib/tools/kept.ts) ----
/** A kept outfit of the lookbook. */
export interface Kept { look: Look; name: string; stars: number; at: number }
/** `gone`: when the outfits were kept that were taken out again, so that another device does not bring them back (lib/tools/kept.ts). */
export interface FashionState { best: number; book: Kept[]; gone: number[]; free: Look; show: Show | null }
export const BOOK_MAX = 40;
/** What a lookbook joined from two devices may hold (PAGES_MAX of lib/tools/kept.ts): nothing is lost, and new ones wait until it is under BOOK_MAX. */
export const BOOK_JOINED = 80;
const KEY = 'fashion';
const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
const int = (v: unknown, lo: number, hi: number): number | undefined => (Number.isInteger(v) ? num(v, lo, hi) : undefined);
/** Reads an outfit from outside (another device, an older version): what is not one of ours is left out. */
export function lookFrom(x: unknown): Look {
  const o = x as { board?: unknown; items?: unknown } | null, out = emptyLook();
  if (!o || typeof o !== 'object') return out;
  out.board = int(o.board, 0, BOARDS.length - 1) ?? 0;
  if (Array.isArray(o.items)) for (const q of o.items.slice(0, MAX_ITEMS)) {
    const i = q as Record<string, unknown> | null;
    if (!i || typeof i !== 'object' || typeof i.k !== 'string' || !pieceOf(i.k)) continue;
    const px = num(i.x, 0, W), py = num(i.y, 0, H), s = num(i.s, S_MIN, S_MAX), r = num(i.r, -360, 360), c = int(i.c, 0, COLOURS.length - 1), p = int(i.p, 0, PATTERNS.length - 1);
    if (px === undefined || py === undefined || s === undefined || r === undefined || c === undefined || p === undefined) continue;
    out.items.push({ k: i.k, x: px, y: py, s, r, c, p, f: i.f === true });
  }
  return out;
}
export function showFrom(x: unknown): Show | null {
  const s = x as Record<string, unknown> | null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.themes) || s.themes.length !== ROUNDS || !Array.isArray(s.pts)) return null;
  const themes = s.themes.map((t) => int(t, 0, THEMES.length - 1)), round = int(s.round, 0, ROUNDS - 1), left = int(s.left, 0, SECS);
  const pts = s.pts.map((p) => int(p, 0, SHOW_MAX / ROUNDS));
  if (themes.some((t) => t === undefined) || new Set(themes).size !== ROUNDS || pts.some((p) => p === undefined) || round === undefined || left === undefined) return null;
  const phase = s.phase === 'card' || s.phase === 'dress' || s.phase === 'judged' ? s.phase : undefined;
  if (!phase || pts.length !== round + (phase === 'judged' ? 1 : 0)) return null;
  const hung = Array.isArray(s.hung) ? s.hung.slice(0, ROUNDS).map(lookFrom) : [];
  if (hung.length !== pts.length) return null;
  return { themes: themes as number[], round, left, pts: pts as number[], look: lookFrom(s.look), phase, hung };
}
export async function loadFashion(): Promise<FashionState> {
  const k = await secureGet<Record<string, unknown>>(KEY).catch(() => undefined), o = k && typeof k === 'object' ? k : {};
  const book: Kept[] = [];
  if (Array.isArray(o.book)) for (const q of o.book.slice(0, BOOK_JOINED)) {
    const b = q as Record<string, unknown> | null;
    if (!b || typeof b !== 'object') continue;
    const look = lookFrom(b.look);
    if (look.items.length) book.push({ look, name: typeof b.name === 'string' ? b.name.slice(0, 60) : 'My outfit', stars: int(b.stars, 0, 5) ?? 0, at: num(b.at, 0, 1e14) ?? 0 });
  }
  return { best: int(o.best, 0, SHOW_MAX) ?? 0, book, gone: Array.isArray(o.gone) ? o.gone.slice(0, 200).map((t) => num(t, 0, 1e14) ?? 0).filter(Boolean) : [], free: lookFrom(o.free), show: showFrom(o.show) };
}
/** Written with what came from another device while the window was open: its outfits join the lookbook, and what was taken out there goes. */
export async function saveFashion(s: FashionState): Promise<void> {
  const k = await loadFashion();
  s.gone = [...new Set([...s.gone, ...k.gone])].slice(0, 200); s.best = Math.max(s.best, k.best);
  const all = s.book.filter((b) => !s.gone.includes(b.at));
  for (const b of k.book) if (!s.gone.includes(b.at) && !all.some((x) => x.at === b.at)) all.push(b);
  s.book = all.sort((a, b) => b.at - a.at).slice(0, BOOK_JOINED);
  await secureSet(KEY, s);
}
