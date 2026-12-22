// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Masks and filters for photos and the camera. Everything runs on this device: the picture never leaves it for
// this. Faces are found with MediaPipe Face Landmarker (library and model: Apache 2.0, see public/mediapipe/NOTICE),
// served from our own site and loaded only when someone opens the masks. The masks themselves are our own drawings.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';

export interface Pt { x: number; y: number }
/** What a mask needs to know about one face, in picture pixels. */
export interface Face {
  eyeL: Pt; eyeR: Pt; nose: Pt; mouth: Pt; chin: Pt; forehead: Pt;
  /** Distance between the eyes, the unit all masks are drawn in. */
  unit: number;
  /** Tilt of the head, radians. */
  angle: number;
}

// ---------- filters (no face needed) ----------
/** A colour filter as a 3x4 matrix on RGB (rows: r, g, b; last column: added, 0 to 255). */
export interface Filter { id: string; label: string; m: number[] | null; css: string }
const sat = (s: number): number[] => { const a = 0.2126 * (1 - s), b = 0.7152 * (1 - s), c = 0.0722 * (1 - s); return [a + s, b, c, 0, a, b + s, c, 0, a, b, c + s, 0]; };
export const FILTERS: Filter[] = [
  { id: 'none', label: 'Original', m: null, css: 'none' },
  { id: 'bw', label: 'Black & white', m: [0.2126, 0.7152, 0.0722, 0, 0.2126, 0.7152, 0.0722, 0, 0.2126, 0.7152, 0.0722, 0], css: 'grayscale(1)' },
  { id: 'vivid', label: 'Vivid', m: sat(1.5), css: 'saturate(1.5)' },
  { id: 'warm', label: 'Warm', m: [1.08, 0, 0, 8, 0, 1.0, 0, 2, 0, 0, 0.88, -6], css: 'sepia(.25) saturate(1.25)' },
  { id: 'cool', label: 'Cool', m: [0.9, 0, 0, -4, 0, 1.0, 0, 2, 0, 0, 1.1, 10], css: 'hue-rotate(-14deg) saturate(1.1)' },
  { id: 'vintage', label: 'Vintage', m: [0.62, 0.42, 0.1, 14, 0.3, 0.6, 0.1, 8, 0.24, 0.36, 0.3, 0], css: 'sepia(.65) contrast(.92)' },
  { id: 'soft', label: 'Soft', m: [0.94, 0.03, 0.03, 14, 0.03, 0.94, 0.03, 14, 0.03, 0.03, 0.94, 14], css: 'brightness(1.07) contrast(.93)' },
];
/** Applies a filter to the whole canvas, pixel by pixel (works in every browser, unlike canvas filters). */
export function applyFilter(ctx: CanvasRenderingContext2D, f: Filter): void {
  if (!f.m) return;
  const { width, height } = ctx.canvas, img = ctx.getImageData(0, 0, width, height), d = img.data, m = f.m;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    d[i] = m[0] * r + m[1] * g + m[2] * b + m[3];
    d[i + 1] = m[4] * r + m[5] * g + m[6] * b + m[7];
    d[i + 2] = m[8] * r + m[9] * g + m[10] * b + m[11];
  }
  ctx.putImageData(img, 0, 0);
}

// ---------- masks (our own drawings) ----------
/**
 * Masks are drawn in the face's own measure: the origin is between the eyes, one unit is the distance between
 * them, x runs from the person's right eye (-0.5) to the left (0.5) as seen in the picture, y runs down the face.
 */
