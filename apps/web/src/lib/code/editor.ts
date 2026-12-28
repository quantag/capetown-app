// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { EditorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, indentWithTab, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { closeSearchPanel, gotoLine, highlightSelectionMatches, openSearchPanel, search, searchKeymap, searchPanelOpen } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { classHighlighter } from '@lezer/highlight';
import { langById, langOf, type Lang } from './lang';

/**
 * The editor of the code editor: CodeMirror 6 (MIT), put together from its parts. Every open file has a state of its
 * own (text, cursor, steps to undo), and one view shows the state of the file in front. Colours come from the
 * window's style (ui/code.css), so the editor follows Night Mode and the skin.
 */
export { EditorState, EditorView, undo, redo, undoDepth, redoDepth, indentMore, indentLess, openSearchPanel, closeSearchPanel, searchPanelOpen, gotoLine };

/** How a file is indented: with tabs, or with so many spaces. */
export type Indent = 'tab' | 2 | 4 | 8;
export interface Look { wrap: boolean; dark: boolean }

const language = new Compartment(), wrapping = new Compartment(), indenting = new Compartment(), darkness = new Compartment();
const indentOf = (i: Indent): Extension => [indentUnit.of(i === 'tab' ? '\t' : ' '.repeat(i)), EditorState.tabSize.of(i === 'tab' ? 4 : i)];
const darkOf = (dark: boolean): Extension => EditorView.theme({}, { dark });

/** What a file's own text says about its indenting, or the usual for its language. */
export function guessIndent(text: string, lang: Lang): Indent {
  let tabs = 0, two = 0, four = 0;
  for (const line of text.split('\n', 400)) {
    if (line[0] === '\t') tabs++;
    else { const n = /^ +(?=\S)/.exec(line)?.[0].length ?? 0; if (n === 2 || n === 6) two++; else if (n >= 4 && n % 4 === 0) four++; }
  }
  if (tabs > two + four) return 'tab';
  if (two || four) return two >= 1 && two * 3 >= four ? 2 : 4;
  return lang.id === 'go' || lang.id === 'make' ? 'tab' : ['py', 'rust', 'java', 'kotlin', 'cs', 'php', 'cpp', 'swift'].includes(lang.id) ? 4 : 2;
}

export interface Hooks { onChange: (view: EditorView) => void; onMove: (view: EditorView) => void; onSave: () => void }

/** The state of one file. */
export function makeState(text: string, indent: Indent, look: Look, hooks: Hooks): EditorState {
  return EditorState.create({
    doc: text,
    extensions: [
      lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), dropCursor(),
      EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(classHighlighter), bracketMatching(), closeBrackets(),
      autocompletion(), rectangularSelection(), highlightActiveLine(), highlightSelectionMatches(), search({ top: true }),
      // The search line's words with capitals, as the rest of the app writes its buttons.
      EditorState.phrases.of({ next: 'Next', previous: 'Previous', all: 'All', 'match case': 'Match case', regexp: 'Pattern', 'by word': 'Whole words', replace: 'Replace', 'replace all': 'Replace all', close: 'Close', 'Go to line': 'Go to line', go: 'Go' }),
      // A phone must not turn the first letter of a line into a capital, nor "correct" a name.
      EditorView.contentAttributes.of({ autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'The text of the file' }),
      keymap.of([
        { key: 'Mod-s', preventDefault: true, run: () => { hooks.onSave(); return true; } },
        ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, indentWithTab,
      ]),
      // Escape belongs to the editor (it closes the search line or a list of suggestions); it never closes the window
      // under somebody who pressed it by habit.
      Prec.lowest(keymap.of([{ key: 'Escape', run: () => true }])),
      EditorView.updateListener.of((u) => { if (u.docChanged) hooks.onChange(u.view); if (u.docChanged || u.selectionSet) hooks.onMove(u.view); }),
      language.of([]), wrapping.of(look.wrap ? EditorView.lineWrapping : []), indenting.of(indentOf(indent)), darkness.of(darkOf(look.dark)),
    ],
  });
}

/** The same state with another setting. For the file in front the view is given, for one behind it its state. */
type Target = EditorView | EditorState;
const change = (t: Target, c: Compartment, e: Extension): EditorState => {
  if (t instanceof EditorView) { t.dispatch({ effects: c.reconfigure(e) }); return t.state; }
  return t.update({ effects: c.reconfigure(e) }).state;
};
export const withWrap = (t: Target, on: boolean) => change(t, wrapping, on ? EditorView.lineWrapping : []);
export const withIndent = (t: Target, i: Indent) => change(t, indenting, indentOf(i));
export const withDark = (t: Target, dark: boolean) => change(t, darkness, darkOf(dark));
export const withLang = (t: Target, e: Extension) => change(t, language, e);

/** The language of a file: the one chosen by hand, else what its name says. */
export const langFor = (name: string, chosen?: string): Lang => langById(chosen) ?? langOf(name);

/** Where the cursor stands, counted as people count: from 1. */
export function place(s: EditorState): { line: number; col: number; picked: number } {
  const r = s.selection.main, l = s.doc.lineAt(r.head);
  return { line: l.number, col: r.head - l.from + 1, picked: s.selection.ranges.reduce((n, x) => n + x.to - x.from, 0) };
}
/** Puts text where the cursor is, as if it were typed. */
export function typeText(v: EditorView, text: string) { v.dispatch(v.state.replaceSelection(text), { scrollIntoView: true, userEvent: 'input.type' }); }
/** Moves the cursor by one sign. */
export function step(v: EditorView, by: -1 | 1) {
  const r = v.state.selection.main, at = r.empty ? Math.max(0, Math.min(v.state.doc.length, r.head + by)) : by < 0 ? r.from : r.to;
  v.dispatch({ selection: { anchor: at }, scrollIntoView: true });
}
