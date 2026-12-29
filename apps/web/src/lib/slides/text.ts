// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { baseKeymap, chainCommands, exitCode, toggleMark } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Schema, type DOMOutputSpec, type MarkSpec, type MarkType, type Node } from 'prosemirror-model';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { colour, linkHref, sizePt } from '../paper/model';
import { FONTS, isToken, textFrom, type Align, type Font, type List, type Para } from './model';
import { FAMILY } from './themes';

/**
 * The text of one box while it is edited: the same paragraphs as in ./model.ts, in ProseMirror. A list is a look of a
 * paragraph here (dots or numbers, and how far in), not a block around it, because that is what it is on a slide.
 * What is pasted goes through these rules: only paragraphs and looks come in, no pictures and nothing that runs.
 */
/** A colour for a style: the theme's ones are variables of the slide (ui/SlideView.tsx). */
export const css = (c: string): string => (c[0] === '#' ? c : `var(--s-${c})`);
const ALIGNS = ['center', 'right', 'justify'];
const listOf = (d: HTMLElement): { list: List | null; lvl: number } => {
  const own = d.getAttribute('data-list');
  if (own) return { list: own === 'number' ? 'number' : 'bullet', lvl: Math.max(0, Math.min(4, Number(d.getAttribute('data-lvl')) || 0)) };
  let list: List | null = null, deep = -1;
  for (let p: HTMLElement | null = d; p; p = p.parentElement) if (p.tagName === 'UL' || p.tagName === 'OL') { list ??= p.tagName === 'OL' ? 'number' : 'bullet'; deep++; }
  return { list, lvl: Math.max(0, Math.min(4, deep)) };
};
const marks: Record<string, MarkSpec> = {
  link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (d) => { const href = linkHref((d as HTMLElement).getAttribute('href')); return href ? { href } : false; } }], toDOM: (m): DOMOutputSpec => ['a', { href: m.attrs.href, rel: 'noopener noreferrer nofollow', target: '_blank' }, 0] },
  strong: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (d) => (d as HTMLElement).style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[6-9]\d\d)$/.test(v as string) && null }], toDOM: (): DOMOutputSpec => ['strong', 0] },
  em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: (): DOMOutputSpec => ['em', 0] },
  underline: { parseDOM: [{ tag: 'u' }], toDOM: (): DOMOutputSpec => ['u', 0] },
  strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: (): DOMOutputSpec => ['s', 0] },
  // Colours, sizes and letters of a web page or another program do not come with pasted text: only our own do.
  color: { attrs: { c: {} }, parseDOM: [{ tag: 'span[data-c]', getAttrs: (d) => { const v = (d as HTMLElement).dataset.c!, c = isToken(v) ? v : colour(v); return c ? { c } : false; } }], toDOM: (m): DOMOutputSpec => ['span', { 'data-c': m.attrs.c, style: `color:${css(m.attrs.c)}` }, 0] },
  size: { attrs: { pt: {} }, parseDOM: [{ tag: 'span[data-pt]', getAttrs: (d) => { const pt = sizePt(Number((d as HTMLElement).dataset.pt)); return pt ? { pt } : false; } }], toDOM: (m): DOMOutputSpec => ['span', { 'data-pt': m.attrs.pt, style: sizeStyle(m.attrs.pt) }, 0] },
  font: { attrs: { f: {} }, parseDOM: [{ tag: 'span[data-f]', getAttrs: (d) => { const f = (d as HTMLElement).dataset.f as Font; return FONTS.includes(f) ? { f } : false; } }], toDOM: (m): DOMOutputSpec => ['span', { 'data-f': m.attrs.f, style: `font-family:${FAMILY[m.attrs.f as Font]}` }, 0] },
};
/** Points on a slide of 96 units to the inch; `--s-fit` makes text smaller that does not fit its box. */
export const sizeStyle = (pt: number): string => `font-size:calc(${Math.round(pt * 400) / 300}px * var(--s-fit, 1))`;
export const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: {
      content: 'inline*', attrs: { align: { default: null }, list: { default: null }, lvl: { default: 0 } },
      parseDOM: [
        { tag: 'li p', priority: 60, getAttrs: (d) => ({ align: null, ...listOf(d as HTMLElement) }) },
        ...['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'div', 'td'].map((tag) => ({ tag, priority: tag === 'li' ? 55 : 50, getAttrs: (d: HTMLElement | string) => { const e = d as HTMLElement; if ((tag === 'div' || tag === 'li') && e.querySelector('p,div,li,h1,h2,h3')) return false; const a = e.style.textAlign; return { align: ALIGNS.includes(a) ? a : null, ...listOf(e) }; } })),
      ],
      toDOM: (n): DOMOutputSpec => ['p', paraLook(n.attrs as Para['attrs']), 0],
    },
    text: { group: 'inline' },
    hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: (): DOMOutputSpec => ['br'] },
  },
  marks,
});
/** What a paragraph's element carries, in the editor and where a slide is only shown. */
export const paraLook = (a: Para['attrs']): Record<string, string> => ({ ...(a.align ? { style: `text-align:${a.align}` } : {}), ...(a.list ? { 'data-list': a.list, 'data-lvl': String(a.lvl) } : {}) });

