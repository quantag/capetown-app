// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { find, fold, knows, ready, spelled, words as wordsOf, type Food } from './find';
import { guess } from './parse';
import type { Line } from './scan';

/**
 * What a receipt says was bought: from the lines read off its photo (./read.ts) to foods of the table with amounts.
 *
 * A receipt is a list of names with a price on the right, between a head (the shop, the date) and the total. Prices
 * are used only to tell what is an item; they are not kept. Below an item may stand what belongs to it: a line
 * "2 x 1,29", the parts of a menu, or a wish ("ohne Zwiebeln"). Tills shorten names and add their own marks, so
 * finding the food is more forgiving here than for typed text, and the person checks the list before it is added.
 *
 * Understood are receipts in German, English, Russian and Ukrainian, and the words for a total in some more languages.
 */
export interface Item {
  /** The name as it stands on the receipt. */
  text: string;
  count: number;
  food: Food | null;
  /** The weight of all of them together, in grams. */
  grams: number;
}
export interface Receipt {
  items: Item[];
  /** A shop where one buys for the days to come, not a meal: then nothing is taken as eaten by itself. */
  shop: boolean;
  /** When it was printed, in ms, if it says so. `timed`: with the hour. */
  at?: number; timed?: boolean;
}

/** The lines put into rows as they stand side by side, from the top. A photo is never quite straight, and paper bends. */
export function rowsOf(lines: Line[]): string[] {
  if (!lines.length) return [];
  const middle = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];
  // The slope of the long lines counts: a short one has no clear direction.
  const long = [...lines].sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0)).slice(0, Math.max(3, lines.length >> 1));
  const slope = middle(long.map((l) => (l.y1 - l.y0) / Math.max(1, l.x1 - l.x0)));
  const rows: Line[][] = [];
  for (const l of [...lines].sort((a, b) => a.x0 - b.x0)) {
    let best: Line[] | undefined, off = Infinity;
    for (const r of rows) {
      const last = r[r.length - 1];
      if (l.x0 < last.x1 - last.h) continue;
      const d = Math.abs(l.y0 - (last.y1 + (l.x0 - last.x1) * slope)) / Math.min(l.h, last.h);
      if (d < off) { off = d; best = r; }
    }
    if (best && off < 0.6) best.push(l); else rows.push([l]);
  }
  const height = (r: Line[]) => r[0].y0 - r[0].x0 * slope;
  return rows.sort((a, b) => height(a) - height(b)).map((r) => r.map((l) => l.text).join('  '));
}

const L = '\\p{L}';
/** A whole word of any alphabet: \b knows only Latin letters. */
const word = (list: string) => new RegExp(`(?<!${L})(?:${list})(?!${L})`, 'iu');
const PRICE = /(?<![\d.,:])-?\d{1,5}\s?[.,]\s?[\dOoC]{2}(?!\s?%)(?=\s*(?:€|EUR|USD|UAH|грн\.?|₴|\$|£|₽|руб\.?|zł|PLN)?\s*[*A-ZА-Я]{0,2}\d?\s*$)/iu;
const TOTAL = word('total|summe|gesamt|gesamtbetrag|gesamtsumme|endsumme|zwischensumme|zu zahlen|betrag|subtotal|sub-total|sum|suma|razem|сума|суми|всього|усього|разом|до сплати|итого|итог|всего|к оплате|totale|importe|montant|à payer|celkem|toplam|totaal');
const NO_ITEM = word('mwst|ust|ustid|ustidnr|steuer|netto|brutto|vat|tax|пдв|ндс|tva|iva|ptu|bar|bargeld|barzahlung|gegeben|kartenzahlung|girocard|ec-karte|karte|visa|mastercard|maestro|card|cash|change|rückgeld|rückgabe|rabatt|preisvorteil|discount|coupon|gutschein|знижка|скидка|готівка|решта|сдача|trinkgeld|tip|service charge|serviceentgelt|liefergebühr|lieferkosten|delivery|доставка|payback|datum|uhrzeit|tisch|table|rechnung|bon-?nr|beleg|kasse|bediener|filiale|tel|telefon|чек');
/** Bought, but not to eat. */
const NO_FOOD = new RegExp(`(?:pfand|leergut|einweg|mehrweg|tragetasche|tasche|t[üu]te|papiert|serviette|toilet|küchenrolle|waschm|spülm|shampoo|zahnpasta|batterie|zigarett|m[üu]llbeutel|пакет|серветк|салфет|shopping bag|carrier bag|paper bag|deposit)`, 'iu');
const HEAD = word('artikel|bezeichnung|description|item|items|qty|menge|anz|наименование|назва');
const WISH = new RegExp(`^\\s*(?:[-+]|(?:ohne|no|without|extra|mit extra|без|kein|keine|nur)(?!${L}))`, 'iu');
/** A meal whose parts stand below it. */
const MENU = word(`mc\\s?men[üu]|men[üu]|meal|combo|spar-?men[üu]|frühstücksmenü|меню|комбо`);
const TIMES = new RegExp(`^\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:(stk|stck|st|pcs|шт)\\.?|(kg|кг))?\\s*[x×х*à@]\\s*(?=[\\d€])`, 'iu');
const num = (s: string) => +s.replace(',', '.');
const hasLetters = (s: string) => /\p{L}{2}/u.test(s);

