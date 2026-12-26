// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { StringDecoder } from 'node:string_decoder';

/** A key by name ('up', 'enter', 'ctrl+o', 'alt+enter' …), typed or pasted text, or the terminal gaining or losing the focus. */
export type Key = { key: string } | { text: string; pasted?: boolean } | { focus: boolean };

const CSI: Record<string, string> = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end', Z: 'backtab', '1~': 'home', '7~': 'home', '4~': 'end', '8~': 'end', '3~': 'delete', '5~': 'pageup', '6~': 'pagedown' };
const PASTE = '\x1b[200~', PASTED = '\x1b[201~';

/** Turns what the terminal sends into keys. A lone Escape is told from the start of a sequence by a short wait. */
export class Keys {
  private dec = new StringDecoder('utf8');
  private buf = '';
  private timer?: ReturnType<typeof setTimeout>;
  constructor(private on: (k: Key) => void, private wait = 40) {}

  feed(b: Buffer) {
    clearTimeout(this.timer);
    this.buf += this.dec.write(b);
    this.run(false);
    if (this.buf && !this.buf.startsWith(PASTE)) this.timer = setTimeout(() => this.run(true), this.wait);
  }

  private run(late: boolean) {
    while (this.buf) {
      const s = this.buf;
      if (s.startsWith(PASTE)) {
        const end = s.indexOf(PASTED);
        if (end < 0) return;
        this.buf = s.slice(end + PASTED.length);
        this.on({ text: s.slice(PASTE.length, end), pasted: true });
        continue;
      }
      if (s[0] === '\x1b') {
        const m = /^\x1b(?:\[([0-9;<?]*)([A-Za-z~])|O([A-Za-z]))/.exec(s);
        if (m) {
          this.buf = s.slice(m[0].length);
          if (m[1] === '' && (m[2] === 'I' || m[2] === 'O')) { this.on({ focus: m[2] === 'I' }); continue; }
          const [num, mod] = (m[1] ?? '').split(';');
          const name = m[3] ? CSI[m[3]] : CSI[m[2] === '~' ? `${num}~` : m[2]];
          if (name) this.on({ key: mod === '3' ? `alt+${name}` : mod === '5' ? `ctrl+${name}` : name });
          continue;
        }
        if (!late && (s.length === 1 || /^\x1b(\[[0-9;<?]*|O)$/.test(s) || PASTE.startsWith(s))) return;
        if (s.length > 1 && s[1] !== '\x1b' && s[1] !== '[') {
          this.buf = s.slice(2);
          this.on({ key: s[1] === '\r' || s[1] === '\n' ? 'alt+enter' : `alt+${s[1]}` });
          continue;
        }
        this.buf = s.slice(1);
        this.on({ key: 'esc' });
        continue;
      }
      const c = s.charCodeAt(0);
      if (c < 32 || c === 127) {
        this.buf = s.slice(1);
        this.on({ key: c === 13 ? 'enter' : c === 9 ? 'tab' : c === 127 || c === 8 ? 'backspace' : c === 10 ? 'newline' : `ctrl+${String.fromCharCode(c + 96)}` });
        continue;
      }
      const t = /^[^\x00-\x1f\x7f]+/.exec(s)![0];
      this.buf = s.slice(t.length);
      this.on({ text: t });
    }
  }
}