const N = schema.nodes, M = schema.marks;
/** Enter: a new paragraph like this one. In a list, Enter on an empty line first goes one level out, then ends the list. */
const enter: Command = (state, dispatch) => {
  const { $from, $to } = state.selection, a = $from.parent.attrs as Para['attrs'];
  if (state.selection.empty && a.list && !$from.parent.content.size) { dispatch?.(state.tr.setNodeMarkup($from.before(), undefined, a.lvl > 0 ? { ...a, lvl: a.lvl - 1 } : { ...a, list: null })); return true; }
  if (dispatch) { const tr = state.tr; if (!state.selection.empty) tr.delete($from.pos, $to.pos); const keep = state.storedMarks ?? $from.marks(); tr.split(tr.mapping.map($from.pos), 1, [{ type: N.paragraph, attrs: a }]); tr.setStoredMarks(keep); dispatch(tr.scrollIntoView()); }
  return true;
};
const each = (state: EditorState, f: (n: Node, pos: number) => void) => state.doc.nodesBetween(state.selection.from, state.selection.to, (n, pos) => { if (n.type === N.paragraph) f(n, pos); return false; });
const change = (f: (a: Para['attrs']) => Para['attrs']): Command => (state, dispatch) => { if (dispatch) { const tr = state.tr; each(state, (n, pos) => { tr.setNodeMarkup(pos, undefined, f(n.attrs as Para['attrs'])); }); dispatch(tr); } return true; };
const inner = (by: number): Command => (state, dispatch) => { const l = (state.selection.$from.parent.attrs as Para['attrs']).list; if (!l) return true; return change((a) => ({ ...a, lvl: Math.max(0, Math.min(4, a.lvl + by)) }))(state, dispatch); };
const backspace: Command = (state, dispatch) => { const { $from, empty } = state.selection, a = $from.parent.attrs as Para['attrs']; if (!empty || $from.parentOffset || !a.list) return false; dispatch?.(state.tr.setNodeMarkup($from.before(), undefined, a.lvl ? { ...a, lvl: a.lvl - 1 } : { ...a, list: null })); return true; };
const lineBreak: Command = chainCommands(exitCode, (state, dispatch) => { dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; });

export const paras = (d: Node): Para[] => textFrom((d.toJSON() as { content?: unknown }).content);
export function stateOf(text: Para[], all: boolean): EditorState {
  const doc = schema.nodeFromJSON({ type: 'doc', content: textFrom(text).map((p) => ({ ...p, attrs: { ...p.attrs } })) });
  const s = EditorState.create({ doc, plugins: [history({ depth: 200 }), keymap({ 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo, 'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-u': toggleMark(M.underline), Enter: enter, 'Shift-Enter': lineBreak, Tab: inner(1), 'Shift-Tab': inner(-1), Backspace: backspace }), keymap(baseKeymap)] });
  const a = TextSelection.atStart(doc), z = TextSelection.atEnd(doc);
  return s.apply(s.tr.setSelection(all ? TextSelection.create(doc, a.from, z.to) : z));
}

