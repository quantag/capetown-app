// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { GREY_NONE, figureFrom, greyOf, type Figure } from './pose';

/**
 * The figure in three dimensions that a person shows of themselves in VR chat, made on their own device.
 *
 * Whatever the sensor is, it ends as one picture (lib/vr/pose.ts, Figure): colours in the left half and, in the right
 * half, the distance of every point as a shade of grey. That picture travels as an ordinary video of the call,
 * encrypted like the call, and the room of each viewer makes a surface from it (lib/vr/world.ts). So a new sensor is
 * one more Source here and nothing else.
 *
 * Only the person travels: what is not them (the room behind, with an ordinary camera everything outside their
 * outline) is black in both halves before the picture leaves this device, and until an outline is known nothing is
 * shown at all.
 *
 * The sources:
 *   camera   any ordinary camera. The person is cut out on this device (the same model as the call backgrounds) and
 *            stands in the room as a cut-out with a slight roundness: no real depth, but it needs no gadget.
 *   kinect   a Kinect for Xbox One (the second Kinect) on a Windows computer. A browser cannot read it, so a small
 *            program of ours (apps/kinect, "GateCape Kinect") reads it with Microsoft's driver and hands every
 *            picture to this page on the same computer (see HELPER below). Real depth, only the people the
 *            sensor recognises, and the floor, so the figure stands at its true height.
 *   pair     a camera whose picture already has colours left and depth right, as the software of depth sensors
 *            (Kinect and others) can put out through a virtual camera. Real depth.
 *   example  a drawn figure that nods, for the public page and for trying the room alone.
 */
export const HALF_W = 480, HALF_H = 360;
export interface Shown {
  picture: HTMLCanvasElement; how: Figure; stop(): void;
  /**
   * For a source whose way of reading the picture changes while it runs (a sensor that follows the person as they
   * step back): it asks `f` to tell the others; `f` answers whether it did, and the source goes on with the old
   * reading until then, so picture and reading never part.
   */
  watch?(f: (how: Figure) => boolean): void;
}
export interface SourceOpts { camera?: string; /** For `pair`: what the sensor sees and from where to where its greys reach. */ how?: Figure; /** Everything further than this is left out, in metres. */ behind?: number }
export interface Source { id: 'camera' | 'kinect' | 'pair' | 'example'; name: string; hint: string; start(o: SourceOpts): Promise<Shown> }

/** A Kinect's depth camera, the usual case for `pair`: its software's grey runs from 0.5 to 4.5 metres. */
export const PAIR_HOW: Figure = { wide: 70, high: 60, near: 0.5, far: 4.5 };
const CAMERA_HOW: Figure = { wide: 62, high: 48, near: 0.85, far: 1.25 };
const EVERY_MS = 66;

function board(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = HALF_W * 2; c.height = HALF_H;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
  return [c, x];
}
async function open(camera: string | undefined, w: number, h: number): Promise<[HTMLVideoElement, MediaStream]> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(camera ? { deviceId: { exact: camera } } : {}), width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 15 } } });
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream;
  try { await v.play(); } catch (e) { for (const t of stream.getTracks()) t.stop(); throw e; }
  return [v, stream];
}
/** Draws again and again, also while the window is not looked at (a headset's browser stops the page's own frames). */
function every(f: () => void): () => void { const t = setInterval(() => { try { f(); } catch (e) { console.warn(e); } }, EVERY_MS); return () => clearInterval(t); }

