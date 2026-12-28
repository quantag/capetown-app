// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Picked } from '../files/device';
import type { PNode } from '../paper/model';
import { FILES_CHARS, FILE_BYTES, FILE_CHARS, newId, tidy, type Shared } from './model';

/**
 * Files that a person puts into a topic. The AIs get their text; a PDF goes as it is to the companies that read PDFs
 * themselves, because its tables and pictures are lost in the text. Everything is read here on the device.
 */
const PACKED = /\.(docx|odt)$/i;
export const FITS = (name: string, type: string): boolean => /\.(pdf|docx|odt|txt|md|markdown|csv|tsv|json|xml|ya?ml|html?|css|m?[jt]sx?|py|java|kt|c|h|cc|cpp|hpp|cs|go|rs|rb|php|swift|sql|sh|toml|ini|conf|log|tex|srt|vtt)$/i.test(name) || /^text\//.test(type);
export const ACCEPT = '.pdf,.docx,.odt,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.htm,.css,.js,.ts,.jsx,.tsx,.py,.java,.kt,.c,.h,.cpp,.cs,.go,.rs,.rb,.php,.swift,.sql,.sh,.toml,.ini,.conf,.log,.tex,text/plain';

/** The text of a document, a line for each paragraph and for each row of a table. */
function words(n: PNode): string {
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'hard_break') return '\n';
  const inner = (n.content ?? []).map(words);
  if (n.type === 'table_cell' || n.type === 'table_header') return inner.join('').trim().replace(/\n+/g, ' ');
  if (n.type === 'table_row') return `${inner.join('\t')}\n`;
  return inner.join('') + (n.type === 'paragraph' || n.type === 'heading' ? '\n' : '');
}
async function pdfText(bytes: Uint8Array): Promise<string> {
  const { openPdf } = await import('../pdf/view');
  const { doc } = await openPdf(bytes, async () => null);
  try {
    let out = '';
    for (let n = 1; n <= doc.numPages && out.length <= FILE_CHARS; n++) {
      const c = await (await doc.getPage(n)).getTextContent();
      out += `${c.items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('')}\n\n`;
    }
    return out;
  } finally { void doc.loadingTask.destroy(); }
}
export async function readShared(p: Picked, /** Characters that the files before it have taken. */ taken: number): Promise<Shared> {
  const name = tidy(p.name).replace(/[\n\t]/g, ' ').slice(0, 200) || 'File', f: Shared = { id: newId(), name, size: p.bytes.length, text: '' };
  if (p.bytes.length > FILE_BYTES) return { ...f, size: FILE_BYTES, note: 'It is larger than 24 MB.' };
  const b = p.bytes, pdf = b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
  let t = '';
  try {
    if (pdf) t = await pdfText(b);
    else if (PACKED.test(name)) t = words((await (await import('../paper/files')).openFile(new File([b], name))).doc);
    else {
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : FITS(name, p.type) ? new TextDecoder('windows-1252').decode(b) : '\0'; }
      if (t.includes('\0')) return { ...f, note: 'It is no text. Text files, PDFs and Word files can be read; pictures cannot.' };
    }
  } catch (e) { return { ...f, note: ((e as Error)?.message || 'It could not be read.').slice(0, 250) }; }
  t = tidy(t).trim();
  if (pdf) f.pdf = true;
  if (!t) return { ...f, note: pdf ? 'It has no text of its own, only pictures. Claude, ChatGPT and Gemini look at the pages themselves.' : 'It is empty.' };
  const room = Math.min(FILE_CHARS, Math.max(0, FILES_CHARS - taken));
  if (!room) return { ...f, note: 'The files of this topic hold as much text as fits.' };
  return { ...f, text: t.slice(0, room), ...(t.length > room ? { cut: true as const } : {}) };
}
/** A picture for an AI, small enough to go along to the other devices. */
export async function faceOf(p: Picked): Promise<string> {
  const url = URL.createObjectURL(new Blob([p.bytes], { type: p.type || 'image/png' }));
  try {
    const i = new Image(); i.src = url;
    try { await i.decode(); } catch { throw new Error('This picture could not be read.'); }
    const s = Math.min(i.naturalWidth, i.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 128;
    c.getContext('2d')!.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, 128, 128);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}
