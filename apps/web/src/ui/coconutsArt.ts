// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** What both characters of Coconuts are drawn with: fetched pictures, their colours by the time of day, soft shadows. */
export type C = CanvasRenderingContext2D;
export type P = [number, number];
/** Where a part lies in its sheet (x, y, w, h) and in its own frame of the painted picture (x, y, w, h). */
export type Rect = [number, number, number, number, number, number, number, number];

/** A picture that is fetched when it is needed; tried again when the connection failed. */
export function picture(url: string): { img: HTMLImageElement; ready: Promise<void> } {
  const img = new Image();
  const ready = new Promise<void>((done) => {
    img.onload = () => done();
    let tries = 0; img.onerror = () => { if (tries++ < 20) setTimeout(() => { img.src = url; }, 1500); };
  });
  img.src = url; return { img, ready };
}
export const sheet = (w: number, h: number) => { const e = document.createElement('canvas'); e.width = Math.max(1, Math.round(w)); e.height = Math.max(1, Math.round(h)); return e; };
/** A picture with a colour multiplied into it; what was clear stays clear. */
export function tinted(img: HTMLImageElement, tone?: string): CanvasImageSource {
  if (!tone) return img;
  const e = sheet(img.naturalWidth, img.naturalHeight), c = e.getContext('2d')!;
  c.drawImage(img, 0, 0); c.globalCompositeOperation = 'multiply'; c.fillStyle = tone; c.fillRect(0, 0, e.width, e.height);
  c.globalCompositeOperation = 'destination-in'; c.drawImage(img, 0, 0); return e;
}
/** A soft shadow on the sand. */
export function shade(c: C, x: number, y: number, rx: number, ry: number, tone: string, a: number) {
  c.save(); c.translate(x, y); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${tone},${a})`); g.addColorStop(0.55, `rgba(${tone},${a * 0.72})`); g.addColorStop(1, `rgba(${tone},0)`); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
}
