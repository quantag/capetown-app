// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Masks and filters on the camera in a video call. The camera picture is redrawn on this device, frame by frame,
// and the redrawn picture is what goes into the (end-to-end encrypted) call. Nothing is sent anywhere for this.
import { Track, createLocalVideoTrack, type Room, type TrackProcessor, type VideoProcessorOptions } from 'livekit-client';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { backdrop, backdropCanvas, loadSegmenter } from './callBackground';
import { FILTERS, applyFilter, drawMask, findFacesInVideo, loadFaces, type Face, type Filter, type Mask } from './masks';

/** What the person chose for their camera; kept for the length of the page, so it survives a camera switch. */
export const look: { filter: Filter; mask: Mask | null } = { filter: FILTERS[0], mask: null };
export const lookIsPlain = (): boolean => look.filter.id === 'none' && !look.mask && backdrop.now.kind === 'none';

/** A phone or computer that will probably not keep up with finding a face in every frame of a call. */
export function masksLikelySlow(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency ?? 4) < 4 || (n.deviceMemory ?? 4) < 4;
}
/** Finding the face may take this long per frame on average before the mask is switched off. */
export const SLOW_MS = 90;
const SLOW_FRAMES = 45;

/** Canvas filters (blur, colour) exist in this browser; Safari has none and gets the slower ways. */
const HAS_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
/** Whether the model's values mean "person" (true) or "background"; set after looking at what it gives (see e2e/call-backdrop.mjs). */
const PERSON_HIGH = true;

export class MaskProcessor implements TrackProcessor<Track.Kind.Video> {
  name = 'capetown-masks';
  processedTrack?: MediaStreamTrack;
  /** Called when the device proved too slow and the mask was taken off (filters stay). */
  onSlow?: () => void;
  /** Called when redrawing keeps failing: the caller goes back to the plain camera and says so. */
  onFail?: () => void;
  private fails = 0;
  private video?: HTMLVideoElement;
  private canvas?: HTMLCanvasElement;
  private timer: number | null = null;
  private live = false;
  private faces: Face[] = [];
  private lm: FaceLandmarker | null = null;
  private spent = 0; private frames = 0; private lastT = 0;
  // Virtual background: the person cut out of the picture (see lib/callBackground.ts).
  private seg: ImageSegmenter | null = null;
  private segBusy = false; private segT = 0;
  private cut: HTMLCanvasElement | null = null;   // the latest outline of the person, as transparency
  private person: HTMLCanvasElement | null = null; // the camera picture with everything but the person removed
  private small: HTMLCanvasElement | null = null;  // for a blur where the browser has no canvas filter

