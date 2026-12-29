// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Slides: the checks on a presentation from outside, presentation files written and read back, a file from another
// program, hostile ones, and the moving of things on a slide, without a browser.
// Run: npx tsx apps/web/test/slides.test.ts   (from apps/server, where tsx is)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { between, ends, lined, resized, reshaped, snap, spread, stacked } from '../src/lib/slides/arrange';
import { LAYOUTS, SLIDES_MAX, THEME_IDS, W, blank, deckFrom, forOthers, hasOwn, isEmpty, newSlide, para, plain, relay, slideName, type Box, type Deck, type Item, type Line, type Pic } from '../src/lib/slides/model';
import { fromPptx } from '../src/lib/slides/pptxRead';
import { toPptx } from '../src/lib/slides/pptxWrite';
import { aligned, flag, inColour, linked, listed, lookOf, onAll } from '../src/lib/slides/text';
import { dress, palette } from '../src/lib/slides/themes';

let failed = 0;
const sorted = (v: any): any => (Array.isArray(v) ? (v[0]?.type && v[0]?.text === undefined && !v[0]?.content ? [...v].sort((a, b) => (a.type < b.type ? -1 : 1)) : v).map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : typeof v === 'number' ? Math.round(v * 10) / 10 : v);
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(sorted(got)), w = JSON.stringify(sorted(want)), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g?.slice(0, 900)}, want ${w?.slice(0, 900)}`}`); };
const here = dirname(fileURLToPath(import.meta.url)), PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const box = (i: Item) => i as Box, bare = (l: Item[]) => l.map(({ id, ...r }) => r);

// ---------- from outside ----------
const wild = deckFrom({
  id: 'w', name: '  A\n name ', at: 'now', h: 1e9, theme: 'evil', own: { bg: 'url(x)' }, pics: { a: PNG, b: 'https://example.org/x.png', c: 'data:image/svg+xml;base64,AAAA', __proto__: PNG, 'x"y': PNG },
  slides: [{ id: '"><script>', lay: 'constructor', bg: 'red;x', back: 7, notes: 'n\u0000o', items: [
    { k: 'pic', id: 'p', pic: 'a', alt: 5, x: 'no', y: Infinity, w: -5, h: 10 }, { k: 'pic', pic: 'b' }, { k: 'pic', pic: 'toString' }, { k: 'frame', src: 'x' }, null,
    { k: 'box', id: 'p', shape: 'path', path: 'M0 0 L1 1"/><script>', fill: 'javascript:x', color: 'a1', pt: 1e9, font: 'Evil', text: [{ type: 'paragraph', attrs: { align: 'x', list: 'y', lvl: 99 }, content: [{ type: 'text', text: 'Hi', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'color', attrs: { c: 'a2' } }, { type: 'script' }] }, { type: 'image' }] }] },
    { k: 'line', line: 'fg', lw: 1e9, dash: 'yes', to: true }] }, 'x'],
})!;
is('name, size and theme are brought in order', [wild.name, wild.h, wild.theme, wild.own ?? null, Object.keys(wild.pics)], ['A name', 2600, 'white', null, ['a']]);
is('only known things stay on a slide', wild.slides[0].items.map((i) => i.k), ['pic', 'box', 'line']);
is('no slide or thing has a name that is markup, none twice', [/^[\w-]+$/.test(wild.slides[0].id), new Set(wild.slides[0].items.map((i) => i.id)).size, wild.slides[0].lay, wild.slides[0].bg ?? null, wild.slides[0].back ?? null, wild.slides[0].notes], [true, 3, 'blank', null, null, 'no']);
const wb = box(wild.slides[0].items[1]);
is('a box keeps only what a box can have', [wb.shape, wb.path ?? null, wb.fill ?? null, wb.color, wb.pt <= 400, wb.font ?? null, wb.text], ['rect', null, null, 'a1', true, null, [{ type: 'paragraph', attrs: { align: null, list: null, lvl: 4 }, content: [{ type: 'text', text: 'Hi', marks: [{ type: 'color', attrs: { c: 'a2' } }] }] }]]);
is('what is no presentation is none', [deckFrom(null), deckFrom({ id: 'x' }), deckFrom({ id: 5, slides: [] })], [null, null, null]);
is('there is always a slide, and never too many', [deckFrom({ id: 'x', slides: [] })!.slides.length, deckFrom({ id: 'x', slides: Array(900).fill({}) })!.slides.length], [1, SLIDES_MAX]);

