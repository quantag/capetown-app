// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Key } from './keys';
import { charWidth, clean, split } from './text';

/** A field to type in: letters as people count them, a cursor, several lines. */
export class Input {
  private g: string[] = [];
  at = 0;
  constructor(text = '', private max = 20_000) { this.set(text); }
  get text() { return this.g.join(''); }
  set(t: string) { this.g = split(t); this.at = this.g.length; }
  insert(t: string, oneLine = false) {
    const room = this.max - this.text.length;
    // Joined anew, because what is typed may belong to the letter before it (an accent, the rest of an emoji).
    const before = split(this.g.slice(0, this.at).join('') + clean(t, !oneLine).slice(0, Math.max(0, room)));
    this.g = [...before, ...this.g.slice(this.at)];
    this.at = before.length;
  }
  /** True when the key was one for the field. */
  key(k: string): boolean {
    const word = (d: -1 | 1) => { let i = this.at; const ch = () => this.g[d < 0 ? i - 1 : i]; while (ch() !== undefined && /\s/.test(ch())) i += d; while (ch() !== undefined && !/\s/.test(ch())) i += d; return i; };
    const lineStart = () => { let i = this.at; while (i > 0 && this.g[i - 1] !== '\n') i--; return i; };
    const lineEnd = () => { let i = this.at; while (i < this.g.length && this.g[i] !== '\n') i++; return i; };
    const drop = (a: number, b: number) => { this.g.splice(a, b - a); this.at = a; };
    switch (k) {
      case 'left': this.at = Math.max(0, this.at - 1); return true;
      case 'right': this.at = Math.min(this.g.length, this.at + 1); return true;
      case 'ctrl+left': case 'alt+left': case 'alt+b': this.at = word(-1); return true;
      case 'ctrl+right': case 'alt+right': case 'alt+f': this.at = word(1); return true;
      case 'home': case 'ctrl+a': this.at = lineStart(); return true;
      case 'end': case 'ctrl+e': this.at = lineEnd(); return true;
      case 'backspace': if (this.at) drop(this.at - 1, this.at); return true;
      case 'delete': if (this.at < this.g.length) drop(this.at, this.at + 1); return true;
      case 'ctrl+w': drop(word(-1), this.at); return true;
      case 'ctrl+u': drop(lineStart(), this.at); return true;
      case 'ctrl+k': drop(this.at, lineEnd()); return true;
      default: return false;
    }
  }
  take(k: Key, oneLine = false): boolean {
    if ('text' in k) { this.insert(k.text, oneLine); return true; }
    return 'key' in k && this.key(k.key);
  }
  /** The rows of the field at `w` columns, and where the cursor stands. */
  layout(w: number): { rows: string[]; x: number; y: number } {
    const rows = ['']; let n = 0, x = 0, y = 0;
    this.g.forEach((c, i) => {
      if (i === this.at) { x = n; y = rows.length - 1; }
      if (c === '\n') { rows.push(''); n = 0; return; }
      const k = charWidth(c);
      if (n + k > w) { rows.push(''); n = 0; if (i === this.at) { x = 0; y = rows.length - 1; } }
      rows[rows.length - 1] += c; n += k;
    });
    if (this.at === this.g.length) { if (n >= w) { rows.push(''); n = 0; } x = n; y = rows.length - 1; }
    return { rows, x, y };
  }
}
