// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The spreadsheet's formulas and changes, without a browser. Run: npx tsx apps/web/test/sheet.test.ts
import { Day, Err, dayNumber, shifted } from '../src/lib/sheet/formula';
import { asText, blank, clear, editable, fill, fromCsv, putClip, putText, read, readNumber, restructure, show, style, sheetFrom, sumOver, table, toCsv, typeInto, values, wayOf, type Sheet } from '../src/lib/sheet/sheet';
import { cellAt } from '../src/lib/sheet/formula';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const en = wayOf('en-US'), de = wayOf('de-DE'), uk = wayOf('uk-UA');
const make = (cells: Record<string, string>, w = en): Sheet => { let s = blank('t'); for (const [k, v] of Object.entries(cells)) { const p = cellAt(k)!; s = typeInto(s, p.c, p.r, v, w); } return s; };
const at = (s: Sheet, k: string) => { const p = cellAt(k)!, v = values(s)(p.c, p.r); return v instanceof Err ? v.code : v instanceof Day ? `day ${v.n}` : v; };
const f = (src: string, cells: Record<string, string> = {}) => at(make({ ...cells, Z9: src }), 'Z9');
const seen = (s: Sheet, k: string, w = en) => { const p = cellAt(k)!; return show(values(s)(p.c, p.r), s.cells[k], w).replace(/[\u00a0\u202f]/g, ' '); };