// ---------- layouts ----------
for (const l of LAYOUTS) { const s = newSlide(l, 720); is(`layout ${l}: its places are on the slide and empty`, s.items.every((i) => i.x >= 0 && i.x + i.w <= W && i.y >= 0 && i.y + i.h <= 720 && isEmpty(box(i).text)), true); }
const full = newSlide('text', 720); box(full.items[0]).text = [para('Head')]; box(full.items[1]).text = [para('One', 'bullet'), para('Two', 'bullet')];
const two = relay(full, 'two', 720), back = relay(two, 'text', 720);
is('another layout keeps what is written', [slideName(two), plain(box(two.items[1]).text), two.items.length], ['Head', 'One\nTwo', 3]);
is('and gives it back', [slideName(back), plain(box(back.items[1]).text), back.items.length], ['Head', 'One\nTwo', 2]);
is('no text is lost in a layout with no place for it', relay(full, 'blank', 720).items.map((i) => plain(box(i).text)), ['Head', 'One\nTwo']);

// ---------- a file and back ----------
const all: Deck = { ...blank('Round & <trip>'), theme: 'green', pics: { p1: PNG } };
all.slides = LAYOUTS.map((l) => { const s = newSlide(l, 720); s.items.forEach((i, n) => { if (box(i).role !== 'pic') box(i).text = [para(`${l} ${n}`, box(i).role === 'body' ? 'bullet' : null)]; }); return s; });
all.slides[1].notes = 'Say hello\nand smile'; all.slides[2].hidden = true; all.slides[6].bg = '#123456';
all.slides[7].items = [
  { k: 'box', id: 's1', shape: 'star', x: 100, y: 100, w: 200, h: 180, rot: 30, fill: 'a2', op: 0.5, line: '#ff0000', lw: 3, text: [{ ...para('In a star'), attrs: { align: 'center', list: null, lvl: 0 } }], v: 'middle', pt: 20, color: 'bg' },
  { k: 'box', id: 't1', shape: 'none', x: 400, y: 100, w: 500, h: 90, text: [{ type: 'paragraph', attrs: { align: null, list: 'number', lvl: 1 }, content: [{ type: 'text', text: 'a & b ', marks: [{ type: 'strong' }, { type: 'em' }] }, { type: 'text', text: 'link', marks: [{ type: 'link', attrs: { href: 'https://example.org/?a=1&b=2' } }] }, { type: 'hard_break' }, { type: 'text', text: 'big', marks: [{ type: 'size', attrs: { pt: 40 } }, { type: 'color', attrs: { c: 'a3' } }] }] }], pt: 18 },
  { k: 'pic', id: 'i1', pic: 'p1', alt: 'A "blue" dot', x: 50, y: 400, w: 200, h: 100, fh: true },
  { k: 'line', id: 'l1', x: 600, y: 500, w: 300, h: 100, fv: true, line: 'fg', lw: 4, to: true, dash: true },
];
const bytes = toPptx(all), got = fromPptx(bytes);
is('nothing is lost in our own file', [[...got.lost], got.deck.slides.length, got.deck.theme, got.deck.own ?? null], [[], 8, 'green', null]);
is('layouts, notes, hidden and background', got.deck.slides.map((s) => [s.lay, s.notes ?? '', s.hidden ?? false, s.bg ?? '']), all.slides.map((s) => [s.lay, s.notes ?? '', s.hidden ?? false, s.bg ?? '']));
for (const n of [0, 1, 2, 3, 4, 5, 6]) is(`slide ${n + 1} is the same`, bare(got.deck.slides[n].items), bare(all.slides[n].items.filter((i) => !(i.k === 'box' && isEmpty(i.text)))));
const last = got.deck.slides[7].items;
is('a shape with text', bare([last[0]]), bare([all.slides[7].items[0]]));
is('text with looks', box(last[1]).text, box(all.slides[7].items[1]).text);
is('a picture', [(last[2] as Pic).alt, last[2].fh, last[2].w, got.deck.pics[(last[2] as Pic).pic]], ['A "blue" dot', true, 200, PNG]);
is('a line', bare([last[3]]), bare([all.slides[7].items[3]]));