const camera: Source = {
  id: 'camera', name: 'Camera', hint: 'You, cut out of your camera\u2019s picture. Works with any camera.',
  async start(o) {
    const [picture, x] = board();
    const [v, stream] = await open(o.camera, 640, 480);
    const { loadSegmenter } = await import('../callBackground');
    const cut = document.createElement('canvas'), soft = document.createElement('canvas'); soft.width = HALF_W; soft.height = HALF_H;
    const sx = soft.getContext('2d')!;
    let seg: Awaited<ReturnType<typeof loadSegmenter>> | null = null, busy = false, last = 0, known = false, stopped = false;
    loadSegmenter().then((s) => { if (stopped) return; seg = s; }, (e) => console.warn(e));
    const off = every(() => {
      if (v.readyState < 2) return;
      if (seg && !busy) {
        const now = Math.max(performance.now(), last + 1); busy = true; last = now;
        try {
          seg.segmentForVideo(v, now, (r) => {
            const m = r.confidenceMasks?.[r.confidenceMasks.length - 1];
            if (m) {
              const a = m.getAsFloat32Array();
              if (cut.width !== m.width || cut.height !== m.height) { cut.width = m.width; cut.height = m.height; }
              const cx = cut.getContext('2d')!, img = cx.createImageData(m.width, m.height), d = img.data;
              for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a[i] >= 0.6 ? 255 : 0; }
              cx.putImageData(img, 0, 0); known = true;
            }
            busy = false;
          });
        } catch { busy = false; }
      }
      // Until the outline is known nothing is shown: the room behind the person never leaves this device.
      if (!known) return;
      // The colours: the camera's picture, kept only inside the outline.
      sx.globalCompositeOperation = 'source-over'; sx.filter = 'none'; sx.clearRect(0, 0, HALF_W, HALF_H);
      sx.drawImage(cut, 0, 0, HALF_W, HALF_H);
      sx.globalCompositeOperation = 'source-in'; sx.drawImage(v, 0, 0, HALF_W, HALF_H);
      x.fillStyle = '#000'; x.fillRect(0, 0, HALF_W * 2, HALF_H);
      x.drawImage(soft, 0, 0);
      // The distances: the outline in the near grey, sinking towards its edge, so the cut-out is round and not a board.
      sx.globalCompositeOperation = 'source-over'; sx.clearRect(0, 0, HALF_W, HALF_H);
      sx.filter = 'blur(14px)'; sx.drawImage(cut, 0, 0, HALF_W, HALF_H); sx.filter = 'none';
      sx.globalCompositeOperation = 'destination-in'; sx.drawImage(cut, 0, 0, HALF_W, HALF_H);
      x.drawImage(soft, HALF_W, 0);
    });
    return { picture, how: CAMERA_HOW, stop() { stopped = true; off(); for (const t of stream.getTracks()) t.stop(); v.srcObject = null; } };
  },
};

const pair: Source = {
  id: 'pair', name: '3D camera', hint: 'A depth sensor whose software shows colours left and depth right as a camera.',
  async start(o) {
    const [picture, x] = board();
    const [v, stream] = await open(o.camera, 1280, 480);
    const how = o.how ?? PAIR_HOW, behind = Math.min(how.far, Math.max(how.near + 0.1, o.behind ?? 2.5));
    // The sensor's grey: lighter is nearer (white: `near`, black: nothing).
    const far = Math.round(255 * (1 - (behind - how.near) / (how.far - how.near)));
    const off = every(() => {
      if (v.readyState < 2) return;
      x.drawImage(v, 0, 0, HALF_W * 2, HALF_H);
      const img = x.getImageData(0, 0, HALF_W * 2, HALF_H), d = img.data;
      for (let y = 0; y < HALF_H; y++) {
        let c = y * HALF_W * 8, g = c + HALF_W * 4;
        for (let i = 0; i < HALF_W; i++, c += 4, g += 4) {
          const grey = d[g], m = grey <= far || grey < 6 ? 0 : how.near + (1 - grey / 255) * (how.far - how.near), out = greyOf(m, how);
          d[g] = d[g + 1] = d[g + 2] = out;
          // What is cut off behind the person is taken out of the colours too.
          if (out < GREY_NONE) d[c] = d[c + 1] = d[c + 2] = 0;
        }
      }
      x.putImageData(img, 0, 0);
    });
    return { picture, how, stop() { off(); for (const t of stream.getTracks()) t.stop(); v.srcObject = null; } };
  },
};

/**
 * The helper for sensors that a browser cannot read. It listens on this computer only and answers nobody but the
 * messenger's own address (it checks the page's origin). The page connects, and gets:
 *
 *   first a text: {"gatecape-sensor":1,"name":...,"w":512,"h":424,"wide":70.6,"high":60}
 *   then a picture at a time, as bytes: "GCS1", width and height (2 bytes each), the length of the colours
 *   (4 bytes), which way is up (3 numbers of 2 bytes, times 10000) and the sensor's height over the floor in
 *   millimetres (2 bytes; 0: not known); the colours as a JPEG of that size, already matched to the distances and
 *   black where there is nobody; and the distance of every point in millimetres (2 bytes each, 0: nothing).
 *   All numbers with the low byte first.
 *
 * The greys are stretched over the 1.75 metres round the person, not over the sensor's whole range, so the figure
 * keeps its fine shape on its way through the video; when the person leaves that span, it moves with them.
 */