type Draw = (c: CanvasRenderingContext2D, at: { nose: Pt; mouth: Pt; chin: Pt; forehead: Pt }) => void;
export interface Mask { id: string; label: string; draw: Draw }
const ell = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
const INK = '#14161a';
export const MASKS: Mask[] = [
  {
    id: 'glasses', label: 'Glasses', draw: (c) => {
      c.lineWidth = 0.07; c.strokeStyle = INK; c.fillStyle = 'rgba(150, 200, 255, .22)';
      for (const x of [-0.5, 0.5]) { ell(c, x, 0.02, 0.34, 0.3); c.fill(); c.stroke(); }
      c.beginPath(); c.moveTo(-0.17, -0.02); c.quadraticCurveTo(0, -0.12, 0.17, -0.02); c.stroke();
      c.beginPath(); c.moveTo(-0.84, -0.04); c.lineTo(-1.12, -0.12); c.moveTo(0.84, -0.04); c.lineTo(1.12, -0.12); c.stroke();
    },
  },
  {
    id: 'shades', label: 'Sunglasses', draw: (c) => {
      c.fillStyle = INK;
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(s * 0.1, -0.2); c.lineTo(s * 0.92, -0.24); c.quadraticCurveTo(s * 1.0, 0.3, s * 0.56, 0.34); c.quadraticCurveTo(s * 0.14, 0.34, s * 0.1, -0.2); c.fill();
        c.beginPath(); c.moveTo(s * 0.9, -0.2); c.lineTo(s * 1.14, -0.14); c.lineTo(s * 1.14, -0.06); c.lineTo(s * 0.9, -0.1); c.fill();
      }
      c.fillRect(-0.12, -0.2, 0.24, 0.08);
      c.fillStyle = 'rgba(255,255,255,.28)';
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 0.5 - 0.2, -0.14); c.lineTo(s * 0.5 - 0.06, -0.14); c.lineTo(s * 0.5 - 0.26, 0.2); c.lineTo(s * 0.5 - 0.34, 0.12); c.fill(); }
    },
  },
  {
    id: 'cat', label: 'Cat', draw: (c, { nose, forehead }) => {
      // ears above the forehead line
      c.save(); c.translate(0, -0.2);
      for (const s of [-1, 1]) {
        c.fillStyle = '#4a3b33'; c.beginPath(); c.moveTo(s * 0.42, forehead.y + 0.12); c.lineTo(s * 0.98, forehead.y - 0.62); c.lineTo(s * 1.08, forehead.y + 0.3); c.closePath(); c.fill();
        c.fillStyle = '#f2a0b4'; c.beginPath(); c.moveTo(s * 0.6, forehead.y + 0.08); c.lineTo(s * 0.93, forehead.y - 0.38); c.lineTo(s * 0.98, forehead.y + 0.18); c.closePath(); c.fill();
      }
      c.restore();
      // nose and whiskers
      c.fillStyle = '#e8748f'; c.beginPath(); c.moveTo(nose.x - 0.14, nose.y - 0.08); c.lineTo(nose.x + 0.14, nose.y - 0.08); c.lineTo(nose.x, nose.y + 0.1); c.closePath(); c.fill();
      c.strokeStyle = INK; c.lineWidth = 0.025; c.lineCap = 'round';
      for (const s of [-1, 1]) for (const dy of [-0.08, 0.04, 0.16]) { c.beginPath(); c.moveTo(nose.x + s * 0.3, nose.y + 0.1 + dy * 0.4); c.lineTo(nose.x + s * 1.0, nose.y + dy); c.stroke(); }
    },
  },
  {
    id: 'crown', label: 'Crown', draw: (c, { forehead }) => {
      const y = forehead.y - 0.22, w = 0.95;
      c.fillStyle = '#f7c815'; c.strokeStyle = '#b98a00'; c.lineWidth = 0.035; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-w, y); c.lineTo(-w - 0.1, y - 0.78); c.lineTo(-w * 0.5, y - 0.38); c.lineTo(0, y - 0.98); c.lineTo(w * 0.5, y - 0.38); c.lineTo(w + 0.1, y - 0.78); c.lineTo(w, y); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#e5484d'; ell(c, 0, y - 0.24, 0.1, 0.1); c.fill();
      c.fillStyle = '#3390ec'; for (const s of [-1, 1]) { ell(c, s * 0.56, y - 0.2, 0.07, 0.07); c.fill(); }
    },
  },
  {
    id: 'moustache', label: 'Moustache', draw: (c, { nose, mouth }) => {
      const y = nose.y + (mouth.y - nose.y) * 0.52, x = nose.x;
      c.fillStyle = '#2a1d14';
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, y - 0.06); c.bezierCurveTo(x + s * 0.3, y - 0.26, x + s * 0.62, y + 0.02, x + s * 0.86, y - 0.2); c.bezierCurveTo(x + s * 0.74, y + 0.18, x + s * 0.3, y + 0.2, x, y + 0.08); c.closePath(); c.fill(); }
    },
  },
  {
    id: 'clown', label: 'Red nose', draw: (c, { nose }) => {
      c.fillStyle = '#e5333a'; ell(c, nose.x, nose.y - 0.04, 0.27, 0.27); c.fill();
      c.fillStyle = 'rgba(255,255,255,.55)'; ell(c, nose.x - 0.09, nose.y - 0.14, 0.07, 0.05, -0.6); c.fill();
    },
  },
];

