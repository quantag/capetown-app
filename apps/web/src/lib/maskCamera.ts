// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Masks and filters on the camera in a video call. The camera picture is redrawn on this device, frame by frame,
// and the redrawn picture is what goes into the (end-to-end encrypted) call. Nothing is sent anywhere for this.
import type { Track, TrackProcessor, VideoProcessorOptions } from 'livekit-client';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { FILTERS, applyFilter, drawMask, findFacesInVideo, loadFaces, type Face, type Filter, type Mask } from './masks';

/** What the person chose for their camera; kept for the length of the page, so it survives a camera switch. */
export const look: { filter: Filter; mask: Mask | null } = { filter: FILTERS[0], mask: null };
export const lookIsPlain = (): boolean => look.filter.id === 'none' && !look.mask;

/** A phone or computer that will probably not keep up with finding a face in every frame of a call. */
export function masksLikelySlow(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency ?? 4) < 4 || (n.deviceMemory ?? 4) < 4;
}
/** Finding the face may take this long per frame on average before the mask is switched off. */
export const SLOW_MS = 90;
const SLOW_FRAMES = 45;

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
    this.video = undefined; this.canvas = undefined; this.faces = [];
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
    const x = c.getContext('2d', { willReadFrequently: !('filter' in CanvasRenderingContext2D.prototype) })!;
    const f = look.filter;
    if (f.m && 'filter' in x) { x.filter = f.css; x.drawImage(v, 0, 0, c.width, c.height); x.filter = 'none'; }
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
}