// ---------- looks: of the text being edited, or of a whole box ----------
export type Flag = 'strong' | 'em' | 'underline' | 'strike';
export interface Look { flags: Record<Flag, boolean>; color: string | null; pt: number | null; font: Font | null; align: Align | null; list: List | null; href: string | null; range: boolean }
export function lookAt(state: EditorState): Look {
  const { $from, from, to, empty } = state.selection, here = state.storedMarks ?? $from.marks();
  const mark = (t: MarkType) => { if (empty) return t.isInSet(here); let got: ReturnType<typeof t.create> | undefined; state.doc.nodesBetween(from, to, (n) => { if (!got && n.isText) got = t.isInSet(n.marks) || undefined; return !got; }); return got; };
  const on = (t: MarkType) => (empty ? !!t.isInSet(here) : state.doc.rangeHasMark(from, to, t)), a = $from.parent.attrs as Para['attrs'];
  return { flags: { strong: on(M.strong), em: on(M.em), underline: on(M.underline), strike: on(M.strike) }, color: mark(M.color)?.attrs.c ?? null, pt: mark(M.size)?.attrs.pt ?? null, font: mark(M.font)?.attrs.f ?? null, align: a.align ?? null, list: a.list ?? null, href: mark(M.link)?.attrs.href ?? null, range: !empty };
}
/** The look of a box that is not being edited: what all of its text has. */
export function lookOf(text: Para[]): Look { const doc = schema.nodeFromJSON({ type: 'doc', content: text.map((p) => ({ ...p, attrs: { ...p.attrs } })) }); const s = EditorState.create({ doc }); return lookAt(s.apply(s.tr.setSelection(TextSelection.between(doc.resolve(0), doc.resolve(doc.content.size))))); }
/** Changes all text of a box as if it were selected. */
export function onAll(text: Para[], c: Command): Para[] { let s = EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content: text.map((p) => ({ ...p, attrs: { ...p.attrs } })) }) }); s = s.apply(s.tr.setSelection(TextSelection.between(s.doc.resolve(0), s.doc.resolve(s.doc.content.size)))); c(s, (tr) => { s = s.apply(tr); }); return paras(s.doc); }

const setMark = (t: MarkType, attrs: Record<string, unknown> | null): Command => (state, dispatch) => {
  const { from, to, empty, $from } = state.selection;
  if (dispatch) { let tr = state.tr; if (empty) { const rest = t.removeFromSet(state.storedMarks ?? $from.marks()); tr = tr.setStoredMarks(attrs ? t.create(attrs).addToSet(rest) : rest); } else { tr = tr.removeMark(from, to, t); if (attrs) tr = tr.addMark(from, to, t.create(attrs)); } dispatch(tr); }
  return true;
};
export const flag = (f: Flag, on?: boolean): Command => (on === undefined ? toggleMark(M[f]) : setMark(M[f], on ? {} : null));
export const inColour = (c: string | null) => setMark(M.color, c ? { c } : null);
export const inSize = (pt: number | null) => setMark(M.size, pt ? { pt } : null);
export const inFont = (f: Font | null) => setMark(M.font, f ? { f } : null);
export const aligned = (align: Align | null) => change((a) => ({ ...a, align }));
export const listed = (list: List | null) => change((a) => ({ ...a, list }));
export const linked = (href: string | null): Command => (state, dispatch) => {
  const { from, to, empty } = state.selection;
  if (!empty || !href) return setMark(M.link, href ? { href } : null)(state, dispatch);
  dispatch?.(state.tr.insert(from, schema.text(href, [M.link.create({ href })])).setMeta('at', to)); return true;
};
export { redo, undo };