/** Draws one mask on one face. */
export function drawMask(ctx: CanvasRenderingContext2D, mask: Mask, f: Face): void {
  const mid = { x: (f.eyeL.x + f.eyeR.x) / 2, y: (f.eyeL.y + f.eyeR.y) / 2 };
  const cos = Math.cos(-f.angle), sin = Math.sin(-f.angle);
  const own = (p: Pt): Pt => { const dx = (p.x - mid.x) / f.unit, dy = (p.y - mid.y) / f.unit; return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }; };
  ctx.save();
  ctx.translate(mid.x, mid.y); ctx.rotate(f.angle); ctx.scale(f.unit, f.unit);
  mask.draw(ctx, { nose: own(f.nose), mouth: own(f.mouth), chin: own(f.chin), forehead: own(f.forehead) });
  ctx.restore();
}
/** A made-up face looking straight ahead, for the little previews of the masks. */
export const sampleFace = (size: number): Face => ({
  eyeL: { x: size * 0.36, y: size * 0.47 }, eyeR: { x: size * 0.64, y: size * 0.47 }, nose: { x: size * 0.5, y: size * 0.62 }, mouth: { x: size * 0.5, y: size * 0.74 },
  chin: { x: size * 0.5, y: size * 0.9 }, forehead: { x: size * 0.5, y: size * 0.27 }, unit: size * 0.28, angle: 0,
});

// ---------- finding faces ----------
/** What is fetched once before the first mask: shown to the person before a download on a phone. */
export const MASKS_DOWNLOAD_MB = 13;
const BASE = '/mediapipe';
let loading: Promise<FaceLandmarker> | null = null;
let videoMode = false;
/** Fetches a file with progress, so a slow phone connection shows where it stands. The browser keeps it afterwards. */
async function fetchWithProgress(url: string, onBytes: (n: number) => void): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error('The masks could not be loaded. Check the connection and try again.');
  const reader = r.body.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export function facesReady(): boolean { return !!loading; }
export function loadFaces(onProgress?: (mb: number) => void): Promise<FaceLandmarker> {
  loading ??= (async () => {
    let got = 0;
    const tick = (n: number) => { got += n; onProgress?.(Math.min(MASKS_DOWNLOAD_MB, got / 1048576)); };
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    // Both fetched here first for the progress line; the library then gets the same files from the browser's cache.
    const [model] = await Promise.all([fetchWithProgress(`${BASE}/face_landmarker.task`, tick), fetchWithProgress(`${BASE}/wasm/vision_wasm_internal.wasm`, tick).catch(() => null)]);
    const files = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    return FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 4 });
  })().catch((e) => { loading = null; throw e; });
  return loading;
}
const P = { eyeLOut: 33, eyeLIn: 133, eyeROut: 263, eyeRIn: 362, nose: 4, lipUp: 13, lipLow: 14, chin: 152, forehead: 10 };
function toFaces(result: { faceLandmarks: { x: number; y: number }[][] }, w: number, h: number): Face[] {
  return result.faceLandmarks.map((lm) => {
    const at = (i: number): Pt => ({ x: lm[i].x * w, y: lm[i].y * h });
    const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const eyeL = mid(at(P.eyeLOut), at(P.eyeLIn)), eyeR = mid(at(P.eyeROut), at(P.eyeRIn));
    return { eyeL, eyeR, nose: at(P.nose), mouth: mid(at(P.lipUp), at(P.lipLow)), chin: at(P.chin), forehead: at(P.forehead), unit: Math.hypot(eyeR.x - eyeL.x, eyeR.y - eyeL.y), angle: Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x) };
  }).filter((f) => f.unit > 4);
}
/** Faces in a still picture. */
export async function findFaces(src: HTMLCanvasElement | HTMLImageElement | ImageBitmap, onProgress?: (mb: number) => void): Promise<Face[]> {
  const lm = await loadFaces(onProgress);
  if (videoMode) { await lm.setOptions({ runningMode: 'IMAGE' }); videoMode = false; }
  return toFaces(lm.detect(src), src.width, src.height);
}
/** Faces in a running video (camera): call once per frame with a rising time. Needs loadFaces() to have finished. */
export async function findFacesInVideo(lm: FaceLandmarker, video: HTMLVideoElement, timeMs: number): Promise<Face[]> {
  if (!videoMode) { await lm.setOptions({ runningMode: 'VIDEO' }); videoMode = true; }
  return toFaces(lm.detectForVideo(video, timeMs), video.videoWidth, video.videoHeight);
}
