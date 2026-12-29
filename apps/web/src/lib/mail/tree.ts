// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Folder, Role } from './imap';

/**
 * The folders of a mailbox as a tree. A mail server gives a flat list of paths; many servers also put everything under
 * one folder of their own ("INBOX", "[Gmail]"), which says nothing to a person, so what lies there stands at the top.
 */
export interface Node {
  /** Its path in one text: the same on every device, also when the list of folders changes. */
  key: string; name: string; role: Role; kids: Node[];
  /** The folder itself. Undefined: it holds no letters, only other folders. */
  folder?: Folder;
}
export const ORDER: Role[] = ['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash', ''];
const OWN = /^\[(gmail|google mail)\]$/i;

/** The path as it is shown. `own`: the provider's own folder, which stands before the person's. */
export function shownPath(path: string[]): { path: string[]; own: boolean } {
  if (path.length < 2) return { path, own: false };
  if (OWN.test(path[0])) return { path: path.slice(1), own: true };
  return { path: path[0].toUpperCase() === 'INBOX' ? path.slice(1) : path, own: false };
}

export function treeOf(folders: Folder[]): Node[] {
  const top: Node[] = [], at = new Map<string, Node>(), own = new Set<Node>();
  const put = (list: Node[], key: string, name: string): Node => { const n: Node = { key, name, role: '', kids: [] }; at.set(key, n); list.push(n); return n; };
  for (const f of folders) {
    // "[Gmail]" itself: what it holds stands at the top.
    if (f.empty && f.path?.length === 1 && OWN.test(f.path[0])) continue;
    const s = f.role === 'inbox' ? { path: [f.name], own: false } : shownPath(f.path?.length ? f.path : [f.name]);
    // A folder of the person's with the name of one of the provider's stands beside it, not in its place.
    let list = top, key = s.own ? '\u0001' : f.role === 'inbox' ? '\u0002' : '', n: Node | undefined;
    for (const name of s.path) { key += `\n${name}`; n = at.get(key) ?? put(list, key, name); list = n.kids; }
    if (!n) continue;
    n.role = f.role;
    if (!f.empty) n.folder = f;
    if (s.own && s.path.length === 1) own.add(n);
  }
  const rank = (n: Node) => ORDER.indexOf(n.role) * 2 + (own.has(n) ? 0 : 1);
  const sort = (l: Node[]): Node[] => l.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true })).map((n) => { sort(n.kids); return n; });
  // A folder with nothing in it that can't be opened either is of no use.
  const some = (l: Node[]): Node[] => l.filter((n) => { n.kids = some(n.kids); return n.folder || n.kids.length; });
  return sort(some(top));
}
/** Whether this folder lies somewhere below. */
export const holds = (n: Node, id: string): boolean => n.kids.some((k) => k.folder?.id === id || holds(k, id));
/** The rows that are to be seen: what lies in a closed folder is not. */
export const rowsOf = (l: Node[], open: ReadonlySet<string>, deep = 0): { node: Node; deep: number }[] => l.flatMap((node) => [{ node, deep }, ...(open.has(node.key) ? rowsOf(node.kids, open, deep + 1) : [])]);
