// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Diff, Row } from './diff';
import type { CommitInfo } from './types';

/** The repository that Git shows on the public pages: made up, held in the page, connected to nothing. */
export interface ExFile { path: string; text: string }
export interface ExChange { path: string; kind: 'changed' | 'new' | 'gone'; diff: Diff }
const rows = (text: string, a = 1, b = 1): Diff => {
  const out: Row[] = [];
  let added = 0, removed = 0;
  for (const l of text.split('\n')) { const k = l[0] as Row['k'], t = l.slice(1); if (k === '+') { out.push({ k, t, b: b++ }); added++; } else if (k === '-') { out.push({ k, t, a: a++ }); removed++; } else out.push({ k: ' ', t, a: a++, b: b++ }); }
  return { rows: out, added, removed };
};
export const NAME = 'weather-station', FROM = 'example/weather-station', BRANCH = 'main';
export const FILES: ExFile[] = [
  { path: 'README.md', text: '# Weather station\n\nReads a thermometer every minute and draws the day as a line.\n' },
  { path: 'src/read.py', text: 'def celsius(raw):\n    """The sensor counts in sixteenths of a degree."""\n    return round(raw / 16, 1)\n' },
  { path: 'src/draw.py', text: 'def line(values, width=60):\n    low, high = min(values), max(values)\n    span = (high - low) or 1\n    return [int((v - low) / span * width) for v in values]\n' },
  { path: 'tests/test_read.py', text: 'from src.read import celsius\n\ndef test_zero():\n    assert celsius(0) == 0\n' },
];
export const CHANGES: ExChange[] = [
  { path: 'src/draw.py', kind: 'changed', diff: rows(' def line(values, width=60):\n     low, high = min(values), max(values)\n-    return [int((v - low) / (high - low) * width) for v in values]\n+    span = (high - low) or 1\n+    return [int((v - low) / span * width) for v in values]') },
  { path: 'tests/test_read.py', kind: 'new', diff: rows('+from src.read import celsius\n+\n+def test_zero():\n+    assert celsius(0) == 0') },
];
const commit = (n: number, message: string, name: string, at: string): CommitInfo => ({ oid: `${n}c41f${n}e07b2d95a6`.padEnd(40, '0'), message, name, email: '', at: Date.parse(at), parents: [] });
export const LOG: { c: CommitInfo; path: string; kind: ExChange['kind']; diff: Diff }[] = [
  { c: commit(3, 'Round to one decimal\n\nThe sensor is not better than that.', 'Mia', '2026-12-18T16:20:00Z'), path: 'src/read.py', kind: 'changed', diff: rows(' def celsius(raw):\n     """The sensor counts in sixteenths of a degree."""\n-    return raw / 16\n+    return round(raw / 16, 1)') },
  { c: commit(2, 'Draw the day as a line', 'Jonas', '2026-12-12T09:05:00Z'), path: 'src/draw.py', kind: 'new', diff: rows('+def line(values, width=60):\n+    low, high = min(values), max(values)\n+    return [int((v - low) / (high - low) * width) for v in values]') },
  { c: commit(1, 'Read the thermometer', 'Mia', '2026-12-10T18:40:00Z'), path: 'src/read.py', kind: 'new', diff: rows('+def celsius(raw):\n+    """The sensor counts in sixteenths of a degree."""\n+    return raw / 16') },
];
