// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// PDFs: where a mark lands in the file whatever way a page is turned, the checks on what was kept, and files written
// and read back, without a browser. Run: npx tsx apps/web/test/pdf.test.ts
import { PDFDocument, PDFName, decodePDFRawStream, degrees } from '@cantoo/pdf-lib';
import { CROSS, TICK, cleanName, inkFrom, inkOf, inkPath, intoPage, isPdf, markMatrix, moveInPage, shown, signFrom, textBox, turned, upright, workFrom, type Mark, type Page } from '../src/lib/pdf/model';
import { examplePdf } from '../src/lib/pdf/example';
import { NeedsPassword, check, writePdf, type Picture } from '../src/lib/pdf/write';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g?.slice(0, 600)}, want ${w?.slice(0, 600)}`}`); };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ---------- names and files ----------
is('a name ends in .pdf once', [cleanName('Contract.PDF'), cleanName('a/b:c?.pdf'), cleanName('  '), cleanName('x'.repeat(300)).length], ['Contract.pdf', 'a b c.pdf', 'Document.pdf', 120]);
is('a PDF is known by its first bytes', [isPdf(new TextEncoder().encode('%PDF-1.7\n')), isPdf(new TextEncoder().encode('\n\n junk %PDF-1.4')), isPdf(new TextEncoder().encode('PK\u0003\u0004 not one')), isPdf(new Uint8Array(0))], [true, true, false, false]);

// ---------- turning ----------
is('turns are quarter turns', [turned(0), turned(90), turned(450), turned(-90), turned(360)], [0, 90, 90, 270, 0]);
const wide: Pick<Page, 'w' | 'h' | 'turn'> = { w: 200, h: 100, turn: 90 };
is('a turned page is shown upright', shown(wide), { w: 100, h: 200 });
// Turned a quarter clockwise, the page's own bottom left corner is at the top left of what is seen.
is('the corner seen at the top left', intoPage(wide, -50, -100), { x: 0, y: 100 });
is('the middle stays the middle', [intoPage({ ...wide, turn: 0 }, 0, 0), intoPage({ ...wide, turn: 180 }, 0, 0), intoPage({ ...wide, turn: 270 }, 0, 0)], [{ x: 100, y: 50 }, { x: 100, y: 50 }, { x: 100, y: 50 }]);
is('half a turn mirrors both ways', intoPage({ ...wide, turn: 180 }, -100, -50), { x: 200, y: 100 });
is('a drag to the right on a turned page', [moveInPage(0, 10, 0), moveInPage(90, 10, 0), moveInPage(180, 10, 0), moveInPage(270, 10, 0)], [{ x: 10, y: 0 }, { x: 0, y: -10 }, { x: -10, y: 0 }, { x: 0, y: 10 }]);
is('a new mark stands upright', [upright(0), upright(90), upright(180), upright(270)], [0, 270, 180, 90]);

// ---------- where a mark lands in the file ----------
const box = { x: 0, y: 0, w: 600, h: 800 };
is('a page that is not turned', markMatrix(box, 0, { x: 100, y: 50, rot: 0 }), [1, 0, 0, 1, 100, 750]);
is('a page the file shows turned a quarter', markMatrix(box, 90, { x: 10, y: 20, rot: 0 }), [0, 1, -1, 0, 20, 10]);
is('turned half', markMatrix(box, 180, { x: 10, y: 20, rot: 0 }), [-1, 0, 0, -1, 590, 20]);
is('turned three quarters', markMatrix(box, 270, { x: 10, y: 20, rot: 0 }), [0, -1, 1, 0, 580, 790]);
is('a visible box that does not begin at zero', markMatrix({ x: 50, y: 40, w: 300, h: 500 }, 0, { x: 10, y: 20, rot: 0 }), [1, 0, 0, 1, 60, 520]);
// A mark turned a quarter clockwise on the screen: its own "right" points down the page, which is down in the file.
is('a mark with a turn of its own', markMatrix(box, 0, { x: 100, y: 50, rot: 90 }), [0, -1, 1, 0, 100, 750]);
// Every one of the sixteen is a pure turn: lengths stay, nothing is mirrored.
is('never mirrored, never stretched', [0, 90, 180, 270].flatMap((own) => [0, 90, 180, 270].map((rot) => { const [a, b, c, d] = markMatrix(box, own as 0, { x: 1, y: 2, rot: rot as 0 }); return a * d - b * c; })).every((det) => det === 1), true);
// Upright on the screen means upright in what the file shows: on a page the person turned, the two turns cancel.
is('a mark put on a page the person turned', [90, 180, 270].map((t) => (upright(t as 90) + t) % 360), [0, 0, 0]);