  async init(opts: VideoProcessorOptions): Promise<void> {
    const v = this.video = document.createElement('video');
    v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([opts.track]);
    await v.play().catch(() => {});
    const s = opts.track.getSettings();
    const c = this.canvas = document.createElement('canvas');
    c.width = v.videoWidth || s.width || 640; c.height = v.videoHeight || s.height || 480;
    // Draw once before the stream is taken, so the first frame sent is a picture and not an empty canvas.
    this.live = true; this.frame();
    this.processedTrack = c.captureStream(30).getVideoTracks()[0];
    this.loop();
  }
  async restart(opts: VideoProcessorOptions): Promise<void> { await this.destroy(); await this.init(opts); }
  async destroy(): Promise<void> {
    this.live = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.processedTrack?.stop(); this.processedTrack = undefined;
    if (this.video) { this.video.pause(); this.video.srcObject = null; }
    this.video = undefined; this.canvas = undefined; this.faces = []; this.cut = null; this.segBusy = false;
  }
  // A timer and not requestAnimationFrame: the call must keep sending while the app is not in front.
  private loop() {
    if (!this.live) return;
    const t0 = performance.now();
    // Never a frozen picture that looks live: after a second of failed frames the plain camera comes back.
    try { this.frame(); this.fails = 0; } catch { if (++this.fails === 30) { this.onFail?.(); return; } }
    this.timer = window.setTimeout(() => this.loop(), Math.max(4, 33 - (performance.now() - t0)));
  }
  private frame() {
    const v = this.video, c = this.canvas;
    if (!v || !c || v.readyState < 2) return;
    if (v.videoWidth && (c.width !== v.videoWidth || c.height !== v.videoHeight)) { c.width = v.videoWidth; c.height = v.videoHeight; }
    const x = c.getContext('2d', { willReadFrequently: !HAS_FILTER })!;
    const f = look.filter;
    if (backdrop.now.kind !== 'none') this.withBackdrop(x, v, c);
    else if (f.m && HAS_FILTER) { x.filter = f.css; x.drawImage(v, 0, 0, c.width, c.height); x.filter = 'none'; }
    else { x.drawImage(v, 0, 0, c.width, c.height); applyFilter(x, f); }
    if (!look.mask) { this.faces = []; return; }
    if (!this.lm) { loadFaces().then((lm) => { this.lm = lm; }).catch(() => { look.mask = null; this.onSlow?.(); }); return; }
    const now = performance.now();
    if (now > this.lastT) {
      this.lastT = now;
      findFacesInVideo(this.lm, v, now).then((faces) => {
        this.faces = faces;
        this.spent += performance.now() - now; this.frames++;
        if (this.frames >= SLOW_FRAMES) {
          if (this.spent / this.frames > SLOW_MS && look.mask) { look.mask = null; this.faces = []; this.onSlow?.(); }
          this.spent = 0; this.frames = 0;
        }
      }).catch(() => {});
    }
    for (const face of this.faces) drawMask(x, look.mask, face);
  }
  /** The whole picture blurred beyond recognition: the background for "Blur", and what is sent while no outline is known. */
  private blurred(x: CanvasRenderingContext2D, v: HTMLVideoElement, c: HTMLCanvasElement, strong: boolean) {
    if (HAS_FILTER) { x.filter = `blur(${Math.round(c.width / (strong ? 28 : 55))}px)`; x.drawImage(v, 0, 0, c.width, c.height); x.filter = 'none'; return; }
    const s = this.small ??= document.createElement('canvas'); s.width = strong ? 16 : 32; s.height = Math.max(8, Math.round(s.width * c.height / c.width));
    s.getContext('2d')!.drawImage(v, 0, 0, s.width, s.height);
    x.imageSmoothingEnabled = true; x.drawImage(s, 0, 0, c.width, c.height);
  }
  private withBackdrop(x: CanvasRenderingContext2D, v: HTMLVideoElement, c: HTMLCanvasElement) {
    // Find the person's outline; one search at a time, the picture goes on with the latest outline meanwhile.
    if (!this.seg) loadSegmenter().then((s) => { this.seg = s; }).catch(() => { /* stays blurred, see below */ });
    else if (!this.segBusy) {
      const now = Math.max(performance.now(), this.segT + 1);
      this.segBusy = true; this.segT = now;
      try {
        this.seg.segmentForVideo(v, now, (r) => {
          const m = r.confidenceMasks?.[r.confidenceMasks.length - 1];
          if (m) {
            const a = m.getAsFloat32Array(), cut = this.cut ??= document.createElement('canvas');
            if (cut.width !== m.width || cut.height !== m.height) { cut.width = m.width; cut.height = m.height; }
            const cx = cut.getContext('2d')!, img = cx.createImageData(m.width, m.height), d = img.data;
            // Sharpened around the middle, so the edge is soft but the room does not shine through.
            for (let i = 0; i < a.length; i++) { const p = PERSON_HIGH ? a[i] : 1 - a[i]; d[i * 4 + 3] = p <= 0.35 ? 0 : p >= 0.65 ? 255 : ((p - 0.35) / 0.3) * 255; }
            cx.putImageData(img, 0, 0);
          }
          this.segBusy = false;
        });
      } catch { this.segBusy = false; }
    }
    // Until an outline is known nothing of the room is sent in the clear: the whole picture is blurred.
    if (!this.cut) { this.blurred(x, v, c, true); return; }
    const bg = backdropCanvas(c.width, c.height);
    if (bg) x.drawImage(bg, 0, 0); else this.blurred(x, v, c, false);
    const p = this.person ??= document.createElement('canvas');
    if (p.width !== c.width || p.height !== c.height) { p.width = c.width; p.height = c.height; }
    const px = p.getContext('2d')!;
    px.globalCompositeOperation = 'copy';
    if (look.filter.m && HAS_FILTER) px.filter = look.filter.css;
    px.drawImage(v, 0, 0, p.width, p.height);
    if (HAS_FILTER) px.filter = 'none';
    px.globalCompositeOperation = 'destination-in'; px.imageSmoothingEnabled = true;
    px.drawImage(this.cut, 0, 0, p.width, p.height);
    px.globalCompositeOperation = 'source-over';
    x.drawImage(p, 0, 0);
  }
}

/**
 * Switches the camera on. With a background, mask or filter chosen, the camera picture is redrawn from its very
 * first frame: the track gets its processor before it is published, so the room is never sent in the clear.
 */
export async function cameraOn(room: Room): Promise<MaskProcessor | null> {
  const lp = room.localParticipant;
  if (lookIsPlain() || lp.getTrackPublication(Track.Source.Camera)?.videoTrack) { await lp.setCameraEnabled(true); return null; }
  const track = await createLocalVideoTrack(room.options.videoCaptureDefaults);
  const p = new MaskProcessor();
  try { await track.setProcessor(p); await lp.publishTrack(track); } catch (e) { track.stop(); throw e; }
  return p;
}
