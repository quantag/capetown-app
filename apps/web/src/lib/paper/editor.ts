// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { baseKeymap, chainCommands, exitCode, toggleMark } from 'prosemirror-commands';
import { gapCursor } from 'prosemirror-gapcursor';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Fragment, type MarkType, type Node, type NodeType } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, NodeSelection, TextSelection, type Command, type Plugin } from 'prosemirror-state';
import { addRowAfter, columnResizing, goToNextCell, isInTable, tableEditing } from 'prosemirror-tables';
import { docFrom, fromText, plainText, type Align, type PNode } from './model';
import { schema } from './schema';

/** The editor's side of a document: its state with the keys people know, and the changes the buttons make. */
const { nodes: N, marks: M } = schema;

/** A document as the editor holds it. One that does not fit (it should, after ./model.ts checked it) comes as plain text. */
export function nodeOf(doc: PNode): Node {
  try { const n = schema.nodeFromJSON(docFrom(doc) ?? { type: 'doc', content: [{ type: 'paragraph' }] }); n.check(); return n; } catch (e) {
    console.warn('a document did not fit the editor', e);
    return schema.nodeFromJSON(fromText(plainText(doc)));
  }
}

const inList = (state: EditorState): { node: Node; pos: number } | null => {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) { const n = $from.node(d); if (n.type === N.bullet_list || n.type === N.ordered_list) return { node: n, pos: $from.before(d) }; if (n.type === N.table_cell || n.type === N.table_header) return null; }
  return null;
};
/** Backspace at the start of an item takes it out of the list, as people expect, before it joins the item above. */
const outOfList: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.depth < 2 || $from.node(-1).type !== N.list_item || $from.index(-1) !== 0) return false;
  return liftListItem(N.list_item)(state, dispatch);
};
/** Tab in the last cell of a table begins a new row, as in other word processors. */
const nextRow: Command = (state, dispatch, view) => {
  if (!isInTable(state)) return false;
  if (dispatch) { addRowAfter(state, dispatch); if (view) goToNextCell(1)(view.state, view.dispatch); }
  return true;
};
const tab: Command = (state, dispatch) => { if (dispatch) dispatch(state.tr.replaceSelectionWith(schema.text('\t'), true).scrollIntoView()); return true; };
export const pageBreak: Command = (state, dispatch) => {
  const { $from } = state.selection;
  // Only between the blocks of the page itself: not inside a list or a table.
  if ($from.depth !== 1) return false;
  if (dispatch) { const at = $from.after(1), tr = state.tr.insert(at, [N.page_break.create(), ...(at === state.doc.content.size ? [N.paragraph.create()] : [])]); dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1))).scrollIntoView()); }
  return true;
};
const lineBreak: Command = chainCommands(exitCode, (state, dispatch) => { if (dispatch) dispatch(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; });

export function plugins(): Plugin[] {
  return [
    history({ depth: 300 }),
    keymap({
      'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo,
      'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-u': toggleMark(M.underline),
      Enter: splitListItem(N.list_item), 'Shift-Enter': lineBreak, 'Mod-Enter': pageBreak,
      Tab: chainCommands(goToNextCell(1), nextRow, sinkListItem(N.list_item), tab), 'Shift-Tab': chainCommands(goToNextCell(-1), liftListItem(N.list_item), () => true),
      Backspace: outOfList,
    }),
    keymap(baseKeymap),
    gapCursor(),
    columnResizing({ cellMinWidth: 30 }),
    tableEditing(),
  ];
}
export const stateOf = (doc: PNode): EditorState => EditorState.create({ doc: nodeOf(doc), plugins: plugins() });

// ---------- what the buttons read ----------
export interface Now {
  marks: Record<string, boolean>; color: string | null; back: string | null; pt: number | null; font: string | null; href: string | null;
  block: 'paragraph' | 'h1' | 'h2' | 'h3'; align: Align | null; list: 'bullet' | 'ordered' | null; table: boolean; image: { w: number; h: number } | null; top: boolean; range: boolean;
}
export function now(state: EditorState): Now {
  const { $from, from, to, empty } = state.selection, stored = state.storedMarks ?? $from.marks();
  const mark = (t: MarkType) => (empty ? stored.find((m) => m.type === t) : (() => { let found: ReturnType<typeof t.create> | undefined; state.doc.nodesBetween(from, to, (n) => { if (!found && n.isInline) found = n.marks.find((m) => m.type === t); return !found; }); return found; })());
  const has = (t: MarkType) => (empty ? !!t.isInSet(stored) : state.doc.rangeHasMark(from, to, t));
  const block = $from.parent, l = inList(state), sel = state.selection;
  const im = sel instanceof NodeSelection && sel.node.type === N.image ? sel.node : null;
  return {
    marks: { strong: has(M.strong), em: has(M.em), underline: has(M.underline), strike: has(M.strike), sup: has(M.sup), sub: has(M.sub) },
    color: mark(M.color)?.attrs.c ?? null, back: mark(M.back)?.attrs.c ?? null, pt: mark(M.size)?.attrs.pt ?? null, font: mark(M.font)?.attrs.f ?? null, href: mark(M.link)?.attrs.href ?? null,
    block: block.type === N.heading ? `h${block.attrs.level}` as Now['block'] : 'paragraph', align: block.isTextblock ? block.attrs.align : null,
    list: l ? (l.node.type === N.bullet_list ? 'bullet' : 'ordered') : null, table: isInTable(state), image: im ? { w: im.attrs.w, h: im.attrs.h } : null, top: $from.depth === 1, range: !empty,
  };
}

// ---------- what the buttons do ----------
/** Gives the selected text a look with a value (a colour, a size), or takes that look away. */
export const setMark = (type: MarkType, attrs: Record<string, unknown> | null): Command => (state, dispatch) => {
  const { from, to, empty, $from } = state.selection;
  if (dispatch) {
    let tr = state.tr;
    if (empty) { const rest = type.removeFromSet(state.storedMarks ?? $from.marks()); tr = tr.setStoredMarks(attrs ? type.create(attrs).addToSet(rest) : rest); }
    else { tr = tr.removeMark(from, to, type); if (attrs) tr = tr.addMark(from, to, type.create(attrs)); }
    dispatch(tr.scrollIntoView());
  }
  return true;
};
const textblocks = (state: EditorState, f: (n: Node, pos: number) => void) => { const { from, to } = state.selection; state.doc.nodesBetween(from, to, (n, pos) => { if (n.isTextblock) { f(n, pos); return false; } return true; }); };
export const setBlock = (level: 0 | 1 | 2 | 3): Command => (state, dispatch) => {
  if (dispatch) { const tr = state.tr; textblocks(state, (n, pos) => { tr.setNodeMarkup(pos, level ? N.heading : N.paragraph, level ? { level, align: n.attrs.align } : { align: n.attrs.align }); }); dispatch(tr.scrollIntoView()); }
  return true;
};
export const setAlign = (align: Align | null): Command => (state, dispatch) => {
  if (dispatch) { const tr = state.tr; textblocks(state, (n, pos) => { tr.setNodeMarkup(pos, undefined, { ...n.attrs, align }); }); dispatch(tr.scrollIntoView()); }
  return true;
};
/** Into a list, out of it when it is that list already, or from one kind of list to the other. */
export const toggleList = (type: NodeType): Command => (state, dispatch) => {
  const l = inList(state);
  if (!l) return wrapInList(type)(state, dispatch);
  if (l.node.type === type) return liftListItem(N.list_item)(state, dispatch);
  if (dispatch) dispatch(state.tr.setNodeMarkup(l.pos, type, type === N.ordered_list ? { start: 1 } : null));
  return true;
};
export const clearLooks: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  if (dispatch) dispatch(empty ? state.tr.setStoredMarks([]) : state.tr.removeMark(from, to));
  return true;
};
/** A link on the selected text; with nothing selected the address itself is written. Null takes the link away, from all of it. */
export const setLink = (href: string | null): Command => (state, dispatch) => {
  const { from, to, empty, $from } = state.selection;
  if (dispatch) {
    let tr = state.tr;
    if (!href) {
      let a = from, b = to;
      if (empty) { const here = M.link.isInSet($from.marks()); if (here) { const start = $from.start(); let i = $from.index(), off = $from.parentOffset - $from.textOffset; while (i > 0 && here.isInSet($from.parent.child(i - 1).marks)) { i--; off -= $from.parent.child(i).nodeSize; } a = start + off; b = a; for (let j = i; j < $from.parent.childCount && here.isInSet($from.parent.child(j).marks); j++) b += $from.parent.child(j).nodeSize; } }
      tr = tr.removeMark(a, b, M.link);
    } else if (empty) tr = tr.replaceSelectionWith(schema.text(href, [M.link.create({ href })]), false);
    else tr = tr.removeMark(from, to, M.link).addMark(from, to, M.link.create({ href }));
    dispatch(tr.scrollIntoView());
  }
  return true;
};
export const insertImage = (attrs: { src: string; w: number; h: number; alt: string }): Command => (state, dispatch) => {
  if (dispatch) dispatch(state.tr.replaceSelectionWith(N.image.create(attrs), false).scrollIntoView());
  return true;
};
export const sizeImage = (w: number): Command => (state, dispatch) => {
  const sel = state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type !== N.image) return false;
  if (dispatch) { const a = sel.node.attrs, tr = state.tr.setNodeMarkup(sel.from, undefined, { ...a, w: Math.round(w), h: Math.max(8, Math.round(a.h * w / a.w)) }); dispatch(tr.setSelection(NodeSelection.create(tr.doc, sel.from))); }
  return true;
};
export const insertTable = (rows: number, cols: number): Command => (state, dispatch) => {
  const { $from } = state.selection;
  if (isInTable(state)) return false;
  if (dispatch) {
    const cell = () => N.table_cell.createAndFill()!, table = N.table.create(null, Fragment.from(Array.from({ length: rows }, () => N.table_row.create(null, Fragment.from(Array.from({ length: cols }, cell))))));
    // After the block the cursor is in; an empty paragraph gives its place to the table.
    const depth = $from.depth, emptyPara = depth > 0 && $from.parent.type === N.paragraph && !$from.parent.content.size;
    let tr = state.tr, at: number;
    if (depth === 0) { at = $from.pos; tr = tr.insert(at, table); } else if (emptyPara) { at = $from.before(depth); tr = tr.replaceWith(at, $from.after(depth), table); } else { at = $from.after(depth); tr = tr.insert(at, table); }
    if (at + table.nodeSize === tr.doc.resolve(at).end() && tr.doc.resolve(at).depth === 0) tr = tr.insert(at + table.nodeSize, N.paragraph.create());
    dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 3))).scrollIntoView());
  }
  return true;
};
export { addRowAfter };
export { addColumnAfter, addColumnBefore, addRowBefore, deleteColumn, deleteRow, deleteTable, mergeCells, splitCell, toggleHeaderRow } from 'prosemirror-tables';
export { redo, undo, redoDepth, undoDepth } from 'prosemirror-history';
export { toggleMark } from 'prosemirror-commands';
export { schema };