// ---------- ink ----------
const drawn = inkOf([[10, 10, 10.1, 10.1, 10.2, 10.1, 60, 40], [30, 5]], 2)!;
is('ink is cut to its box, with room for the pen', [drawn.x, drawn.y, drawn.ink.w, drawn.ink.h], [8, 3, 54, 39]);
is('points on top of each other are thinned', drawn.ink.lines, [[2, 7, 52, 37], [22, 2]]);
is('nothing drawn is nothing', [inkOf([], 2), inkOf([[1]], 2)], [null, null]);
is('a path: a line, a dot, a curve', [inkPath({ w: 1, h: 1, pen: 1, lines: [[0, 0, 10, 0]] }), inkPath({ w: 1, h: 1, pen: 1, lines: [[5, 5]] }), inkPath({ w: 1, h: 1, pen: 1, lines: [[0, 0, 10, 0, 10, 10]] })], ['M0 0L10 0', 'M5 5L5.01 5', 'M0 0L5 0Q10 0 10 5L10 10']);
is('ink from outside is checked', [inkFrom(TICK) !== null, inkFrom(CROSS) !== null, inkFrom({ ...TICK, lines: [[1, 2, 3]] }), inkFrom({ ...TICK, lines: [[1, 'x']] }), inkFrom({ ...TICK, w: 0 }), inkFrom({ ...TICK, lines: [] }), inkFrom({ ...TICK, lines: Array.from({ length: 601 }, () => [1, 1]) }), inkFrom(null)], [true, true, null, null, null, null, null, null]);
is('a kept signature is checked', [signFrom({ id: U(1), ink: TICK, colour: '#111111' }) !== null, signFrom({ id: 'x', ink: TICK, colour: '#111111' }), signFrom({ id: U(1), ink: TICK, colour: 'url(x)' })], [true, null, null]);
is('the box of typed words', textBox('ab\nabcd', 10, (l) => l.length * 0.5), { w: 20, h: 25 });

// ---------- a work that was kept ----------
const kept = workFrom({
  id: U(9), name: 'Lease', at: 5, srcs: 2,
  pages: [{ id: U(1), src: 0, n: 0, turn: 90, w: 595, h: 842 }, { id: U(2), src: 5, n: 0, turn: 0, w: 1, h: 1 }, { id: U(3), src: 1, n: 2, turn: 45, w: 1, h: 1 }, { id: U(4), src: 1, n: 0, turn: 0, w: 10, h: 10, more: 'x' }],
  marks: [
    { id: U(11), page: U(1), kind: 'text', x: 1, y: 2, rot: 0, text: 'Ann', size: 12, colour: '#111111' },
    { id: U(12), page: U(2), kind: 'text', x: 1, y: 2, rot: 0, text: 'on a page that is not there', size: 12, colour: '#111111' },
    { id: U(13), page: U(1), kind: 'image', x: 1, y: 2, rot: 0, w: 5, h: 5, src: 'https://example.org/track.png' },
    { id: U(14), page: U(1), kind: 'image', x: 1, y: 2, rot: 0, w: 5, h: 5, src: 'data:image/svg+xml;base64,AAAA' },
    { id: U(15), page: U(1), kind: 'image', x: 1, y: 2, rot: 0, w: 5, h: 5, src: 'data:image/png;base64,AAAA' },
    { id: U(16), page: U(1), kind: 'ink', x: 1, y: 2, rot: 90, w: 5, h: 5, ink: TICK, colour: '#1a3fa8' },
    { id: U(17), page: U(1), kind: 'ink', x: NaN, y: 2, rot: 90, w: 5, h: 5, ink: TICK, colour: '#1a3fa8' },
    { id: U(18), page: U(1), kind: 'script', x: 1, y: 2, rot: 0 },
  ],
})!;
is('pages that cannot be are left out', kept.pages.map((p) => p.id), [U(1), U(4)]);
is('and nothing unknown rides along', Object.keys(kept.pages[1]).sort(), ['h', 'id', 'n', 'src', 'turn', 'w']);
is('marks: only pictures held in the work itself, only on pages that are there', kept.marks.map((m) => m.id), [U(11), U(15), U(16)]);
is('not a work', [workFrom(null), workFrom({ id: U(1), name: 'x', at: 1, srcs: 0, pages: [], marks: [] }), workFrom({ id: U(1), name: 'x', at: 1, srcs: 99, pages: [], marks: [] })], [null, null, null]);

// ---------- files ----------
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const picture: Picture = async () => ({ png: PNG, w: 40, h: 12 });
async function source(sizes: [number, number][], more?: (d: PDFDocument) => void) {
  const d = await PDFDocument.create();
  for (const [w, h] of sizes) d.addPage([w, h]).drawText(`${w}`, { x: 20, y: 20, size: 10 });
  more?.(d);
  return new Uint8Array(await d.save());
}
const pageOf = (n: number, src: number, i: number, w: number, h: number, turn: 0 | 90 | 180 | 270 = 0): Page => ({ id: U(n), src, n: i, turn, w, h });
/** The drawing a page ends with, as the file's own words. */
const lastDrawing = (d: PDFDocument, i: number): string => { const list = (d.getPage(i).node.Contents() as any).asArray(), s = d.context.lookup(list[list.length - 1]) as any; return new TextDecoder().decode(decodePDFRawStream(s).decode()); };

