// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NotABook, OPEN_MAX, type Book } from './types';
import { names, unpack } from './zip';
import { openEpub } from './epub';
import { openFb2 } from './fb2';
import { isPalm, openMobi } from './mobi';
import { openText } from './txt';
import { isPage, openComic } from './cbz';

/** What the file window offers. Other endings can be chosen too: what a file is, is read from its first bytes. */
export const ACCEPT = '.epub,.fb2,.zip,.mobi,.azw,.azw3,.prc,.cbz,.txt';
export const FORMATS = 'EPUB, FictionBook (.fb2, .fb2.zip), Kindle (.mobi, .azw3), comics (.cbz) and plain text';

const starts = (b: Uint8Array, s: string, at = 0) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

/**
 * Opens a book from the bytes of its file. The kind is told by what the file holds, not by its name. Throws NotABook
 * with words for the person when it is something else, something locked, or damaged.
 */
export function openBook(name: string, bytes: Uint8Array): Book {
  if (bytes.length > OPEN_MAX) throw new NotABook(`"${name}" is too large: books up to 80 MB can be opened.`);
  if (bytes.length < 4) throw new NotABook(`"${name}" is empty.`);
  if (starts(bytes, 'PK\x03\x04')) {
    const list = names(bytes);
    if (list.some((f) => f.name === 'META-INF/container.xml' || /\.opf$/i.test(f.name))) return openEpub(unpack(bytes));
    const fb2 = list.find((f) => /\.fb2$/i.test(f.name));
    if (fb2) return openFb2(unpack(bytes, (n) => n === fb2.name).get(fb2.name)!);
    if (list.some((f) => isPage(f.name))) return openComic(name, unpack(bytes, isPage));
    if (list.some((f) => f.name === 'word/document.xml' || f.name === 'content.xml')) throw new NotABook(`"${name}" is a text document, not a book. Documents, next to this reader in Tools, opens it.`);
    throw new NotABook(`"${name}" is a packed folder with no book in it.`);
  }
  if (starts(bytes, '%PDF')) throw new NotABook(`"${name}" is a PDF. PDF files are not opened by this reader yet.`);
  if (starts(bytes, 'Rar!') || starts(bytes, '7z\xbc\xaf')) throw new NotABook(`"${name}" is packed as RAR or 7z, which this reader does not unpack. Comics packed as .cbz open.`);
  if (starts(bytes, 'AT&TFORM')) throw new NotABook(`"${name}" is a DjVu file. DjVu is not opened by this reader.`);
  if (starts(bytes, '{\\rtf')) throw new NotABook(`"${name}" is an RTF document, not a book this reader opens.`);
  if (isPalm(bytes)) return openMobi(bytes);
  // XML: FictionBook says its name near the top.
  let top = '';
  for (let i = 0; i < Math.min(bytes.length, 3000); i++) if (bytes[i]) top += String.fromCharCode(bytes[i]);
  if (/<FictionBook[\s>]/.test(top)) return openFb2(bytes);
  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
  if (!utf16 && bytes.subarray(0, 8000).includes(0)) throw new NotABook(`"${name}" is not a book this reader knows. It opens ${'EPUB, FictionBook, Kindle books without a lock, comics (.cbz) and plain text'}.`);
  if (bytes.length > 20_000_000) throw new NotABook(`"${name}" is too large for a text file.`);
  return openText(name, bytes);
}