/** Where the program is downloaded. */
export const KINECT_URL = 'https://github.com/quantag/capetown-app/releases/download/kinect/GateCape-Kinect.zip';
export const HELPER = 'ws://127.0.0.1:47370', HELPER_HEAD = 20, HELPER_MAX = 1024 * 640;
const SPAN = 1.75, STEP = 0.25;
const kinect: Source = {
  id: 'kinect', name: 'Kinect', hint: 'Kinect for Xbox One on this Windows computer, through the GateCape Kinect program.',
  async start() {
    const [picture, x] = board();
    const ws = new WebSocket(HELPER); ws.binaryType = 'arraybuffer';
    const none = new Error('GateCape Kinect does not answer on this computer. Start it, wait until it shows the sensor, and choose Kinect again.');
    const hello = await new Promise<{ wide: number; high: number }>((done, fail) => {
      const t = setTimeout(() => { ws.close(); fail(none); }, 6000);
      ws.onerror = ws.onclose = () => { clearTimeout(t); fail(none); };
      ws.onmessage = (e) => {
        clearTimeout(t);
        try { const j = JSON.parse(String(e.data)); if (j['gatecape-sensor'] !== 1) throw 0; const f = figureFrom({ wide: j.wide, high: j.high, near: 1, far: 2 }); if (!f) throw 0; done(f); } catch { ws.close(); fail(new Error('The program on this computer is not GateCape Kinect, or it is too old.')); }
      };
    });
    const grey = document.createElement('canvas'), gx = grey.getContext('2d')!;
    let how: Figure = { wide: hello.wide, high: hello.high, near: 1, far: 1 + SPAN }, want: Figure | null = null, tell: ((how: Figure) => boolean) | null = null, busy = false, stopped = false;
    ws.onerror = null; ws.onclose = () => { if (!stopped) { x.fillStyle = '#000'; x.fillRect(0, 0, HALF_W * 2, HALF_H); } };
    ws.onmessage = async (e) => {
      if (busy || stopped || !(e.data instanceof ArrayBuffer) || e.data.byteLength < HELPER_HEAD) return;
      const v = new DataView(e.data), w = v.getUint16(4, true), h = v.getUint16(6, true), jpeg = v.getUint32(8, true);
      if (v.getUint32(0) !== 0x47435331 || !w || !h || w * h > HELPER_MAX || e.data.byteLength !== HELPER_HEAD + jpeg + w * h * 2) return;
      busy = true;
      try {
        const colours = await createImageBitmap(new Blob([new Uint8Array(e.data, HELPER_HEAD, jpeg)], { type: 'image/jpeg' }));
        if (stopped) { colours.close(); return; }
        const depth = new DataView(e.data, HELPER_HEAD + jpeg);
        // Where the person is: the nearest and the furthest point, without the few stray ones.
        const hist = new Uint32Array(400); let n = 0;
        for (let i = 0; i < w * h; i++) { const mm = depth.getUint16(i * 2, true); if (mm) { hist[Math.min(399, mm / 20 | 0)]++; n++; } }
        let lo = 0, hi = 399;
        if (n > 200) { let c = 0; while (lo < 399 && (c += hist[lo]) < n * 0.02) lo++; c = 0; while (hi > 0 && (c += hist[hi]) < n * 0.02) hi--; }
        const min = lo * 0.02, max = (hi + 1) * 0.02;
        const up = { x: v.getInt16(12, true) / 10000, y: v.getInt16(14, true) / 10000, z: v.getInt16(16, true) / 10000, h: v.getUint16(18, true) / 1000 };
        const floor = figureFrom({ ...how, floor: up })?.floor;
        if (n > 200 && (min < how.near + 0.02 || max > how.far - 0.02 || !!floor !== !!how.floor || (floor && how.floor && (Math.abs(floor.h - how.floor.h) > 0.05 || Math.abs(floor.z - how.floor.z) > 0.03)))) {
          const near = Math.max(0.25, Math.floor((min - 0.1) / STEP) * STEP);
          want = { wide: how.wide, high: how.high, near, far: near + Math.max(SPAN, Math.ceil((max + 0.1 - near) / STEP) * STEP), ...(floor ? { floor } : {}) };
        }
        // The new reading holds from the picture on with which the others were told of it.
        if (want && (!tell || tell(want))) { how = want; shown.how = how; want = null; }
        if (grey.width !== w || grey.height !== h) { grey.width = w; grey.height = h; }
        const img = gx.createImageData(w, h), d = img.data;
        for (let i = 0; i < w * h; i++) { const g = greyOf(depth.getUint16(i * 2, true) / 1000, how); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g; d[i * 4 + 3] = 255; }
        gx.putImageData(img, 0, 0);
        x.imageSmoothingEnabled = true; x.drawImage(colours, 0, 0, HALF_W, HALF_H); colours.close();
        // Shades are not mixed with their neighbours here: a mixed shade at an outline would be a wrong distance.
        x.imageSmoothingEnabled = false; x.drawImage(grey, HALF_W, 0, HALF_W, HALF_H);
      } catch (err) { console.warn(err); } finally { busy = false; }
    };
    const shown: Shown = { picture, how, stop() { stopped = true; ws.close(); }, watch(f) { tell = f; } };
    return shown;
  },
};

