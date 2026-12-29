// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type PointerEvent as Ptr, type ReactNode } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './ssh.css';

/**
 * The screen of a terminal, for the SSH client and for PC: xterm.js, the keys a phone's keyboard has not, and pasting.
 * Where the bytes go is the business of whoever shows it.
 */
const enc = new TextEncoder();
/** After the end of a line: a program that took the whole screen, or the mouse, would leave the terminal in that state. */
export const LEAVE = '\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?25h\x1b[0m\r\n';
const COLOURS = { background: '#10151b', foreground: '#dfe6ec', cursor: '#7fd6c9', cursorAccent: '#10151b', selectionBackground: '#35506a', black: '#1b232c', red: '#f0716b', green: '#7cc77f', yellow: '#e5c268', blue: '#6aaef0', magenta: '#c792ea', cyan: '#62cfc6', white: '#d5dde4', brightBlack: '#6d7b89', brightRed: '#ff8f89', brightGreen: '#9be09d', brightYellow: '#f5d98a', brightBlue: '#8cc4ff', brightMagenta: '#dcb0f7', brightCyan: '#86e6de', brightWhite: '#ffffff' };
/**
 * Text from the clipboard as it may go to a terminal: without control characters, which a page can hide in what one
 * copies from it (they would press keys, or end the paste early so that the rest runs), and without the line end after a
 * single line, so that a copied command waits for Enter.
 */
export function pasteText(text: string): string {
  const t = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
  return /^[^\n]*\n+$/.test(t) ? t.replace(/\n+$/, '') : t;
}

/** The keys a phone's keyboard has not. Arrows, Home and End depend on what the program in the terminal has asked for. */
const KEYS: [string, string, string][] = [['Esc', '\x1b', 'Escape'], ['Tab', '\t', 'Tab'], ['ctrl', '', 'Ctrl'], ['alt', '', 'Alt'], ['←', 'D', 'Left'], ['↑', 'A', 'Up'], ['↓', 'B', 'Down'], ['→', 'C', 'Right'], ['/', '/', 'Slash'], ['|', '|', 'Pipe'], ['-', '-', 'Minus'], ['~', '~', 'Tilde'], ['Home', 'H', 'Home'], ['End', 'F', 'End'], ['PgUp', '\x1b[5~', 'Page up'], ['PgDn', '\x1b[6~', 'Page down']];