const given = forOthers(all), sent = fromPptx(toPptx(given)).deck;
is('what goes to others has no notes and no slide that is left out', [hasOwn(all), hasOwn(given), sent.slides.length, JSON.stringify(sent).includes('Say hello')], [true, false, 7, false]);
is('all left out: all are given', forOthers({ ...all, slides: all.slides.map((s) => ({ ...s, hidden: true as const })) }).slides.length, 8);

// ---------- a file from another program ----------
const other = fromPptx(new Uint8Array(readFileSync(join(here, 'fixtures', 'deck.pptx')))), o = other.deck.slides;
is('its slides, titles and notes', [o.length, o.map(slideName), o[1].notes, other.deck.h], [3, ['Harbour walk', 'Stops', 'Things'], 'Bring the map', 960]);
const body = o[1].items.map(box).find((b) => b.role === 'body')!;
is('its list has levels', body.text.map((p) => [p.attrs.list, p.attrs.lvl, (p.content ?? []).map((c) => c.text).join('')]), [['bullet', 0, 'Lighthouse'], ['bullet', 1, 'with the keeper'], ['bullet', 0, 'Bold red link']]);
is('its looks', [body.text.map((p) => p.content![0].marks?.find((m) => m.type === 'size')?.attrs?.pt ?? body.pt), body.text[2].content![0].marks!.map((m) => m.type).sort(), body.text[2].content![1].marks!.find((m) => m.type === 'link')?.attrs?.href], [[42.5, 37.5, 37.5], ['color', 'strong'], 'https://example.org/walk']);
const arrow = o[2].items.find((i) => i.k === 'box' && i.shape === 'arrow') as Box;
is('its shape is turned and filled', [arrow.rot, arrow.fill, plain(arrow.text), Math.round(arrow.w)], [30, '#008040', 'Go', Math.round(192 * W / 960)]);
is('its picture came, its table is boxes, its chart is named', [o[2].items.filter((i) => i.k === 'pic').length, o[2].items.filter((i) => i.k === 'box' && ['A', 'D'].includes(plain(i.text))).length, [...other.lost].sort()], [1, 2, ['charts', 'tables as such: their cells are separate boxes now']]);

