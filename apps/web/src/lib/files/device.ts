// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keepFile } from '../keepFile';

/**
 * Files of the person's own device, for the tools that open and save files (the code editor, Documents): one way
 * to take files from the device and one way to give a file back. A tool's window imports this; nothing of the
 * messenger's start does.
 *
 * Chrome and Edge on a computer can give a page the file itself, not only a copy of it: then a tool can write its
 * changes back into the very same file (`place`). Everywhere else a file comes as a copy and goes back as a
 * download, or on an iPhone through the share sheet.
 */
/** A file of the computer that the browser lets this page write to. */
export interface Place { name: string; getFile: () => Promise<File>; createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> }
export interface Picked { name: string; /** What the device says the file is, often empty. */ type: string; bytes: Uint8Array<ArrayBuffer>; place?: Place }
export interface PickOptions {
  /** As the accept of a file input: ".docx,.odt". With it, files always come as copies. */
  accept?: string;
  multiple?: boolean;
  /** Ask for the files themselves where the browser can give them. */
  places?: boolean;
  /** A larger file is not read; it is told in `refused`. */
  maxBytes?: number;
}
export interface Taken { files: Picked[]; /** Names of the files that were too large. */ refused: string[] }

const w = () => window as unknown as { showOpenFilePicker?: (o: object) => Promise<Place[]>; showSaveFilePicker?: (o: object) => Promise<Place> };
/** True where a file can be written back into its place. */
export const hasPlaces = (): boolean => typeof w().showOpenFilePicker === 'function' && typeof w().showSaveFilePicker === 'function';

/** Reads files that came some other way (dropped on the window, or from a file input of the tool's own). */
export async function readFiles(list: { file: File; place?: Place }[], maxBytes = Infinity): Promise<Taken> {
  const out: Taken = { files: [], refused: [] };
  for (const { file, place } of list) {
    if (file.size > maxBytes) { out.refused.push(file.name); continue; }
    out.files.push({ name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()), ...(place ? { place } : {}) });
  }
  return out;
}

/** The device's own window for choosing files. Nothing chosen: no files. Call it from a press of a button. */
export async function pickFiles(o: PickOptions = {}): Promise<Taken> {
  const picker = w().showOpenFilePicker;
  if (o.places && !o.accept && picker && hasPlaces()) {
    let places: Place[];
    try { places = await picker({ multiple: !!o.multiple }); } catch (e: any) { if (e?.name === 'AbortError') return { files: [], refused: [] }; throw e; }
    return readFiles(await Promise.all(places.map(async (place) => ({ file: await place.getFile(), place }))), o.maxBytes);
  }
  const files = await new Promise<File[]>((done) => {
    const input = document.createElement('input');
    input.type = 'file'; input.name = 'device-file'; input.hidden = true;
    if (o.accept) input.accept = o.accept;
    input.multiple = !!o.multiple;
    const end = (list: File[]) => { input.remove(); done(list); };
    input.addEventListener('change', () => end([...(input.files ?? [])]));
    input.addEventListener('cancel', () => end([]));
    // An iPhone opens the file window only for an input that is on the page.
    document.body.appendChild(input);
    input.click();
  });
  return readFiles(files.map((file) => ({ file })), o.maxBytes);
}

const blobOf = (data: Uint8Array<ArrayBuffer> | Blob, type?: string): Blob => (data instanceof Blob ? (type && !data.type ? new Blob([data], { type }) : data) : new Blob([data], { type: type ?? 'application/octet-stream' }));

/** Gives a file to the device: a download, or on an iPhone the share sheet with "Save to Files". A File brings its own name. */
export function saveFile(name: string, data: Uint8Array<ArrayBuffer> | Blob, type?: string): Promise<void> {
  return keepFile(blobOf(data, type), name || (data instanceof File ? data.name : 'file'));
}
/** Writes into a file of the computer. The browser asks the person once whether this page may change it. */
export async function writeTo(place: Place, data: Uint8Array<ArrayBuffer> | Blob, type?: string): Promise<void> {
  const out = await place.createWritable();
  await out.write(blobOf(data, type)); await out.close();
}
/** Lets the person choose where on the computer a file goes, and writes it there. Null: they chose nothing. Only where hasPlaces(). */
export async function saveToPlace(name: string, data: Uint8Array<ArrayBuffer> | Blob, type?: string): Promise<Place | null> {
  let place: Place;
  try { place = await w().showSaveFilePicker!({ suggestedName: name }); } catch (e: any) { if (e?.name === 'AbortError') return null; throw e; }
  await writeTo(place, data, type);
  return place;
}