/** `term` is filled in here. `children`: what stands between the screen and the keys (the state of the line). */
export function TermScreen({ term, open, shown, focus, write, resize, children }: { term: MutableRefObject<Terminal | null>; open: boolean; shown: boolean; focus: boolean; write: (b: Uint8Array) => void; resize: (cols: number, rows: number) => void; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), fit = useRef<FitAddon | null>(null), api = useRef({ write, resize, open });
  api.current = { write, resize, open };
  const [held, setHeld] = useState({ ctrl: false, alt: false });
  /** Several lines that wait for a yes, or `hand`: the browser did not give the clipboard, so the person pastes into a field. */
  const [pasting, setPasting] = useState<{ text: string; hand?: string } | null>(null);
  const heldR = useRef(held); heldR.current = held;
  useEffect(() => { if (!open) { setPasting(null); setHeld({ ctrl: false, alt: false }); } }, [open]);

  const type = (text: string) => {
    const h = heldR.current;
    if ((h.ctrl || h.alt) && text.length === 1) {
      if (h.ctrl) { const c = text.toUpperCase().charCodeAt(0); if (c >= 63 && c <= 95) text = c === 63 ? '\x7f' : String.fromCharCode(c & 31); else if (text === ' ') text = '\0'; }
      if (h.alt) text = `\x1b${text}`;
      setHeld({ ctrl: false, alt: false });
    }
    api.current.write(enc.encode(text));
  };

  const put = (text: string) => { setPasting(null); setHeld({ ctrl: false, alt: false }); heldR.current = { ctrl: false, alt: false }; term.current?.paste(text); };
  /** Everything that is pasted comes through here. A program that knows about pasting (most shells do) gets it as one piece; for others each line end is an Enter, so that is asked first. */
  const insert = (raw: string) => {
    const text = pasteText(raw);
    if (!text || !api.current.open) return;
    if (text.includes('\n') && !term.current?.modes.bracketedPasteMode) setPasting({ text }); else put(text);
  };

  // The screen of the terminal stays through a new connection, so what was there can still be read.
  useEffect(() => {
    const t = new Terminal({ theme: COLOURS, fontFamily: 'ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace', fontSize: innerWidth < 500 ? 12 : 14, lineHeight: 1.15, cursorBlink: true, scrollback: 5000, macOptionIsMeta: true,
      // A link that a server's output hides behind other words is not opened from here.
      linkHandler: { activate: () => {} } });
    const f = new FitAddon(); t.loadAddon(f); t.open(box.current!);
    term.current = t; fit.current = f;
    t.onData(type);
    t.onBinary((s) => api.current.write(Uint8Array.from(s, (c) => c.charCodeAt(0))));
    t.onResize(({ cols, rows }) => api.current.resize(cols, rows));
    // Ctrl+C with a selection copies, as people expect on Windows; Ctrl+V is left to the browser, which pastes.
    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown' || !e.ctrlKey || e.altKey || e.metaKey) return true;
      const k = e.key.toLowerCase();
      if (k === 'c' && (e.shiftKey || t.hasSelection())) { e.preventDefault(); if (t.hasSelection()) { navigator.clipboard.writeText(t.getSelection()).catch(() => {}); t.clearSelection(); } return false; }
      return k !== 'v';
    });
    // Before xterm.js, which would send the text as it is.
    const onPaste = (e: ClipboardEvent) => { e.preventDefault(); e.stopPropagation(); insert(e.clipboardData?.getData('text/plain') ?? ''); };
    box.current!.addEventListener('paste', onPaste, true);
    // When the phone's keyboard comes up the screen gets shorter: the line being typed stays in sight.
    const size = () => { if (!box.current?.offsetParent) return; f.fit(); if (document.documentElement.classList.contains('kb-open')) t.scrollToBottom(); };
    const o = new ResizeObserver(size); o.observe(box.current!); size();
    return () => { o.disconnect(); t.dispose(); term.current = null; };
  }, []);
  useLayoutEffect(() => { if (shown) fit.current?.fit(); }, [shown]);
  useEffect(() => { if (focus && open && !pasting) term.current?.focus(); }, [focus, open, pasting]);

  const hold = (e: Ptr) => e.preventDefault(); // the keyboard of the phone stays up
  const press = (label: string, code: string) => {
    if (label === 'ctrl' || label === 'alt') return setHeld((h) => ({ ...h, [label]: !h[label as 'ctrl' | 'alt'] }));
    type(/^[A-H]$/.test(code) ? `\x1b${term.current?.modes.applicationCursorKeysMode ? 'O' : '['}${code}` : code);
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) insert(text); else setPasting({ text: '', hand: 'There is no text in the clipboard.' });
    } catch { setPasting({ text: '', hand: 'The browser did not hand over the clipboard. Press and hold in the field and choose Paste.' }); }
  };
  return <>
      <div className="sxscreen" ref={box} />
      {children}
      {open && (
        <div className="sxkeys" role="toolbar" aria-label="Keys">
          <button className="sxpaste" name="ssh-paste" onPointerDown={hold} onClick={paste}>Paste</button>
          {KEYS.map(([label, code, say]) => <button key={label} aria-label={say} aria-pressed={label in held ? held[label as 'ctrl' | 'alt'] : undefined} className={label in held && held[label as 'ctrl' | 'alt'] ? 'on' : ''} onPointerDown={hold} onClick={() => press(label, code)}>{label === 'ctrl' ? 'Ctrl' : label === 'alt' ? 'Alt' : label}</button>)}
        </div>
      )}
      {pasting && shown && (pasting.hand
        ? <Ask onClose={() => setPasting(null)}>
          <b>Paste</b>
          <p className="small muted">{pasting.hand}</p>
          <textarea name="ssh-pastefield" autoFocus rows={5} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pasting.text} onChange={(e) => setPasting({ ...pasting, text: e.target.value })} />
          <button name="ssh-pasteyes" disabled={!pasting.text} onClick={() => insert(pasting.text)}>Continue</button>
          <button className="secondary" name="ssh-pasteno" onClick={() => setPasting(null)}>Cancel</button>
        </Ask>
        : <Ask onClose={() => setPasting(null)}>
          <b>Paste {pasting.text.replace(/\n$/, '').split('\n').length} lines?</b>
          <p className="small muted">The program in this terminal takes each line as if you had pressed Enter after it, so commands run at once.</p>
          <pre className="sxpasted">{pasting.text}</pre>
          {/* Many press Enter right after pasting: that must not be the yes. */}
          <button name="ssh-pasteyes" onClick={() => put(pasting.text)}>Paste</button>
          <button className="secondary" name="ssh-pasteno" autoFocus onClick={() => setPasting(null)}>Cancel</button>
        </Ask>)}
  </>;
}
/** A question over a terminal or a page of its tool. */
export const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="backdrop top sxask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm" onClick={(e) => e.stopPropagation()}>{children}</div></div>
);