// ---------- hostile files ----------
const refused = (f: () => unknown) => { try { f(); return false; } catch { return true; } };
is('no presentation is refused', [refused(() => fromPptx(strToU8('PK nothing'))), refused(() => fromPptx(zipSync({ 'a.txt': strToU8('x') })))], [true, true]);
const files = unzipSync(bytes), again = (change: (f: Record<string, Uint8Array>) => void) => { const f = { ...files }; change(f); return fromPptx(zipSync(f)); };
const edit = (f: Record<string, Uint8Array>, k: string, c: (s: string) => string) => { f[k] = strToU8(c(strFromU8(f[k]))); };
const bad = again((f) => { for (const k of Object.keys(f)) if (/slides\/_rels/.test(k)) edit(f, k, (s) => s.replace(/https:\/\/example\.org[^"]*/g, 'javascript:alert(1)').replace(/\.\.\/media\/[^"]*"/g, 'http://example.org/spy.png" TargetMode="External"')); });
is('a link that runs something and a picture from elsewhere do not come in', [JSON.stringify(bad.deck).includes('javascript'), JSON.stringify(bad.deck).includes('spy'), bad.deck.slides.flatMap((s) => s.items).filter((i) => i.k === 'pic').length], [false, false, 0]);
const loop = again((f) => edit(f, 'ppt/slides/slide1.xml', (s) => s.replace('</p:spTree>', `${'<p:grpSp><p:nvGrpSpPr/><p:grpSpPr/>'.repeat(60)}${'</p:grpSp>'.repeat(60)}</p:spTree>`)));
is('groups in groups in groups are read or left, not fallen over', loop.deck.slides.length, 8);
const arcs = again((f) => edit(f, 'ppt/slides/slide1.xml', (s) => s.replace(/<a:prstGeom[^>]*>.*?<\/a:prstGeom>/, `<a:custGeom><a:pathLst><a:path w="9" h="9"><a:moveTo><a:pt x="0" y="0"/></a:moveTo>${'<a:arcTo wR="9" hR="9" stAng="0" swAng="99999999"/>'.repeat(200_000)}</a:path></a:pathLst></a:custGeom>`)));
is('a shape of endless arcs is a rectangle, soon', [arcs.deck.slides.length, JSON.stringify(arcs.deck.slides[0]).length < 70_000], [8, true]);
is('numbers that are none do no harm', deckFrom({ ...again((f) => edit(f, 'ppt/slides/slide1.xml', (s) => s.replace(/(x|y|cx|cy)="\d+"/g, '$1="1e999"'))).deck, id: 'x' })!.slides[0].items.every((i) => [i.x, i.y, i.w, i.h].every(Number.isFinite)), true);

// ---------- looks of a whole box ----------
const words = [para('One'), para('Two')];
is('all text of a box changes', [lookOf(onAll(words, flag('strong', true))).flags.strong, lookOf(onAll(words, inColour('a2'))).color, onAll(words, listed('bullet')).map((p) => p.attrs.list), onAll(words, aligned('center')).map((p) => p.attrs.align), lookOf(onAll(words, linked('https://example.org/'))).href], [true, 'a2', ['bullet', 'bullet'], ['center', 'center'], 'https://example.org/']);
const dressed = dress({ ...all, own: { ...palette(all) }, backs: [[]] }, 'dark');
is('a theme takes the colours of the file away', [dressed.theme, dressed.own ?? null, dressed.backs ?? null, dressed.slides[6].bg ?? null], ['dark', null, null, null]);
is('every theme can be written and read', THEME_IDS.map((t) => fromPptx(toPptx({ ...all, theme: t })).deck.theme), [...THEME_IDS]);

// ---------- moving ----------
const r = { k: 'box', id: 'r', shape: 'rect', x: 100, y: 100, w: 200, h: 100, text: [para()], pt: 18 } as Box, at = ({ x, y, w, h }: Item) => [x, y, w, h];
is('a corner is pulled', at(resized(r, 'se', 50, 20, false)), [100, 100, 250, 120]);
is('the corner across stays', at(resized(r, 'nw', 50, 20, false)), [150, 120, 150, 80]);
is('the shape is kept when asked', at(resized(r, 'se', 200, 0, true)), [100, 100, 400, 200]);
is('never smaller than can be seen', at(resized(r, 'e', -900, 0, false)), [100, 100, 10, 100]);
const t = resized({ ...r, rot: 90 }, 'e', 0, 60, false);
is('a turned one grows along itself, its other side stays', [t.w, t.h, Math.round(t.x + t.w / 2), Math.round(t.y + t.h / 2 - t.w / 2)], [260, 100, 200, 50]);
const l = between({ k: 'line', id: 'l', x: 0, y: 0, w: 0, h: 0, line: 'fg', lw: 2 }, 300, 50, 100, 200);
is('a line goes from end to end', [at(l), l.fh, l.fv ?? false, ends(l)], [[100, 50, 200, 150], true, false, [300, 50, 100, 200]]);
is('a turned line keeps its ends', ends({ ...l, rot: 180 } as Line).map(Math.round), [100, 200, 300, 50]);
is('things catch on what is near and on nothing far', [snap([98, 198], [100, 640], 7), snap([80], [100], 7)], [{ by: 2, line: 100 }, { by: 0, line: null }]);
const three = [0, 100, 700].map((x, n) => ({ ...r, id: `i${n}`, x, w: 50 })), ids = three.map((i) => i.id);
is('same room between', spread(three, ids, 'x').map((i) => i.x), [0, 350, 700]);
is('one lines up with the slide, several with each other', [lined(three, ['i0'], 'center', 720)[0].x, lined(three, ids, 'right', 720).map((i) => i.x)], [615, [700, 700, 700]]);
is('order', (['front', 'back', 'up', 'down'] as const).map((w) => stacked(three, ['i1'], w).map((i) => i.id).join('')), ['i0i2i1', 'i1i0i2', 'i0i2i1', 'i1i0i2']);
is('other slides, nothing off them', reshaped(all, 960).slides.slice(0, 7).every((s) => s.items.every((i) => i.y >= 0 && i.y + i.h <= 960)), true);

console.log(failed ? `${failed} FAILED` : 'all ok'); if (failed) process.exitCode = 1;
