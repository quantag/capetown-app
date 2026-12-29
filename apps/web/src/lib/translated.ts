// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The page under a browser's own translation (Chrome, Edge). It takes each piece of text out of the page and puts
 * a <font> with the translated words in its place. React keeps writing to the text that was taken out, so words on
 * the screen would stay old, and the first time it removes or inserts next to such a text the browser refuses and
 * the whole window goes blank.
 *
 * So the page remembers which <font> stands for which texts. Before React touches one of them, or as soon as it has
 * changed one, the texts go back to their place; the browser sees new text there and translates it again.
 */
const texts = new WeakMap<Element, Text[]>();
const fontOf = new WeakMap<Text, Element>();
/** The browser has translated something here. Until then nothing below changes how the page behaves. */
let translated = false;
/** Texts that the page itself has just removed: those must never come back. */
const byPage = new WeakSet<Node>();

const isFont = (n: Node | null): boolean => n instanceof Element && n.localName === 'font';

/** Puts the texts that the <font> of this one stands for back in its place. */
function restore(node: Node) {
  if (!(node instanceof Text) || node.parentNode) return;
  const font = fontOf.get(node); if (!font) return;
  const all = (texts.get(font) ?? []).filter((t) => !t.parentNode && fontOf.get(t) === font);
  texts.delete(font); for (const t of all) fontOf.delete(t);
  if (!font.parentNode) return;
  // Parts of the page that were wrapped together with the words stay.
  const parts = [...font.querySelectorAll('*')].filter((e) => !isFont(e) && isFont(e.parentElement));
  font.replaceWith(all[0], ...parts, ...all.slice(1));
}

/** `node` itself, or what the translation has wrapped it in, as a child of `parent`. */
function childOf(parent: Node, node: Node): Node | null {
  let n: Node | null = node;
  while (n && n.parentNode !== parent) n = n.parentNode;
  return n;
}

export function surviveTranslation() {
  const changed = new MutationObserver((list) => { for (const m of list) restore(m.target); });
  new MutationObserver((list) => {
    for (const m of list) for (const gone of m.removedNodes) {
      // Translated anew, into another language for instance: the new <font> stands for the same texts.
      if (isFont(gone) && !gone.parentNode && texts.has(gone as Element)) {
        const next = [...m.addedNodes].find((n) => isFont(n)) as Element | undefined;
        if (next) { const all = texts.get(gone as Element)!; texts.delete(gone as Element); texts.set(next, all); for (const t of all) fontOf.set(t, next); }
        continue;
      }
      if (!(gone instanceof Text) || gone.parentNode) continue;
      if (byPage.delete(gone)) continue;
      const font = [...m.addedNodes, m.previousSibling, m.nextSibling].find((n) => isFont(n)) as Element | undefined;
      if (!font || (m.target as HTMLElement).isContentEditable) continue;
      translated = true;
      const old = fontOf.get(gone); if (old && old !== font) texts.set(old, (texts.get(old) ?? []).filter((t) => t !== gone));
      const all = texts.get(font) ?? []; if (!all.includes(gone)) all.push(gone);
      texts.set(font, all); fontOf.set(gone, font);
      changed.observe(gone, { characterData: true });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  const remove = Node.prototype.removeChild, insert = Node.prototype.insertBefore;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (translated && child instanceof Node && child.parentNode !== this) {
      restore(child);
      // Words with a link or a sign among them are wrapped together, and then the child lies deeper.
      if (child.parentNode !== this) { if (childOf(this, child)) child.parentNode!.removeChild(child); return child; }
    }
    const r = remove.call(this, child) as T; if (child instanceof Text) byPage.add(child); return r;
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    if (translated && before instanceof Node && before.parentNode !== this) { restore(before); before = childOf(this, before); }
    return insert.call(this, node, before) as T;
  };
}