/** A drawn figure: head and shoulders with real roundness, nodding a little. */
export function drawExample(x: CanvasRenderingContext2D, t: number, how: Figure = EXAMPLE_HOW): void {
  const W = HALF_W, H = HALF_H, nod = Math.sin(t * 1.3) * 5, sway = Math.sin(t * 0.7) * 8;
  x.fillStyle = '#000'; x.fillRect(0, 0, W * 2, H);
  const shape = (ox: number, fill: (cx: number, cy: number, r: number, part: 'head' | 'body' | 'neck') => CanvasGradient | string, face: boolean) => {
    x.save(); x.beginPath(); x.rect(ox, 0, W, H); x.clip();
    const cx = ox + W / 2 + sway, hy = 132 + nod;
    x.fillStyle = fill(cx, 300, 190, 'body'); x.beginPath(); x.ellipse(cx, 330, 150, 110, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = fill(cx, 215, 40, 'neck'); x.fillRect(cx - 26, 180 + nod, 52, 60);
    x.fillStyle = fill(cx, hy, 78, 'head'); x.beginPath(); x.ellipse(cx, hy, 66, 80, 0, 0, Math.PI * 2); x.fill();
    if (face) {
      x.fillStyle = '#3b2a22'; x.beginPath(); x.ellipse(cx, hy - 44, 68, 46, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#1f2a37'; for (const s of [-1, 1]) { x.beginPath(); x.arc(cx + s * 24, hy - 4, 6, 0, Math.PI * 2); x.fill(); }
      x.strokeStyle = '#8a3b2e'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.arc(cx, hy + 26, 20, 0.2, Math.PI - 0.2); x.stroke();
    }
    x.restore();
  };
  shape(0, (_cx, _cy, _r, part) => (part === 'body' ? '#2f7f8f' : '#e8b998'), true);
  // The distance: the middle of each part is nearest, its rim lies further back, like a ball's.
  const round = (cx: number, cy: number, r: number, near: number, deep: number) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    for (let i = 0; i <= 8; i++) { const q = i / 8, v = greyOf(near + deep * (1 - Math.sqrt(1 - q * q * 0.98)), how); g.addColorStop(q, `rgb(${v},${v},${v})`); }
    return g;
  };
  shape(W, (cx, cy, r, part) => (part === 'head' ? round(cx, cy, r, 0.9, 0.16) : part === 'neck' ? round(cx, cy, r * 2, 1.0, 0.05) : round(cx, cy, r, 0.98, 0.2)), false);
}
const EXAMPLE_HOW: Figure = { wide: 58, high: 45, near: 0.8, far: 1.4 };
const example: Source = {
  id: 'example', name: 'Example figure', hint: 'A drawn figure, to see how it looks.',
  async start() {
    const [picture, x] = board(), t0 = performance.now();
    drawExample(x, 0);
    const off = every(() => drawExample(x, (performance.now() - t0) / 1000));
    return { picture, how: EXAMPLE_HOW, stop: off };
  },
};

export const SOURCES: Source[] = [camera, kinect, pair, example];
export const sourceOf = (id: string): Source | undefined => SOURCES.find((s) => s.id === id);