/** The date and the hour on a receipt; the day first, as nearly everywhere. */
export function printedAt(rows: string[]): { at: number; timed: boolean } | null {
  for (const r of rows) {
    const m = /(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](20\d\d|\d\d)(?!\d)/.exec(r), iso = /(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/.exec(r);
    if (!m && !iso) continue;
    let [d, mo, y] = iso ? [+iso[3], +iso[2], +iso[1]] : [+m![1], +m![2], +m![3]];
    if (y < 100) y += 2000;
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    const day = new Date(y, mo - 1, d, 12);
    if (day.getMonth() !== mo - 1 || day.getDate() !== d) continue;
    const rest = r.replace((iso ?? m)![0], ' '), clock = /(?<![\d.,])([01]?\d|2[0-3])[:.]([0-5]\d)(?:[:.][0-5]\d)?(?![\d.,])/;
    const t = clock.exec(rest) ?? rows.map((x) => /(?<![\d.,:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?!\d)/.exec(x)).find(Boolean);
    if (t) day.setHours(+t[1], +t[2]);
    return { at: day.getTime(), timed: !!t };
  }
  return null;
}

const LONG_AGO = 60 * 86_400_000;
/**
 * When what is on a receipt was eaten: at the hour it was printed, for a meal of the last weeks. A shop's receipt
 * says nothing about that, and a date long ago or still to come was misread or is no news: undefined, so it is now.
 */
export const eatenAt = (r: Pick<Receipt, 'shop' | 'at' | 'timed'>, now: number): number | undefined =>
  (!r.shop && r.at && r.timed && r.at <= now + 3_600_000 && r.at > now - LONG_AGO ? Math.min(r.at, now) : undefined);

/** Sizes are said on their own by a till: "Cappuccino Regular", "Pommes mittel", "Cola 0,4". */
const SIZES: [RegExp, RegExp][] = [
  [word('mini'), /\bmini/i],
  [word('klein|kleine|kleiner|kleines|kl|small|regular|мала|малий|маленьк\\p{L}*'), /\b(small|regular)\b/i],
  [word('mittel|mittlere|medium|med|mid|середн\\p{L}*|средн\\p{L}*'), /\bmedium\b/i],
  [word('groß|große|großer|großes|gross|grosse|gr|large|grande|велик\\p{L}*|больш\\p{L}*'), /\blarge\b/i],
];
const MARKS = word('bio|frisch|fresh|xxl|xl|stk|stck|st|pck|pkg|pack|packung|btl|fl|dose|ds|glas|vom fass|hausgemacht|aktion|neu|original|classic|natur');

const menus = new WeakMap<Food[], Map<string, Food[]>>();
/** The items of a chain; the same list each time, because the search keeps what it knows by list. */
function menuOf(table: Food[], chain: string): Food[] {
  let m = menus.get(table);
  if (!m) menus.set(table, m = new Map());
  return m.get(chain) ?? m.set(chain, table.filter((f) => f.chain === chain)).get(chain)!;
}
/** Is the food this thing itself, and does it not only have the word somewhere in its name ("cheese, farmer's")? */
const isIt = (food: Food, one: string): boolean => { const q = wordsOf(one), f = ready(food); return q.some((w) => f.head!.includes(w) || (f.next!.includes(w) && f.head!.length === 1)); };

/**
 * The food behind a till's name. First the name as it is; then without the words that mean nothing here (brands,
 * marks), a long German word by its end ("Kirschsaft" is a juice); then its last word alone, which in most
 * languages of tills is what it is.
 */
export function foodFor(table: Food[], name: string, chain?: string): { food: Food; count: number; grams: number } | null {
  let text = name.replace(/["\u201e\u201c\u201d*#=_|]+/g, ' ').replace(/^\s*\d{3,}\s+/, '').replace(/(\d+)\s?er\b/gi, '$1 ').replace(/\d+(?:[.,]\d+)?\s?%/g, ' ');
  // An amount after the name goes before it: "Cola 0,4l", "Joghurt 150g", "Pils 0,5".
  let amount = '';
  text = text.replace(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s?(ml|cl|l|g|kg|мл|л|г|кг)(?!\p{L})\.?/iu, (_, n, u) => { amount = `${n.replace(',', '.')} ${u} `; return ' '; });
  if (!amount) text = text.replace(/(?<![\d.,])(0[.,]\d{1,2})(?![\d.,])/, (_, n) => { amount = `${n.replace(',', '.')} l `; return ' '; });
  const size = SIZES.find(([re]) => re.test(text));
  const plainer = (t: string) => { let s = t; for (const [re] of SIZES) s = s.replace(new RegExp(re.source, 'giu'), ' '); return s.replace(new RegExp(MARKS.source, 'giu'), ' ').replace(/\s+/g, ' ').trim(); };
  const lead = /^\s*(\d{1,2})\s*[x×х]?\s+(?=\p{L})/iu.exec(text), count = lead ? `${lead[1]} ` : '';
  const bare = plainer(lead ? text.slice(lead[0].length) : text);
  if (!hasLetters(bare)) return null;

  const words = bare.split(/[^\p{L}\p{N}'\u2019]+/u).filter((w) => /\p{L}{2}/u.test(w));
  const meant: string[] = [];
  for (const w of words) {
    if (knows(table, w)) { meant.push(w); continue; }
    const f = fold(w);
    let end = '';
    for (let n = f.length - 2; n >= 4 && !end; n--) if (knows(table, f.slice(-n))) end = f.slice(-n);
    // The first part says more, if it is a word too: "Apfelschorle" keeps its apple.
    const start = end ? f.slice(0, -end.length).replace(/(?:en|er|n|s)$/, '') : '';
    if (end) meant.push(...(start.length >= 4 && knows(table, start) ? [start, end] : [end])); else { const s = spelled(table, w, false, true); if (s !== fold(w)) meant.push(s); }
  }
  const menu = chain ? menuOf(table, chain) : [];
  const all = meant.join(' '), tries: [Food[], string, boolean][] = [[menu, bare, false], [menu, all, false], [table, bare, false], [table, all, false], [table, meant[meant.length - 1] ?? '', true], [table, meant[0] ?? '', true]];
  for (const [among, t, alone] of tries) {
    const food = among.length && t ? find(among, t, 1, false, true)[0] : undefined;
    if (!food || (alone && !isIt(food, t))) continue;
    // The usual weight of so much of it is reckoned as for typed text; a size that was printed is a portion of its own.
    const sized = size && !amount && food.portions.find(([p]) => size[1].test(p)), wanted = food.drink || !/^\d+(?:\.\d+)? (?:ml|cl|l|мл|л) $/i.test(amount) ? amount : '';
    if (sized) return { food, count: count ? +count : 1, grams: sized[1] * (count ? +count : 1) };
    const g = guess([food], `${wanted || count}${t}`)[0];
    return { food, count: 1, grams: g?.food ? g.grams * (wanted && count ? +count : 1) : food.usual };
  }
  return null;
}

const LATIN = 'ABCEHIKMOPTXYaceiopxy', TWINS = 'АВСЕНІКМОРТХУасеіорху';
/** On a Cyrillic receipt a word of letters that look alike in both alphabets may be read as Latin ones: "СУМА" as "CYMA". */
function twins(rows: string[]): string[] {
  const all = rows.join(''), cyrillic = all.match(/[\u0400-\u04ff]/g)?.length ?? 0, latin = all.match(/[a-z]/gi)?.length ?? 0;
  if (cyrillic <= latin) return rows;
  return rows.map((r) => r.replace(/\p{L}{2,}/gu, (w) => { const to = [...w].map((c) => (/[\u0400-\u04ff]/.test(c) ? c : TWINS[LATIN.indexOf(c)])); return to.every(Boolean) ? to.join('') : w; }));
}

/** The chain whose till printed this, as far as its receipts can be told. */
export function chainOf(rows: string[]): string | undefined {
  const all = rows.join('\n');
  // A photo often leaves out the head of the receipt: McDonald's also numbers its orders and tills in one line.
  return /mc\s?donald|mcdonalds|\bMc(?:Men[uü]|Flurry|Chicken|Nuggets|Rib|Wrap|Muffin|Café|Double)|big\s?mac/i.test(all) || /[#H]?\s?[O0D]RD\.?\s*\d+.*KS\.?\s*\d+/i.test(all) ? "McDonald's" : undefined;
}

/** Reads a receipt. Null: this is none. */
export function receiptOf(table: Food[], lines: Line[]): Receipt | null {
  // No till prints rows this long: a page of dense text would only cost time.
  // Joining the spaces is also what keeps the expressions below fast (the one that cuts prices off a name most of all): leave it in.
  const rows = twins(rowsOf(lines).map((r) => r.replace(/\s+/g, ' ')).filter((r) => r.length <= 120)), chain = chainOf(rows), printed = printedAt(rows);
  interface Raw { text: string; count: number; priced: boolean; menu?: boolean; sub?: boolean; weighed?: boolean }
  const raw: Raw[] = [];
  // Some tills print "2 x 45.90" above the name, most below it. The first one tells which this is.
  let pending = '', before: { n: number; kg: boolean } | null = null, above = false, started = false, prices = 0, ended = false, bottles = false;
  const put = (text: string, priced: boolean, count = 1, weighed = false) => { raw.push({ text, count, priced, menu: MENU.test(text), weighed }); };
  for (const row of rows) {
    const m = PRICE.exec(row), body = (m ? row.slice(0, m.index) : row).trim();
    if (TOTAL.test(row) && !raw.length && !m) { started = true; continue; }
    if (HEAD.test(row) && !m) { started = true; continue; }
    if (TOTAL.test(body) && m) { prices++; if (raw.length) { ended = true; break; } continue; }
    const times = TIMES.exec(row);
    if (times && !/\p{L}{3}/u.test(row.slice(times[0].length).replace(/eur|грн|руб|stk|pln/gi, ''))) {
      const n = num(times[1]), kg = !!times[3] || !Number.isInteger(n);
      if (m) prices++;
      const last = raw[raw.length - 1];
      if (!last && !pending) above = true;
      if (above) before = { n, kg };
      else if (pending) { put(pending, true, kg ? 1 : n, kg); pending = ''; started = true; }
      else if (last) { if (kg) last.weighed = true; else if (last.count === 1) last.count = n; }
      continue;
    }
    if (m) {
      prices++;
      if (NO_ITEM.test(body)) { if (raw.length && !NO_FOOD.test(body)) pending = ''; continue; }
      if (NO_FOOD.test(body)) { bottles = true; pending = ''; started = true; continue; }
      // A price for one stands before the price for all, and the till may mark an offer ("1P").
      const name = body.replace(/(?:\s+\d?P|\s+[à@]|\s+[x×х*]?\s*-?\d{1,4}[.,]\d{2}(?:\s*(?:€|EUR))?|\s+[x×х]\s*\d+)+\s*$/iu, '').trim();
      if (hasLetters(name)) { put(name, true, before?.n && !before.kg ? before.n : 1, before?.kg); started = true; } else if (pending) put(pending, true);
      pending = ''; before = null;
      continue;
    }
    if (!hasLetters(body) || WISH.test(body) || NO_ITEM.test(body)) { pending = ''; continue; }
    // No price: a part of a menu or something that comes with an item, if it is counted; or a name whose price stands in the next row.
    if (started && raw.length && /^\s*\d{1,2}\s*[x×х]?\s+\d*\s*\p{L}{2}/iu.test(body)) { raw.push({ text: body, count: 1, priced: false, sub: true }); pending = ''; } else pending = body;
  }
  if (!raw.length || (prices < 2 && !(ended && prices))) return null;
  // Menus stand for their parts when the parts are named.
  const kept = raw.filter((r, i) => !(r.menu && raw[i + 1]?.sub));
  const items: Item[] = [];
  for (const r of kept) {
    // "1 6 Mini Pancakes": one time six of them. The first number is the till's.
    const two = /^\s*(\d{1,2})\s*[x×х]?\s+(\d{1,2}\s*[x×х]?\s*\p{L}.*)$/iu.exec(r.text), one = /^\s*(\d{1,2})\s*[x×х]?\s+(\p{L}.*)$/iu.exec(r.text);
    const count = r.count * (two ? +two[1] : 1), text = (two ? two[2] : r.text).replace(/\s+/g, ' ').trim();
    const got = foodFor(table, text.slice(0, 60), chain);
    items.push({ text: (two ? two[2] : one ? one[2] : r.text).replace(/\s+/g, ' ').trim(), count: count * (one && !two ? +one[1] : 1), food: got?.food ?? null, grams: got ? got.grams * count : 0 });
  }
  const shop = !chain && (kept.some((r) => r.weighed) || bottles || items.length > 10);
  // From a shop one eats a usual amount of a thing, not all that was bought of it.
  if (shop) for (const i of items) if (i.food) i.grams = i.food.usual;
  return { items, shop, ...(printed ? { at: printed.at, timed: printed.timed } : {}) };
}
