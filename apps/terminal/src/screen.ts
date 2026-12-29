// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { charWidth, clean, split } from './text';

/** A piece of a line: text and how it looks. */
export interface Bit { t: string; s?: Style }
export type Style = 'dim' | 'bold' | 'me' | 'name' | 'bar' | 'barbold' | 'sel' | 'warn' | 'accent' | 'badge' | 'pick';
export type Line = Bit[];

const PLAIN = process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== '';
const LOOK: Record<Style, string> = PLAIN
  ? { dim: '2', bold: '1', me: '1', name: '1', bar: '7', barbold: '7;1', sel: '7', warn: '1', accent: '1', badge: '7', pick: '7' }
  : { dim: '2', bold: '1', me: '1;38;5;37', name: '1;38;5;173', bar: '48;5;236;38;5;252', barbold: '48;5;236;1;38;5;255', sel: '48;5;30;38;5;255', warn: '1;38;5;214', accent: '38;5;37', badge: '48;5;37;1;38;5;16', pick: '48;5;238;38;5;255' };

/** Exactly `w` columns: cut or filled up. Every text passes clean() here, whatever was done to it before. */
export function render(line: Line, w: number, fillStyle?: Style): string {
  let out = '', n = 0;
  for (const b of line) {
    let t = '';
    for (const g of split(clean(b.t))) {
      const k = charWidth(g);
      if (n + k > w) break;
      t += g; n += k;
    }
    // In a chosen line the piece's own look goes over that of the line, so that the line is marked from edge to edge.
    const look = [fillStyle, b.s].filter((s) => s !== undefined).map((s) => LOOK[s]).join(';');
    if (t) out += look ? `\x1b[${look}m${t}\x1b[0m` : t;
    if (n >= w) break;
  }
  const rest = ' '.repeat(Math.max(0, w - n));
  return out + (rest && fillStyle ? `\x1b[${LOOK[fillStyle]}m${rest}\x1b[0m` : rest);
}

/** The terminal's second screen, so that what was there before comes back at the end. */
export class Screen {
  private shown: string[] = [];
  private on = false;
  constructor(private out: NodeJS.WriteStream = process.stdout) {}
  get cols() { return Math.max(20, this.out.columns || 80); }
  get rows() { return Math.max(6, this.out.rows || 24); }
  open() {
    this.on = true;
    // Second screen, no line wrapping, tell the focus, mark pasted text.
    this.out.write('\x1b[?1049h\x1b[?7l\x1b[?1004h\x1b[?2004h\x1b[2J');
  }
  close() {
    if (!this.on) return;
    this.on = false;
    this.out.write('\x1b[?2004l\x1b[?1004l\x1b[?7h\x1b[?25h\x1b[0m\x1b]0;\x07\x1b[?1049l');
  }
  clear() { this.shown = []; if (this.on) this.out.write('\x1b[2J'); }
  /** Writes only the rows that changed. Each row was made by render(). */
  draw(rows: string[], cursor: { x: number; y: number } | null) {
    if (!this.on) return;
    let s = '';
    rows.forEach((r, i) => { if (this.shown[i] !== r) s += `\x1b[${i + 1};1H${r}`; });
    this.shown = rows;
    this.out.write(`\x1b[?2026h\x1b[?25l${s}${cursor ? `\x1b[${cursor.y + 1};${cursor.x + 1}H\x1b[?25h` : ''}\x1b[?2026l`);
  }
  title(t: string) { if (this.on) this.out.write(`\x1b]0;${clean(t)}\x07`); }
  bell() { if (this.on) this.out.write('\x07'); }
}
