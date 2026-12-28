// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { GlobalWorkerOptions, PasswordResponses, getDocument, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
// As a worker of the build's own: its file then ends in .js, which every web server knows as a script (.mjs is not known to all).
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url';
import { isGuest } from '../guest';
import { PAGES_MAX } from './model';

/**
 * Shows the pages of a PDF: PDF.js (Mozilla, Apache 2.0), which reads the file in a worker of this page and draws a
 * page onto a canvas. Nothing of a file leaves the device, and a file makes this page ask for nothing outside our
 * own site: the fonts and tables PDF.js needs for some files come from /pdfjs/ (copied there by the build), programs
 * inside a PDF are never run, and its links are not followed.
 *
 * The older-browser build is used, for the iPhones that are a few years old.
 */
GlobalWorkerOptions.workerSrc = workerUrl;
const FILES = '/pdfjs/';

export interface Opened { doc: PDFDocumentProxy; /** Each page's size in points, as the file shows it. */ sizes: { w: number; h: number }[]; password?: string }
export class Locked extends Error { constructor() { super('This file is locked with a password.'); this.name = 'Locked'; } }

/**
 * Opens a file. `ask` is called for a file that is locked with a password (again: the last one was wrong) and gives the
 * password, or null to give up.
 */
export async function openPdf(bytes: Uint8Array, ask: (again: boolean) => Promise<string | null>): Promise<Opened> {
  let password: string | undefined;
  // PDF.js takes the bytes for itself, so it gets a copy.
  const task = getDocument({
    data: bytes.slice(), cMapUrl: `${FILES}cmaps/`, cMapPacked: true, standardFontDataUrl: `${FILES}standard_fonts/`, wasmUrl: `${FILES}wasm/`, iccUrl: `${FILES}iccs/`,
    // The public pages may not run WebAssembly (their Content-Security-Policy): there the slower readers in plain script do the work.
    useWasm: !isGuest(), useSystemFonts: false, enableXfa: false, stopAtErrors: false, isOffscreenCanvasSupported: false,
  });
  task.onPassword = (give: (p: string) => void, reason: number) => {
    void ask(reason === PasswordResponses.INCORRECT_PASSWORD).then((p) => { if (p === null) void task.destroy(); else { password = p; give(p); } });
  };
  let doc: PDFDocumentProxy;
  try { doc = await task.promise; } catch (e: any) {
    if (e?.name === 'PasswordException' || /destroyed/i.test(String(e?.message))) throw new Locked();
    throw new Error(e?.name === 'InvalidPDFException' ? 'This is not a PDF file, or it is damaged.' : 'This file could not be opened.');
  }
  if (doc.numPages > PAGES_MAX) { void doc.loadingTask.destroy(); throw new Error(`This file has ${doc.numPages} pages; up to ${PAGES_MAX} can be opened.`); }
  const sizes: { w: number; h: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) { const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }); sizes.push({ w: Math.round(v.width * 100) / 100, h: Math.round(v.height * 100) / 100 }); }
  return { doc, sizes, ...(password !== undefined ? { password } : {}) };
}

// One page is drawn at a time: a phone has no memory for ten at once.
let line: Promise<unknown> = Promise.resolve();
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * Draws page `n` (from 0) onto the canvas, `width` CSS pixels wide. The canvas gets as many real pixels as the screen
 * has, up to what a phone's browser allows for one canvas. `stop()` gives up a drawing that is no longer wanted.
 */
export function drawPage(doc: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, width: number): { done: Promise<boolean>; stop: () => void } {
  let stopped = false, task: RenderTask | null = null;
  const done = (line = line.catch(() => {}).then(async () => {
    if (stopped) return false;
    const page = await doc.getPage(n + 1), one = page.getViewport({ scale: 1 });
    let scale = (width / one.width) * Math.min(3, window.devicePixelRatio || 1);
    const most = coarse() ? 5_000_000 : 14_000_000, area = one.width * one.height * scale * scale;
    if (area > most) scale *= Math.sqrt(most / area);
    const view = page.getViewport({ scale });
    // Drawn aside and then put on: the page that is shown never flickers white while it is drawn anew.
    const work = document.createElement('canvas');
    work.width = Math.max(1, Math.floor(view.width)); work.height = Math.max(1, Math.floor(view.height));
    task = page.render({ canvas: work, viewport: view, background: '#ffffff' });
    try { await task.promise; } catch (e: any) { if (e?.name === 'RenderingCancelledException') return false; throw e; } finally { task = null; }
    if (stopped) return false;
    canvas.width = work.width; canvas.height = work.height;
    canvas.getContext('2d')!.drawImage(work, 0, 0);
    work.width = work.height = 0;
    return true;
  })) as Promise<boolean>;
  return { done, stop: () => { stopped = true; task?.cancel(); } };
}