const a = await source([[300, 400], [310, 400], [320, 400]], (d) => {
  d.getPage(1).setRotation(degrees(90)); d.getPage(1).setCropBox(10, 20, 200, 300);
  d.getForm().createTextField('who').addToPage(d.getPage(0), { x: 20, y: 300, width: 100, height: 20 });
  d.setTitle('The lease');
});
is('a file is counted before it is taken in', await check({ bytes: a }), 3);

// Nothing moved: the file is the same one with marks on it.
const marks: Mark[] = [
  { id: U(21), page: U(1), kind: 'ink', x: 150, y: 100, rot: 0, w: 50, h: 50, ink: TICK, colour: '#1a3fa8' },
  { id: U(22), page: U(2), kind: 'text', x: 30, y: 40, rot: 0, text: 'Ann', size: 12, colour: '#111111' },
  { id: U(23), page: U(3), kind: 'image', x: 160, y: 200, rot: 90, w: 20, h: 10, src: `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}` },
];
const same = await PDFDocument.load(await writePdf([{ bytes: a }], [pageOf(1, 0, 0, 300, 400), pageOf(2, 0, 1, 300, 200), pageOf(3, 0, 2, 320, 400)], marks, picture));
is('the pages stay', same.getPages().map((p) => [p.getWidth(), p.getRotation().angle]), [[300, 0], [310, 90], [320, 0]]);
is('the form and the title stay', [same.getForm().getFields().map((f) => f.getName()), same.getTitle()], [['who'], 'The lease']);
is('the lines are drawn as lines, in their colour', [/q\n1 0 0 1 150 300 cm\n/.test(lastDrawing(same, 0)), /0\.10\d* 0\.24\d* 0\.65\d* RG/.test(lastDrawing(same, 0)), /\n1 J\n1 j\n/.test(lastDrawing(same, 0)), /\nS\nQ/.test(lastDrawing(same, 0))], [true, true, true, true]);
// The second page is shown a quarter turned and its visible box begins at 10, 20: the words still land upright where they were put.
is('on a page the file turns, inside its visible box', /q\n0 1 -1 0 50 50 cm\n/.test(lastDrawing(same, 1)), true);
is('a picture with a turn of its own', /q\n0 -1 1 0 160 200 cm\n/.test(lastDrawing(same, 2)), true);

// Moved, turned, one deleted, pages of a second file added.
const b = await source([[500, 500], [510, 500]]);
const mixed = await PDFDocument.load(await writePdf([{ bytes: a }, { bytes: b }], [pageOf(3, 0, 2, 320, 400, 180), pageOf(4, 1, 1, 510, 500), pageOf(2, 0, 1, 300, 200, 90), pageOf(5, 1, 0, 500, 500, 270)], marks, picture));
is('pages in their new order, with their turns added to the file\u2019s own', mixed.getPages().map((p) => [p.getWidth(), p.getRotation().angle]), [[320, 180], [510, 0], [310, 180], [500, 270]]);
is('a page that moved keeps its visible box', (() => { const c = mixed.getPage(2).getCropBox(); return [c.x, c.y, c.width, c.height]; })(), [10, 20, 200, 300]);
is('a mark stays with its page when the page moves', [/q\n0 -1 1 0 160 200 cm\n/.test(lastDrawing(mixed, 0)), /q\n0 1 -1 0 50 50 cm\n/.test(lastDrawing(mixed, 2))], [true, true]);
is('the base file keeps its form and title', [mixed.getTitle(), mixed.catalog.has(PDFName.of('AcroForm'))], ['The lease', true]);
is('no pages is no file', await writePdf([{ bytes: a }], [], [], picture).then(() => 'written', (e) => e.message), 'A PDF needs at least one page.');
is('a page the file does not have', await writePdf([{ bytes: a }], [pageOf(1, 0, 7, 1, 1), pageOf(2, 0, 0, 1, 1)], [], picture).then(() => 'written', (e) => e.message), 'A page of this file is missing.');

// A locked file.
const locked = await (async () => { const d = await PDFDocument.load(a); d.encrypt({ userPassword: 'plum', ownerPassword: 'owner' }); return new Uint8Array(await d.save()); })();
is('a locked file asks for its password', await writePdf([{ bytes: locked }], [pageOf(1, 0, 0, 300, 400)], [], picture).then(() => 'written', (e) => e instanceof NeedsPassword), true);
const opened = await writePdf([{ bytes: locked, password: 'plum' }], [pageOf(1, 0, 0, 300, 400), pageOf(2, 0, 1, 300, 200), pageOf(3, 0, 2, 320, 400)], marks, picture);
is('with it the file is written, and opens without one afterwards', await PDFDocument.load(opened).then((d) => [d.getPageCount(), d.isEncrypted]), [3, false]);

// The example of the public page.
const ex = await PDFDocument.load(await examplePdf());
is('the example has two pages of A4', ex.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]), [[595, 842], [595, 842]]);

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
