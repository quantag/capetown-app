// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { clockText, thought, type Game } from './index';
import { chessApply, chessMoves, chessParse, chessStart, inCheck, sqName, type Chess, type ChessMove } from './chess';
import { checkersApply, checkersParse, checkersStart } from './checkers';

/**
 * The record of a finished game of Chess or Checkers as plain text, to keep or to print: who played, how it
 * ended, and every move in the notation players use. It is made on the device from the moves of the game.
 */

/** One chess move the way it is written down: Nf3, exd5, O-O, e8=Q+, Qh4#. `s` is the position before it. */
export function chessSan(s: Chess, m: ChessMove): string {
  const p = s.b[m.from], k = p.toLowerCase(), after = chessApply(s, m, false);
  const end = inCheck(after) ? (chessMoves(after).length ? '+' : '#') : '';
  if (k === 'k' && Math.abs(m.to - m.from) === 2) return (m.to > m.from ? 'O-O' : 'O-O-O') + end;
  const takes = s.b[m.to] !== '' || (k === 'p' && m.to === s.ep);
  const from = sqName(m.from), to = sqName(m.to);
  if (k === 'p') return `${takes ? `${from[0]}x` : ''}${to}${m.promo ? `=${m.promo.toUpperCase()}` : ''}${end}`;
  // Another piece of the same kind that could go there too: say which one moved, by file, else by row, else both.
  const twins = chessMoves(s).filter((x) => x.to === m.to && x.from !== m.from && s.b[x.from] === p).map((x) => sqName(x.from));
  const which = !twins.length ? '' : twins.every((t) => t[0] !== from[0]) ? from[0] : twins.every((t) => t[1] !== from[1]) ? from[1] : from;
  return `${k.toUpperCase()}${which}${takes ? 'x' : ''}${to}${end}`;
}

/** Every move of a game, written down in order. */
export function written(g: Game): string[] {
  if (g.kind === 'chess') {
    let s = chessStart();
    return g.moves.map((t) => { const m = chessParse(t)!, out = chessSan(s, m); s = chessApply(s, m, false); return out; });
  }
  if (g.kind === 'checkers') {
    let s = checkersStart();
    const count = (b: string[]) => b.reduce((n, p) => n + (p ? 1 : 0), 0);
    return g.moves.map((t) => { const m = checkersParse(t)!, n = checkersApply(s, m), out = m.map(sqName).join(count(n.b) < count(s.b) ? ':' : '-'); s = n; return out; });
  }
  return g.moves.slice();
}

export interface SheetHead { title: string; white: string; black: string; result: string; date: Date }
/** The whole record as text. `white` and `black` are the names of the two sides, `result` how the game ended, in words. */
export function moveSheet(g: Game, h: SheetHead): string {
  const w = written(g), two = (n: number) => String(n).padStart(2, '0');
  const day = `${h.date.getFullYear()}-${two(h.date.getMonth() + 1)}-${two(h.date.getDate())}`;
  const wide = Math.max(...w.filter((_, i) => i % 2 === 0).map((x) => x.length), 1), num = String(Math.ceil(w.length / 2)).length;
  const rows: string[] = [];
  for (let i = 0; i < w.length; i += 2) rows.push(`${String(i / 2 + 1).padStart(num)}. ${w[i].padEnd(wide)}  ${w[i + 1] ?? ''}`.trimEnd());
  const th = thought(g);
  return [
    h.title,
    `White: ${h.white}`,
    `Black: ${h.black}`,
    `Date: ${day}`,
    `Result: ${h.result}`,
    ...(th && (th.w || th.b) ? [`Thinking time: White ${clockText(th.w)}, Black ${clockText(th.b)}`] : []),
    '',
    ...rows,
    '',
    'Played in CapeTown',
    '',
  ].join('\n');
}

/** Hands a text to the browser as a file to keep. */
export function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