// Sums and signs
is('order of signs', f('=2+3*4-6/2'), 11);
is('brackets and power', f('=(2+3)^2*2'), 50);
is('minus before a power', f('=-2^2'), 4);
is('percent', f('=200*15%'), 30);
is('dust', show(f('=0.1+0.2') as number, undefined, en), '0.3');
is('text joined', f('="a"&1+1&"""b"'), 'a2"b');
is('comparison', [f('=1<2'), f('="A"="a"'), f('=2<>2'), f('=3>=3')], [true, true, false, true]);
is('signs of a phone', f('=6×2÷3−1'), 3);
// Commas and semicolons
is('decimal comma outside a function', f('=1,5*2'), 3);
is('comma between arguments', f('=SUM(1,5)'), 6);
is('semicolons make it a decimal comma', f('=SUM(1,5;2)'), 3.5);
is('decimal comma in inner brackets', f('=SUM((1,5+1),2)'), 4.5);
// Cells and blocks
const A = { A1: '1', A2: '2', A3: '3', B1: 'x', B2: '10' };
is('sum of a block', f('=SUM(A1:B3)', A), 16);
is('small letters, turned block', f('=sum(b3:a1)', A), 16);
is('whole column', f('=SUM(A:A)', A), 6);
is('look-alike letters', f('=СУМ(1)'), '#NAME?');
is('look-alike cell', f('=А1+А3', A), 4);
is('empty cell is 0', f('=C5+1'), 1);
is('average, min, max, count', [f('=AVERAGE(A1:A9)', A), f('=MIN(A1:A3)', A), f('=MAX(A1:B3)', A), f('=COUNT(A1:B3)', A), f('=COUNTA(A1:B3)', A)], [2, 1, 10, 4, 5]);
is('median, product', [f('=MEDIAN(1,9,3,4)'), f('=PRODUCT(A1:A3)', A)], [3.5, 6]);
is('countif, sumif', [f('=COUNTIF(A1:A3,">1")', A), f('=SUMIF(A1:A3,">=2",A1:A3)', A), f('=COUNTIF(B1:B2,"X")', A), f('=SUMIF(B1:B2,"x",A1:A2)', A)], [2, 5, 1, 1]);
is('if', [f('=IF(A1>0,"yes","no")', A), f('=IF(A1>5;1;)', A), f('=IF(A1>0,1,1/0)', A), f('=IF(FALSE,1)')], ['yes', 0, 1, false]);
is('iferror', [f('=IFERROR(1/0,"-")'), f('=IFERROR(5,0)')], ['-', 5]);
is('and, or, not', [f('=AND(A1>0,A2>5)', A), f('=OR(A1>0,A2>5)', A), f('=NOT(1=1)')], [false, true, false]);
is('rounding', [f('=ROUND(2.345,2)'), f('=ROUND(-2.5,0)'), f('=ROUNDUP(2.1)'), f('=ROUNDDOWN(-2.9,0)'), f('=ROUND(1234,-2)'), f('=ROUND(1.005,2)')], [2.35, -3, 3, -2, 1200, 1.01]);
is('mod, int', [f('=MOD(-1,3)'), f('=INT(-1.5)'), f('=MOD(5,0)')], [2, -2, '#DIV/0!']);
is('text functions', [f('=LEN("abc")'), f('=UPPER("ab")'), f('=LEFT("abc",2)'), f('=RIGHT("abc",2)'), f('=RIGHT("abc",0)'), f('=TRIM(" a  b ")'), f('=CONCAT(A1:A3,"!")', A)], [3, 'AB', 'ab', 'bc', '', 'a b', '123!']);
is('last bracket left open', f('=SUM(A1:A3', A), 6);
// What goes wrong
is('errors', [f('=1/0'), f('=NOPE(1)'), f('=1+'), f('=B1+1', A), f('=SUM(1))'), f('=ZZ1'), f('=A9999'), f('=SQRT(-1)'), f('="a'), f('=foo'), f('=constructor(1)'), f('=9^999')], ['#DIV/0!', '#NAME?', '#ERROR!', '#VALUE!', '#ERROR!', '#REF!', '#REF!', '#NUM!', '#ERROR!', '#NAME?', '#NAME?', '#NUM!']);
is('an error travels', f('=SUM(A1:A2)+1', { A1: '=1/0' }), '#DIV/0!');
is('deep brackets end', f(`=${'('.repeat(5000)}1`), '#ERROR!');
const ring = make({ A1: '=B1', B1: '=C1+1', C1: '=A1', D1: '=A1+1', E1: '=SUM(E1:E3)', F1: '5' });
is('a ring', ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'].map((k) => at(ring, k)), ['#CYCLE!', '#CYCLE!', '#CYCLE!', '#CYCLE!', '#CYCLE!', 5]);
let long = make({ A1: '1', A2: '=A1+1' });
long = { ...long, rows: 2000 };
long = fill(long, { c1: 0, c2: 0, r1: 1, r2: 1999 }, 'down');
const t0 = performance.now();
is('two thousand cells in a row', at(long, 'A2000'), 2000);
console.log(`     worked out in ${Math.round(performance.now() - t0)} ms`);
// Days
is('days', [read('24.12.2026', en).v, read('12/24/2026', en).v, read('24/12/2026', wayOf('en-GB')).v, read('2026-2-3', en).v, read('31.02.2026', en).v], ['2026-12-24', '2026-12-24', '2026-12-24', '2026-02-03', '31.02.2026']);
is('days between', f('=A2-A1', { A1: '2026-12-24', A2: '2027-01-01' }), 8);
is('a week later', f('=A1+7', { A1: '2026-12-24' }), `day ${dayNumber(2026, 12, 31)}`);
is('day shown', [seen(make({ A1: '2026-12-24' }), 'A1', de), seen(make({ A1: '2026-12-24' }), 'A1', en)], ['24.12.2026', '12/24/2026']);
is('parts of a day', [f('=YEAR(A1)', { A1: '2026-12-24' }), f('=MONTH(A1)', { A1: '2026-12-24' }), f('=DAY(DATE(2024,2,29))')], [2026, 12, 29]);
// Numbers as people type them
is('numbers, en', ['1,234', '1,234.5', '1.234,5', '1,5', '1.234', '-3', '1 234,50', '1,234,567', '1,23,4', '5.', 'a1', '.5'].map((x) => readNumber(x, en)), [1234, 1234.5, 1234.5, 1.5, 1.234, -3, 1234.5, 1234567, null, 5, null, 0.5]);
is('numbers, de', ['1.234', '1,234', '1,5', '1.5', '1.234.567,8'].map((x) => readNumber(x, de)), [1234, 1.234, 1.5, 1.5, 1234567.8]);
is('numbers, uk', ['1.234', '1,234', '1 234'].map((x) => readNumber(x, uk)), [1.234, 1.234, 1234]);
is('codes stay text', ['007', '+49 123', '1234567890123456', '0.5', '0'].map((x) => at(make({ A1: x }), 'A1')), ['007', '+49 123', '1234567890123456', 0.5, 0]);
is('signs with a number', [read('15%', en), read('7,5 %', de), read('5 €', de), read('$1,200', en)], [{ v: '0.15', f: 'pct' }, { v: '0.075', f: 'pct', d: 1 }, { v: '5', f: 'EUR' }, { v: '1200', f: 'USD' }]);
is('forced text', [at(make({ A1: "'12" }), 'A1'), at(make({ A1: '=' }), 'A1')], ['12', '=']);
// How values are written
let m = make({ A1: '1234.5', B1: '15%', C1: '7,5' });
m = style(m, { c1: 0, c2: 0, r1: 0, r2: 0 }, { f: 'EUR' });
is('written, de', [seen(m, 'A1', de), seen(m, 'B1', de), seen(m, 'C1', de)], ['1.234,50 €', '15 %', '7,5']);
is('written, en', [seen(m, 'A1', en), seen(m, 'B1', en), seen(m, 'C1', en)], ['€1,234.50', '15%', '7.5']);
is('typing again gives the same', ['1234.5', '15%', '2026-12-24', "'12", '=A1+1', 'TRUE', '7.5%'].every((x) => [en, de, uk].every((w) => { const s = make({ A1: x }), e = editable(s.cells.A1, w); return typeInto(s, 0, 0, e, w).cells.A1.v === s.cells.A1.v; })), true);
is('percent cell takes 5 as 5%', typeInto(m, 1, 0, '5', en).cells.B1.v, '0.05');
is('small and large', [show(1e-9, undefined, en), show(1.5e20, undefined, de), show(1 / 3, undefined, en)], ['1e-9', '1,5e+20', '0.33333333333']);
const price = make({ F1: '$3', A1: '2', B1: '1.29 €', C1: '=A1*B1', C2: '=SUM(B1:C1)', C3: '=C1/A1', C4: '=COUNT(B1:C1)', C5: '=B1*F1' });
is('a formula over prices is a price', ['C1', 'C2', 'C3', 'C4', 'C5'].map((k) => price.cells[k].f ?? '-'), ['EUR', 'EUR', '-', '-', '-']);
// Copying and filling
is('copied reference', [shifted('A1+$A$1+A$1+$A1', 1, 2), shifted('SUM(A1:B2)&"A1"', 0, 1), shifted('A1', -1, 0), shifted('SUM(A:A)', 1, 5)], ['B3+$A$1+B$1+$A3', 'SUM(A2:B3)&"A1"', '#REF!', 'SUM(B:B)']);
const fl = fill(make({ A1: '1', A2: '2', A3: '3', B1: '=A1*2' }), { c1: 1, c2: 1, r1: 0, r2: 2 }, 'down');
is('fill down', [fl.cells.B3.v, at(fl, 'B3')], ['=A3*2', 6]);
const block = { c1: 1, c2: 1, r1: 0, r2: 0 };
const clip = { text: '', cells: [[fl.cells.B1]], c: 1, r: 0, sheet: fl.id };
is('paste one into many', putClip(fl, clip, { c1: 2, c2: 3, r1: 1, r2: 1 }).sheet.cells.D2.v, '=C2*2');
const cut = putClip(fl, { ...clip, cut: block }, { c1: 4, c2: 4, r1: 4, r2: 4 }).sheet;
is('cut and paste', [cut.cells.B1, cut.cells.E5.v], [undefined, '=A1*2']);
// Rows and columns in and out
const st = make({ A1: '1', A2: '2', A3: '3', B5: '=SUM(A1:A3)+A2', C1: '=$B$5' });
const more = restructure(st, 'r', 1, 2);
is('rows put in', [more.cells.B7.v, more.cells.C1.v, at(more, 'B7'), more.rows], ['=SUM(A1:A5)+A4', '=$B$7', 8, 102]);
const less = restructure(st, 'r', 1, -1);
is('row taken out', [less.cells.B4.v, less.cells.C1.v, at(less, 'B4')], ['=SUM(A1:A2)+#REF!', '=$B$4', '#REF!']);
is('whole block taken out', restructure(st, 'r', 0, -3).cells.B2.v, '=SUM(#REF!)+#REF!');
is('column put in', restructure({ ...st, w: { 1: 200 } }, 'c', 0, 1).w, { 2: 200 });
is('column with cells taken out', restructure(st, 'c', 0, -1).cells.A5.v, '=SUM(#REF!)+#REF!');
is('look stays after clear', clear(style(st, { c1: 0, c2: 0, r1: 0, r2: 0 }, { b: 1 }), { c1: 0, c2: 5, r1: 0, r2: 9 }).cells, { A1: { v: '', b: 1 } });
is('the sum offered', [sumOver(st, values(st), 0, 3), sumOver(make({ A1: '1', B1: '2' }), values(make({ A1: '1', B1: '2' })), 2, 0), sumOver(st, values(st), 5, 5)], [{ c1: 0, c2: 0, r1: 0, r2: 2 }, { c1: 0, c2: 1, r1: 0, r2: 0 }, null]);
// Tables in text
is('table in text', table('a\t"b\tc"\n"d""e"\t\n', '\t'), [['a', 'b\tc'], ['d"e', '']]);
const pasted = putText(blank('p'), 'x\t1,5\r\ny\t2\r\n', 1, 1, de);
is('pasted from another program', [at(pasted.sheet, 'C2'), at(pasted.sheet, 'B3'), pasted.block], [1.5, 'y', { c1: 1, r1: 1, c2: 2, r2: 2 }]);
is('copied as text', asText(st, values(st), { c1: 0, c2: 1, r1: 0, r2: 4 }).split('\n')[4], '\t8');
const big = make({ A1: 'Milk, 1 l', B1: '1.5', A2: 'say "hi"', B2: '=B1*2', A3: '2026-12-24' });
is('csv, en', toCsv(big, en), '\ufeff"Milk, 1 l",1.5\r\n"say ""hi""",3\r\n12/24/2026,\r\n');
is('csv and back', [en, de, uk].every((w) => { const s = fromCsv('b', toCsv(big, w), w).sheet; return at(s, 'A1') === 'Milk, 1 l' && at(s, 'B2') === 3 && at(s, 'A2') === 'say "hi"' && s.cells.A3.v === '2026-12-24'; }), true);
is('csv with semicolons', [at(fromCsv('b', 'a;1,5\nb;2,5', en).sheet, 'B2')], [2.5]);
is('a csv too long', fromCsv('b', '1\n'.repeat(2500)).left, 500);

console.log(failed ? `FAIL (${failed})` : 'PASS');
// A sheet from a link: a good one comes through whole, and nothing of a bad one does.
{
  const s = style({ ...make({ A1: 'Milk', B1: '2', C1: '=B1*3' }), w: { 1: 150 } }, { c1: 0, r1: 0, c2: 0, r2: 0 }, { b: 1, a: 'c', bg: 2 });
  is('a sheet comes through whole', sheetFrom(JSON.parse(JSON.stringify(s))), s);
  const bad = sheetFrom(JSON.parse('{"id":"x","name":"' + 'n'.repeat(200) + '","at":"soon","rows":1e9,"cols":-4,"evil":1,"cells":{"A1":{"v":"ok","b":"yes","f":"js","d":999,"bg":77,"on":1},"__proto__":{"v":"p"},"constructor":{"v":"c"},"a2":{"v":"low"},"ZZZ9":{"v":"far"},"A3":"text","A4":{"v":5},"A99999":{"v":"deep"}},"w":{"0":1e9,"x":5}}'))!;
  is('of a bad one only what a sheet can have', [bad.name.length, bad.rows, bad.cols, bad.cells, bad.w, 'evil' in bad], [60, 2000, 1, { A1: { v: 'ok', d: 10, bg: 6 } }, { 0: 480 }, false]);
  is('no sheet at all', [null, 5, {}, { id: 'x' }, { id: 'x', cells: 'no' }].map(sheetFrom), [null, null, null, null, null]);
}

process.exit(failed ? 1 : 0);
