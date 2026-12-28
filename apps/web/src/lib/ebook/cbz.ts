// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NotABook, SECTIONS_MAX, line, pictureType, type Book } from './types';

/** A comic: a packed folder of pictures, one per page, in the order of their names (page2 before page10). */
export const isPage = (name: string) => /\.(jpe?g|png|gif|webp|bmp)$/i.test(name) && !/(^|\/)(__MACOSX\/|\.)/.test(name);
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function openComic(name: string, files: Map<string, Uint8Array>): Book {
  const pages = [...files.keys()].filter(isPage).sort(order.compare).slice(0, SECTIONS_MAX);
  if (!pages.length) throw new NotABook('This file holds no pages that can be shown.');
  const res = (n: number) => { const bytes = files.get(pages[n]); const type = bytes ? pictureType(bytes) : ''; return bytes && type ? { type, bytes } : undefined; };
  const cover = res(0);
  return {
    format: 'cbz', title: line(name.replace(/\.[a-z0-9]{1,5}$/i, '')), author: '', lang: '',
    sections: pages.map(() => ({ chars: 1 })), toc: [],
    ...(cover ? { cover } : {}),
    part: (s) => ({ markup: `<div class="rd-comic"><img src="page:${s}" alt="Page ${s + 1}"></div>`, xml: false }),
    file: (_s, href) => { const m = /^page:(\d+)$/.exec(href); return m ? res(Number(m[1])) : undefined; },
    where: () => undefined,
  };
}
