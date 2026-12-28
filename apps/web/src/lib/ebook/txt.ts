// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { decode, esc, line, type Book, type TocItem } from './types';

/**
 * A plain text file as a book. Paragraphs are found the way the file wrote them: with empty lines between them
 * (then a paragraph may run over several short lines), or one paragraph per line. Lines that look like the heading
 * of a chapter start a new section; a text without any is cut into pieces of a readable length.
 */
const HEADING = /^(chapter|part|book|prologue|epilogue|глава|часть|книга|пролог|эпилог|розділ|частина|kapitel|teil|chapitre|capítulo|capitolo)(?![\p{L}\p{N}_]).{0,80}$/iu;
const PIECE = 40_000;

export function openText(name: string, bytes: Uint8Array): Book {
  const text = decode(bytes).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
  const lines = text.split('\n');
  const blank = lines.filter((l) => !l.trim()).length, full = lines.length - blank;
  // Short lines with empty lines between the paragraphs: the lines of a paragraph belong together.
  const wrapped = blank > full / 12 && lines.filter((l) => l.trim().length > 90).length < full / 10;
  const paras: string[] = [];
  if (wrapped) { let cur: string[] = []; for (const l of [...lines, '']) { if (l.trim()) cur.push(l.trim()); else if (cur.length) { paras.push(cur.join(' ')); cur = []; } } }
  else for (const l of lines) if (l.trim()) paras.push(l.trim());

  const sections: { title: string; paras: string[]; size: number }[] = [{ title: '', paras: [], size: 0 }];
  for (const p of paras) {
    let cur = sections[sections.length - 1];
    const heading = p.length <= 90 && HEADING.test(p);
    if ((heading && cur.paras.length) || cur.size > PIECE) { cur = { title: '', paras: [], size: 0 }; sections.push(cur); }
    if (heading && !cur.paras.length) cur.title = line(p, 200);
    cur.paras.push(p); cur.size += p.length;
  }
  const toc: TocItem[] = sections.flatMap((x, s) => (x.title ? [{ title: x.title, s, depth: 0 }] : []));
  const markups = sections.map((x) => x.paras.map((p, i) => (i === 0 && x.title ? `<h2>${esc(p)}</h2>` : `<p>${esc(p)}</p>`)).join('\n'));
  return {
    format: 'txt', title: line(name.replace(/\.[a-z0-9]{1,5}$/i, '')), author: '', lang: '',
    sections: sections.map((x) => ({ chars: x.size })), toc,
    part: (s) => ({ markup: markups[s], xml: false }),
    file: () => undefined, where: () => undefined,
  };
}
