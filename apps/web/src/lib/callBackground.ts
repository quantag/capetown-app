// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Virtual backgrounds for video calls: blur, a few pictures drawn here in code (our own), or the person's own
// picture. The person is cut out of the camera picture on this device (MediaPipe selfie segmentation, Apache 2.0,
// served from our own site); nothing is sent anywhere for it. See lib/maskCamera.ts for how it is drawn.
import type { ImageSegmenter } from '@mediapipe/tasks-vision';

type Paint = (c: CanvasRenderingContext2D, w: number, h: number) => void;
export interface Scene { id: string; label: string; paint: Paint }
const grad = (c: CanvasRenderingContext2D, h: number, stops: [number, string][]) => { const g = c.createLinearGradient(0, 0, 0, h); for (const [at, col] of stops) g.addColorStop(at, col); return g; };
export const SCENES: Scene[] = [
  {
    id: 'sunset', label: 'Sunset', paint: (c, w, h) => {
      c.fillStyle = grad(c, h, [[0, '#2b2d6e'], [0.45, '#c8527a'], [0.68, '#f6a04d'], [0.7, '#27374d'], [1, '#101a2b']]); c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(w * 0.68, h * 0.66, h * 0.11, Math.PI, 0); c.fill();
      c.fillStyle = 'rgba(255,217,138,.25)'; for (let i = 0; i < 6; i++) c.fillRect(w * (0.6 - i * 0.012), h * (0.72 + i * 0.04), w * (0.16 + i * 0.024), h * 0.008);
    },
  },
  {
    id: 'room', label: 'Bright room', paint: (c, w, h) => {
      c.fillStyle = '#e9e4da'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#d5cdbf'; c.fillRect(0, h * 0.82, w, h * 0.18);
      c.fillStyle = '#b8d4e8'; c.fillRect(w * 0.08, h * 0.12, w * 0.26, h * 0.42); c.strokeStyle = '#fff'; c.lineWidth = w * 0.012; c.strokeRect(w * 0.08, h * 0.12, w * 0.26, h * 0.42);
      c.beginPath(); c.moveTo(w * 0.21, h * 0.12); c.lineTo(w * 0.21, h * 0.54); c.stroke();
      c.fillStyle = '#8a6a4a'; for (const y of [0.26, 0.46]) c.fillRect(w * 0.62, h * y, w * 0.3, h * 0.02);
      const books = ['#c0503e', '#3e6ea8', '#e0b040', '#4a8a5c', '#7a5aa0'];
      for (let i = 0; i < 9; i++) { c.fillStyle = books[i % 5]; c.fillRect(w * (0.64 + i * 0.028), h * (i < 5 ? 0.16 : 0.36), w * 0.02, h * 0.1); }
      c.fillStyle = '#4a8a5c'; c.beginPath(); c.ellipse(w * 0.5, h * 0.7, w * 0.05, h * 0.12, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#a0623c'; c.fillRect(w * 0.47, h * 0.76, w * 0.06, h * 0.07);
    },
  },
  {
    id: 'night', label: 'Night sky', paint: (c, w, h) => {
      c.fillStyle = grad(c, h, [[0, '#050814'], [1, '#1b2550']]); c.fillRect(0, 0, w, h);
      let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      c.fillStyle = '#fff'; for (let i = 0; i < 140; i++) { c.globalAlpha = 0.3 + rnd() * 0.7; c.beginPath(); c.arc(rnd() * w, rnd() * h * 0.85, (0.4 + rnd() * 1.3) * (w / 1280), 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = 1; c.fillStyle = '#f4efd8'; c.beginPath(); c.arc(w * 0.82, h * 0.2, h * 0.07, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#0a0f24'; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.8); c.lineTo(w * 0.22, h * 0.66); c.lineTo(w * 0.4, h * 0.82); c.lineTo(w * 0.62, h * 0.7); c.lineTo(w * 0.85, h * 0.84); c.lineTo(w, h * 0.76); c.lineTo(w, h); c.fill();
    },
  },
  {
    id: 'sea', label: 'Seaside', paint: (c, w, h) => {
      c.fillStyle = grad(c, h, [[0, '#7ec8f0'], [0.55, '#d8f0fb'], [0.56, '#2f8fb8'], [0.8, '#49b3c8'], [0.81, '#f1dfb0'], [1, '#e6cf98']]); c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff'; for (const [x, y, r] of [[0.2, 0.18, 0.05], [0.26, 0.17, 0.065], [0.33, 0.19, 0.045], [0.7, 0.3, 0.04], [0.75, 0.29, 0.05]]) { c.beginPath(); c.arc(w * x, h * y, h * r, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = h * 0.006; for (const y of [0.62, 0.7, 0.77]) { c.beginPath(); for (let x = 0; x <= w; x += w / 40) c.lineTo(x, h * y + Math.sin(x / w * 40 + y * 30) * h * 0.006); c.stroke(); }
    },
  },
  { id: 'plain', label: 'Plain', paint: (c, w, h) => { c.fillStyle = grad(c, h, [[0, '#3b4656'], [1, '#232b36']]); c.fillRect(0, 0, w, h); } },
];

export type Backdrop = { kind: 'none' } | { kind: 'blur' } | { kind: 'scene'; id: string } | { kind: 'own' };
/** The chosen background. Unlike masks it is kept for later calls: people count on it hiding their room. */
export const backdrop: { now: Backdrop; own: ImageBitmap | null } = { now: { kind: 'none' }, own: null };
const KEY = 'capetown.callbg';
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (saved?.kind === 'blur' || (saved?.kind === 'scene' && SCENES.some((s) => s.id === saved.id))) backdrop.now = saved;
} catch { /* nothing saved */ }
export function setBackdrop(b: Backdrop, own?: ImageBitmap) {
  if (own) backdrop.own = own;
  backdrop.now = b;
  // The person's own picture is kept only while the app is open; next time the call starts blurred instead.
  try { localStorage.setItem(KEY, JSON.stringify(b.kind === 'own' ? { kind: 'blur' } : b)); } catch { /* private mode */ }
}

/** A drawn scene or the own picture, at the size of the camera picture (made once per size). */
const made = new Map<string, HTMLCanvasElement>();
export function backdropCanvas(w: number, h: number): HTMLCanvasElement | null {
  const b = backdrop.now;
  if (b.kind !== 'scene' && b.kind !== 'own') return null;
  const key = `${b.kind === 'scene' ? b.id : 'own'}:${w}x${h}`;
  let c = made.get(key);
  if (!c || b.kind === 'own') {
    c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    if (b.kind === 'scene') SCENES.find((s) => s.id === b.id)!.paint(x, w, h);
    else if (backdrop.own) { const im = backdrop.own, k = Math.max(w / im.width, h / im.height); x.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k); }
    else return null;
    if (made.size > 12) made.clear();
    made.set(key, c);
  }
  return c;
}
export function forgetOwnBackdrop() { for (const k of [...made.keys()]) if (k.startsWith('own:')) made.delete(k); }

// ---------- cutting the person out ----------
let seg: Promise<ImageSegmenter> | null = null;
export function loadSegmenter(): Promise<ImageSegmenter> {
  seg ??= (async () => {
    const { ImageSegmenter, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
    return ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: '/mediapipe/selfie_segmenter.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
  })().catch((e) => { seg = null; throw e; });
  return seg;
}
