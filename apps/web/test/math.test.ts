// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Math tool: what a line gives. Exact numbers, solving, calculus, matrices, graphs, and what is refused.
// Run: npx tsx apps/web/test/math.test.ts
import { Session, type Out } from '../src/lib/math/run';
import { text } from '../src/lib/math/show';
import { readSheet } from '../src/lib/math/store';

let failed = 0;
const said = (o: Out): string => {
  switch (o.k) {
    case 'value': return `${o.name ? `${o.name} = ` : ''}${o.approx ? '~' : ''}${text(o.e)}${o.about ? ` ~ ${text(o.about)}` : ''}`;
    case 'roots': return o.all ? 'all' : o.roots.length ? o.roots.map(text).join(' ; ') : 'none';
    case 'system': return o.sets.length ? o.sets.map((s) => s.map((e, i) => `${o.vars[i]} = ${text(e)}`).join(', ')).join(' ; ') : 'none';
    case 'graph': return `graph ${o.graph.curves.map((c) => c.label).join(' | ')} in ${o.graph.x} from ${o.graph.lo} to ${o.graph.hi}`;
    case 'factors': return o.parts.map(([p, k]) => (k > 1 ? `${p}^${k}` : `${p}`)).join('*');
    case 'text': return o.text;
    case 'help': return 'help';
    case 'error': return `error: ${o.text}`;
  }
};
let s = new Session();
const is = (line: string, want: string | RegExp) => { const got = said(s.run(line)), ok = typeof want === 'string' ? got === want : want.test(got); if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}${ok ? '' : `: got ${got}, want ${want}`}`); };
const fresh = () => { s = new Session(); };

// ---------- numbers ----------
is('2/3 + 1/6', '5/6 ~ 0.8333333333');
is('sqrt(8) * 2^10', '2048*sqrt(2) ~ 2896.309376');
is('1/sqrt(2)', 'sqrt(2)/2 ~ 0.7071067812');
is('sqrt(2)*sqrt(8)', '4');
is('sqrt(2)*sqrt(3)', 'sqrt(6) ~ 2.449489743');
is('(2/3)^(1/2)', 'sqrt(6)/3 ~ 0.8164965809');
is('(-8)^(1/3)', '-2');
is('sqrt(-4)', '2*i');
is('0.1 + 0.2', '0.3');
is('1/3 + 0.5', '0.8333333333');
is('N(pi)', '3.141592654');
is('exact(0.75)', '3/4 ~ 0.75');
is('2^100', '1267650600228229401496703205376');
is('10!', '3628800');
is('binomial(5, 2)', '10');
is('mod(17, 5)', '2');
is('round(-7/2)', '-4');
is('floor(-1/2)', '-1');
is('sin(pi/6) + cos(pi/3)', '1');
is('sin(30 deg)', '1/2 ~ 0.5');
is('lg(1000)', '3');
is('log(8, 2)', '3');
is('(1+2i)*(3-i)', '5 + 5*i');
is('(1+2i)/(3-i)', '1/10 + 7*i/10 ~ 0.1 + 0.7*i');
is('e^(i pi)', '-1');
is('factor(360)', '2^3*3^2*5');
is('1/0', 'error: Division by zero.');
is('2^(2^(2^(2^3)))', /^error: This number is too large/);
is('factorial(3000)', /^error: This factorial is too large/);
is('x^2 +', 'error: The line ends too early.');
is('2 $ 3', 'error: The sign $ is not known here.');

// ---------- algebra ----------
is('2x + 3x', '5*x');
is('expand((x + 2)^3)', 'x^3 + 6*x^2 + 12*x + 8');
is('expand((a+b)^3)', 'a^3 + 3*a^2*b + 3*a*b^2 + b^3');
is('expand((x+1)^300)', /^error: This power is too large/);
is('factor(x^3 - 6x^2 + 11x - 6)', '(x - 1)*(x - 2)*(x - 3)');
is('factor(x^4 + x^2 + 1)', '(x^2 - x + 1)*(x^2 + x + 1)');
is('factor(2x^2 - 8)', '2*(x - 2)*(x + 2)');
is('factor(x^2 - y^2)', '(x + y)*(x - y)');
is('factor(6x^2 + 3x)', '3*x*(2*x + 1)');
is('simplify((x^2 - 1)/(x - 1))', 'x + 1');
is('simplify(sin(x)^2 + cos(x)^2)', '1');
is('simplify(1/(1+sqrt(2)))', 'sqrt(2) - 1 ~ 0.4142135624');
is('simplify((x^2 - y^2)/(x - y))', 'x + y');
is('simplify((a b + a c)/a)', 'b + c');
is('subs(x^2 + y, x = 3)', 'y + 9');
is('subs(x + 2y, x = y, y = x)', '2*x + y');

// ---------- equations ----------
is('x^2 - 5x + 6 = 0', '2 ; 3');
is('x^2 + 1 = 0', '-i ; i');
is('x^2 - 2 = 0', '-sqrt(2) ; sqrt(2)');
is('x^2 + x + 1 = 0', '-1/2 - sqrt(3)*i/2 ; -1/2 + sqrt(3)*i/2');
is('solve(a x^2 + b x + c = 0, x)', '(-b - sqrt(b^2 - 4*a*c))/(2*a) ; (-b + sqrt(b^2 - 4*a*c))/(2*a)');
is('x^3 - 6x^2 + 11x - 6 = 0', '1 ; 2 ; 3');
is('x^4 - 5x^2 + 4 = 0', '-2 ; -1 ; 1 ; 2');
is('x^3 = 8', '2 ; -1 - sqrt(3)*i ; -1 + sqrt(3)*i');
is('x^4 + 4 = 0', '-1 - i ; -1 + i ; 1 - i ; 1 + i');
is('x^3 - 2x + 5 = 0', /^-2\.094551482 ; 1\.047275741 - 1\.135939889\*i ; /);
is('sin(x) = 1/2', 'pi/6 + 2*pi*n ; 5*pi/6 + 2*pi*n');
is('tan(x) = 1', 'pi/4 + pi*n');
is('sin(x) = cos(x)', 'pi/4 + pi*n');
is('sin(x) = 2', 'none');
is('2 sin(x)^2 - sin(x) - 1 = 0', '-pi/6 + 2*pi*n ; 7*pi/6 + 2*pi*n ; pi/2 + 2*pi*n');
is('e^x = 5', 'ln(5)');
is('e^x = -1', 'none');
is('e^(2x) - 3e^x + 2 = 0', '0 ; ln(2)');
is('3^x = 81', '4');
is('ln(x) = 2', 'e^2');
is('sqrt(x+1) = 3', '8');
// Squaring brings an answer that does not fit (x = 1): it is left out.
is('sqrt(x) = x - 2', '4');
is('sqrt(2x+3) = x', '3');
is('abs(x - 1) = 3', '-2 ; 4');
is('|x - 2| = 5', '-3 ; 7');
is('abs(x) = -1', 'none');
is('1/x + 1/(x+1) = 1', '1/2 - sqrt(5)/2 ; 1/2 + sqrt(5)/2');
// A zero of the top that is a zero of the bottom too is no answer.
is('(x^2 - 4)/(x - 2) = 0', '-2');
is('x + 1 = x', 'none');
is('sin(x)^2 + cos(x)^2 = 1', 'all');
is('cos(x) = x', '0.7390851332');
is('x^2 = 2^x', '-0.766664696 ; 2 ; 4');
is('nsolve(x^3 = cos(x), 0, 2)', '0.8654740331');
is('solve(2x + y = 7, x - y = 2)', 'x = 3, y = 1');
is('solve([x + 2y = 5, 3x - y = 1], [x, y])', 'x = 1, y = 2');
is('solve(x^2 + y^2 = 25, x + y = 7)', 'x = 4, y = 3 ; x = 3, y = 4');
is('solve(x + y = 1, x + y = 2)', 'none');
is('solve(x + y = 1, 2x + 2y = 2)', /^error: There are endlessly many answers/);

// ---------- calculus ----------
is('diff(x^3 sin(x))', 'x^3*cos(x) + 3*x^2*sin(x)');
is('diff(e^(x^2))', '2*x*e^(x^2)');
is('diff(x^x)', 'x^x*(ln(x) + 1)');
is('diff(x^2 y^3, y)', '3*x^2*y^2');
is('diff(x^5, x, 2)', '20*x^3');
is('int(x^2)', 'x^3/3');
is('int(1/x)', 'ln(x)');
is('int(x e^x)', 'x*e^x - e^x');
is('int(x^2 sin(x))', '-x^2*cos(x) + 2*x*sin(x) + 2*cos(x)');
is('int(sin(x)^2)', 'x/2 - sin(2*x)/4');
is('int(x/(x^2+1))', 'ln(x^2 + 1)/2');
is('int(1/(x^2 - 1))', 'ln(x - 1)/2 - ln(x + 1)/2');
is('int(2x/(x^2+1)^2)', '-1/(x^2 + 1)');
is('int(x sqrt(x^2+1))', '(x^2 + 1)^(3/2)/3');
is('int(ln(x)/x)', 'ln(x)^2/2');
is('int(1/sqrt(1-x^2))', 'asin(x)');
is('int(e^(x^2))', /^error: No antiderivative was found/);
is('int(1/(1 + x^2), x, 0, 1)', 'pi/4 ~ 0.7853981634');
is('int(x^2, x, 0, 3)', '9');
is('int(sqrt(1 - x^2), x, 0, 1)', 'pi/4 ~ 0.7853981634');
is('int(abs(x), x, -1, 2)', '5/2 ~ 2.5');
is('int(e^(-x^2), x, -inf, inf)', '~1.772453851');
is('int(sin(x)/x, x, 0, 1)', '~0.9460830704');
// ln(x) is an antiderivative on each side of 0 only: the area across the gap is not ln(1) − ln(−1).
is('int(1/x, x, -1, 1)', /^error: This integral has no finite value/);
is('limit(sin(x)/x, x, 0)', '1');
is('limit((x^3 - 8)/(x - 2), x, 2)', '12');
is('limit((3x^2+1)/(2x^2-x), x, inf)', '3/2 ~ 1.5');
is('limit(1/x, x, 0)', /^error: This limit does not exist/);
is('limit(1/x, x, 0, right)', 'inf');
is('taylor(e^x, x, 0, 4)', 'x^4/24 + x^3/6 + x^2/2 + x + 1');
is('sum(k^2, k, 1, 10)', '385');

// ---------- names and functions of one's own ----------
fresh();
is('a = 5', 'a = 5');
is('a^2 + 1', '26');
is('ans + 1', '27');
is('f(x) = x^2 - 1', 'f(x) = x^2 - 1');
is('f(3)', '8');
is('f(x) = 0', '-1 ; 1');
is('diff(f(x))', '2*x');
is('f(1, 2)', 'error: f takes 1 value: f(x).');
is('x = 2', 'x = 2');
is('x^2 = 4', /^True: 4 = 4\. x has the value 2 here/);
// The unknown of a command stays an unknown, whatever the name stands for.
is('diff(x^3, x)', '3*x^2');
is('clear x', 'x is free again.');
is('x^2 = 4', '-2 ; 2');
is('pi = 3', 'error: pi has a meaning of its own here and cannot be given a value.');
is('y = y + 1', 'error: y cannot stand for something that holds y itself.');
is('g(t) = g(t) + 1', 'error: A function calls itself without end.');

// ---------- matrices ----------
fresh();
is('A = [1 2; 3 4]', 'A = [1, 2; 3, 4]');
is('det(A)', '-2');
is('inv(A)', '[-2, 1; 3/2, -1/2]');
is("A * A'", '[5, 11; 11, 25]');
is('A^2', '[7, 10; 15, 22]');
is('A(1, 2)', '2');
is('A \\ [5; 6]', '[-4; 9/2]');
is('[1 -2; 3 4] * [1; 1]', '[-1; 7]');
is('[1 - 2, 3]', '[-1, 3]');
is('[1 2 3] * [4; 5; 6]', '32');
is('[1 2] * [3 4]', /^error: These matrices cannot be multiplied/);
is('eig(A)', '5/2 - sqrt(33)/2 ; 5/2 + sqrt(33)/2');
is('rref([1 2 3; 4 5 6])', '[1, 0, -1; 0, 1, 2]');
is('rank([1 2; 2 4])', '1');
is('inv([1 2; 2 4])', 'error: This matrix has no inverse: its determinant is 0.');
is('inv([a b; c d])', '[d/(a*d - b*c), -b/(a*d - b*c); -c/(a*d - b*c), a/(a*d - b*c)]');

// ---------- graphs ----------
is('plot(sin(x), cos(x), -pi, pi)', `graph sin(x) | cos(x) in x from ${-Math.PI} to ${Math.PI}`);
is('plot(x^2, 2x + 1, -3, 3)', 'graph x^2 | 2*x + 1 in x from -3 to 3');
is('plot(sin(t), t, 0, 1)', 'graph sin(t) in t from 0 to 1');
is('plot(x y)', /^error: A graph needs one unknown; here are x and y/);

// ---------- what is kept ----------
const id = '11111111-1111-4111-8111-000000000001';
const kept = (got: unknown, want: unknown, name: string) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}`}`); };
kept(readSheet(id, { name: 'One', lines: ['x^2 = 4', 'a = 3'], at: 7.9 }), { id, name: 'One', lines: ['x^2 = 4', 'a = 3'], at: 7 }, 'a worksheet');
kept(readSheet('x', { name: 'One', lines: [] }), null, 'no id of ours, no worksheet');
kept(readSheet(id, { name: '', lines: [] }), null, 'no name, no worksheet');
kept(readSheet(id, { name: 'One', lines: ['ok', 7, 'never'] })?.lines, ['ok'], 'lines end at the first that is none');
kept(readSheet(id, { name: 'One', lines: ['a\u0000b'] })?.lines, [], 'no control characters');
kept(readSheet(id, { name: 'One', lines: Array.from({ length: 500 }, () => 'x') })?.lines.length, 300, 'at most 300 lines');
kept(readSheet(id, { name: 'One', lines: Array.from({ length: 100 }, () => 'x'.repeat(1900)) })?.lines.length, 31, 'at most 60,000 characters');

// A line never throws and never takes long, whatever it is.
const t = Date.now();
for (const l of ['((((', ')', '[', '[;]', "'", '=', '==', 'f() = 1', 'solve()', 'plot()', 'int(,)', 'x^x^x^x^x^x', '9^9^9^9', '1e400', 'diff(abs(x))', 'limit(x, x, x)', 'sum(k, k, 1, 1e9)', 'eye(1000)', 'x'.repeat(3000), '(x+1)^(1/2)^(1/2)', 'solve(x^1000 = 2)', 'int(x^x)', '\u0000', '[[1 2] [3 4]]', '-', '2 3', 'i^i', '0^0', '0/0', 'inf - inf', 'solve(0 = 0)', 'solve(1 = 0)']) {
  let o: Out;
  try { o = s.run(l); } catch (e) { failed++; console.log(`FAIL ${JSON.stringify(l.slice(0, 30))} threw ${e}`); continue; }
  said(o);
}
kept(Date.now() - t < 20_000, true, 'odd lines are answered in time');

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
