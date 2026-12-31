// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Painter, effectNo, transitionNo, type Layer } from './gl';
import type { Media } from './media';
import { duration, frameAt, layout, lenOf, sizeFor, soon, type Clip, type Frame, type Placed, type Project, type Seen } from './model';
import { drawTexts, type Box } from './text';

/**
 * VideoEdit: plays a film and records it. The browser's own video players run the files (a few of them, used again
 * and again for the clips that are due); every frame, their pictures are joined by ./gl.ts and the texts are drawn
 * over them, on one canvas. That canvas is what is seen while editing, and what is recorded for the finished file,
 * together with the mixed sound.
 *
 * The film has its own clock. When a file is not ready for the moment that is due (it is still looking for the
 * place), the clock and the recording wait for it: so the finished video has every frame at its place, even on a
 * slow device. Recording takes as long as the film is.
 */
interface Seat { el: HTMLVideoElement; key: string; clip: string | null; src: string | null; fresh: boolean; node?: MediaElementAudioSourceNode; gain?: GainNode; silent: boolean; failed: boolean; since: number }
export interface Made { file: Blob; type: string; ending: string }
/** What the finished file can be, best first. MP4 where the browser records it, else WebM. */
const KINDS: [type: string, ending: string][] = [['video/mp4;codecs=avc1.640028,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm']];
export const recordKind = (): [string, string] | null => (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? null : KINDS.find((k) => MediaRecorder.isTypeSupported(k[0])) ?? null);
const SEATS = 10, AHEAD = 2.5, PATIENCE = 8000;

export class Player {
  private painter: Painter;
  private g: CanvasRenderingContext2D;
  private media = new Map<string, Media>();
  private seats: Seat[] = [];
  private project: Project = { aspect: '9:16', main: [], over: [], audio: [], texts: [] };
  private placed: Placed[] = [];
  private raf = 0; private last = 0; private dirty = true; private waitSince = 0;
  private ctx: AudioContext | null = null; private master: GainNode | null = null; private tape: MediaStreamAudioDestinationNode | null = null;
  private rec: MediaRecorder | null = null; private recEnd: ((e?: Error) => void) | null = null;
  private side = 540;
  t = 0; total = 0; playing = false; waiting = false;
  /** Where the texts of the picture lie, in pixels of the canvas. */
  boxes: Box[] = [];
  /** Told on every frame that moved the clock, and when playing begins or ends. */
  onTime: (t: number) => void = () => {}; onPlay: (playing: boolean) => void = () => {};

  constructor(readonly out: HTMLCanvasElement) {
    this.painter = new Painter(2, 2);
    this.g = out.getContext('2d')!;
    this.raf = requestAnimationFrame(this.step);
    document.addEventListener('visibilitychange', this.hidden);
  }
  // ---------- the film and its files ----------
  add(m: Media) { this.media.set(m.source.id, m); }
  forget(id: string) { this.media.delete(id); this.painter.drop(`s:${id}`); for (const s of this.seats) if (s.src === id) this.empty(s); }
  set(p: Project) {
    this.project = p; this.placed = layout(p.main); this.total = duration(p);
    if (!this.rec) this.fit(this.side);
    if (this.t > this.total) this.t = this.total;
    this.dirty = true;
  }
  /** The shorter side of the picture while editing, in pixels. */
  fit(side: number) { this.side = side; const [w, h] = sizeFor(this.project.aspect, side); if (this.out.width !== w || this.out.height !== h) { this.out.width = w; this.out.height = h; this.painter.resize(w, h); this.dirty = true; } }
  seek(t: number) { this.t = Math.min(Math.max(0, t), this.total); this.dirty = true; this.onTime(this.t); }
  play() {
    if (this.playing || this.total <= 0) return;
    if (this.t >= this.total - 0.05) this.t = 0;
    this.sound(); this.bless();
    this.playing = true; this.waiting = true; this.waitSince = performance.now(); this.onPlay(true);
  }
  pause() { if (!this.playing) return; this.playing = false; this.waiting = false; for (const s of this.seats) if (!s.el.paused) s.el.pause(); this.dirty = true; this.onPlay(false); }

  // ---------- sound ----------
  /** The mixer. It may only begin after a press of the person, which is why Play makes it. */
  private sound() {
    if (!this.ctx) {
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); } catch { this.ctx = null; return; }
      for (const s of this.seats) this.wire(s);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
  }
  private wire(s: Seat) {
    if (!this.ctx || !this.master || s.node) return;
    try { s.node = this.ctx.createMediaElementSource(s.el); s.gain = this.ctx.createGain(); s.node.connect(s.gain); s.gain.connect(this.master); s.el.muted = false; s.el.volume = 1; } catch { /* it plays by itself then */ }
  }
  /**
   * A phone lets a player with sound start only from a press of the person. So at every press of Play all players
   * are started and stopped once; after that they may start by themselves when their clip is due.
   */
  private bless() {
    while (this.seats.length < 4) this.seat();
    for (const s of this.seats) {
      if (!s.el.paused || !s.el.currentSrc || s.el.ended) continue;
      const p = s.el.play();
      if (p) p.then(() => { if (!this.playing || this.waiting || !this.active(s)) s.el.pause(); }).catch(() => {});
    }
  }
  private active(s: Seat) { const f = this.now; return !!s.clip && !!f && [f.a, f.b, ...f.over, ...f.audio].some((x) => x?.clip.id === s.clip); }

  // ---------- the players ----------
  private seat(): Seat {
    const el = document.createElement('video');
    el.playsInline = true; el.preload = 'auto'; el.muted = !this.ctx; el.setAttribute('playsinline', ''); el.disableRemotePlayback = true;
    const s: Seat = { el, key: `e:${this.seats.length}`, clip: null, src: null, fresh: false, silent: false, failed: false, since: 0 };
    for (const ev of ['seeked', 'loadeddata', 'canplay']) el.addEventListener(ev, () => { this.dirty = true; });
    el.addEventListener('error', () => { if (s.src) s.failed = true; this.dirty = true; });
    this.seats.push(s); this.wire(s);
    return s;
  }
  private empty(s: Seat) { s.el.pause(); s.el.removeAttribute('src'); s.el.load(); s.clip = null; s.src = null; s.fresh = false; s.failed = false; }
  /** The player of a clip. One that is free and already holds the same file is taken first. */
  private seatOf(c: Clip, keep: Set<string>): Seat | null {
    const m = this.media.get(c.src);
    if (!m || m.image) return null;
    let s = this.seats.find((x) => x.clip === c.id);
    if (s) return s;
    const free = this.seats.filter((x) => !x.clip || !keep.has(x.clip));
    s = free.find((x) => x.src === c.src) ?? free.find((x) => !x.src) ?? free[0] ?? (this.seats.length < SEATS ? this.seat() : undefined);
    if (!s) return null;
    s.el.pause(); s.clip = c.id; s.fresh = false; s.failed = false; s.since = performance.now();
    if (s.src !== c.src) { s.src = c.src; s.silent = false; s.el.muted = !s.node; s.el.src = m.url; s.el.load(); }
    try { s.el.currentTime = c.in; } catch { /* once it is loaded */ }
    return s;
  }
  private ready(s: Seat, st: number) { return s.failed || s.el.ended || s.el.readyState >= 2 && !s.el.seeking && Math.abs(s.el.currentTime - st) <= 0.3; }

  private now: Frame | null = null;
  private step = (time: number) => {
    this.raf = requestAnimationFrame(this.step);
    const dt = Math.min(0.1, Math.max(0, (time - this.last) / 1000)); this.last = time;
    const run = this.playing && !this.waiting;
    if (run) { this.t += dt; if (this.t >= this.total) { this.t = this.total; this.finish(); } }
    if (!this.playing && !this.dirty) return;
    this.dirty = false;
    const f = this.now = frameAt(this.project, this.t, this.placed), seen = [f.a, f.b, ...f.over, ...f.audio].filter((x): x is Seen => !!x);
    const next = soon(this.project, this.t, AHEAD, this.placed), keep = new Set([...seen.map((x) => x.clip.id), ...next.map((c) => c.id)]);
    let all = true;
    const going = this.playing && !this.waiting;
    for (const x of seen) {
      const s = this.seatOf(x.clip, keep);
      if (!s) continue;
      const el = s.el, gain = s.silent ? 0 : x.gain;
      if (el.playbackRate !== x.clip.speed) el.playbackRate = x.clip.speed;
      if (s.gain) s.gain.gain.value = gain; else { el.volume = Math.min(1, gain); el.muted = gain === 0; }
      if (!this.ready(s, x.st) && !(performance.now() - s.since > PATIENCE && el.readyState < 2)) all = false;
      if (going) { if (el.paused && !el.ended && !s.failed) this.start(s); }
      else { if (!el.paused) el.pause(); if (!el.seeking && !(el.ended && x.st >= el.duration - 0.3) && el.readyState >= 1 && Math.abs(el.currentTime - x.st) > 0.04) { try { el.currentTime = x.st; } catch { /* soon */ } } }
    }
    // What comes soon stands ready at its beginning; what is neither seen nor due rests.
    for (const c of next) { const s = this.seatOf(c, keep); if (s && !s.el.seeking && s.el.readyState >= 1 && s.el.paused && Math.abs(s.el.currentTime - c.in) > 0.04) { try { s.el.currentTime = c.in; } catch { /* soon */ } } }
    for (const s of this.seats) if (s.clip && !keep.has(s.clip)) { if (!s.el.paused) s.el.pause(); s.clip = null; }
    if (this.playing) {
      if (!all && !this.waiting) { this.waiting = true; this.waitSince = performance.now(); if (this.rec?.state === 'recording') this.rec.pause(); }
      else if (all && this.waiting && !this.held) { this.waiting = false; if (this.rec?.state === 'paused') this.rec.resume(); this.dirty = true; }
    }
    this.paint(f);
    if (run) this.onTime(this.t);
  };
  private start(s: Seat) {
    const p = s.el.play();
    // A phone that refuses a player with sound gets it without sound, rather than a film that stands still.
    if (p) p.catch((e) => { if (e?.name === 'NotAllowedError' && !s.silent) { s.silent = true; s.el.muted = true; if (s.gain) s.gain.gain.value = 0; this.dirty = true; } });
  }
  private layer(x: Seen, start: number): Layer | null {
    const m = this.media.get(x.clip.src), c = x.clip;
    if (!m || m.source.kind === 'audio') return null;
    let key: string;
    if (m.image) { key = `s:${c.src}`; if (!this.painter.has(key)) this.painter.put(key, m.image, m.image.width, m.image.height); }
    else {
      const s = this.seats.find((y) => y.clip === c.id);
      if (!s) return null;
      if (s.el.readyState >= 2 && s.el.videoWidth) s.fresh = this.painter.put(s.key, s.el, s.el.videoWidth, s.el.videoHeight) || s.fresh;
      if (!s.fresh) return null;
      key = s.key;
    }
    const len = lenOf(c), time = Math.max(0, this.t - start);
    return { key, fx: effectNo(c.effect), power: c.power, time, prog: len ? Math.min(1, time / len) : 0, fit: c.fit, x: c.x, y: c.y, scale: c.scale, opacity: c.opacity };
  }
  private startOf(id: string) { return this.placed.find((m) => m.clip.id === id)?.start ?? 0; }
  private paint(f: Frame) {
    const W = this.out.width, H = this.out.height, g = this.g;
    try {
      this.painter.draw(f.a ? this.layer(f.a, this.startOf(f.a.clip.id)) : null, f.b ? this.layer(f.b, this.startOf(f.b.clip.id)) : null, transitionNo(f.trans), f.p, f.over.map((x) => this.layer(x, x.clip.at)).filter((l): l is Layer => !!l));
      if (this.painter.ok) g.drawImage(this.painter.canvas, 0, 0, W, H); else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
    } catch (e) { console.warn(e); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
    this.boxes = drawTexts(g, f.texts, W, H);
    this.out.dataset.painted = String(Number(this.out.dataset.painted ?? 0) + 1);
  }
  /** Draws the film anew at the next frame (after a change that the clock does not show). */
  touch() { this.dirty = true; }
  private finish() {
    this.playing = false; this.waiting = false;
    for (const s of this.seats) if (!s.el.paused) s.el.pause();
    this.onPlay(false); this.onTime(this.t);
    const end = this.recEnd;
    // The last frame is drawn, then the recording closes.
    if (end) setTimeout(() => end(), 250);
  }
  /** A window that is not seen draws nothing, so the film waits there until it is seen again. */
  private held = false;
  /** App Lock: under the lock screen nothing plays and nothing sounds; a recording waits and goes on afterwards. */
  hold(on: boolean) {
    this.held = on;
    if (on && this.playing && !this.rec) { this.pause(); return; }
    if (on && this.playing) { this.waiting = true; this.waitSince = performance.now(); for (const s of this.seats) if (!s.el.paused) s.el.pause(); if (this.rec?.state === 'recording') this.rec.pause(); }
  }
  private hidden = () => { if (document.hidden && this.playing && !this.waiting) { this.waiting = true; this.waitSince = performance.now(); for (const s of this.seats) if (!s.el.paused) s.el.pause(); if (this.rec?.state === 'recording') this.rec.pause(); } };

  // ---------- the finished file ----------
  /**
   * Plays the film once from its beginning and records it: `side` is the shorter side of the picture in pixels.
   * Must be called from a press of the person (the sound needs it).
   */
  record(side: number, fps: number, bits: number): Promise<Made> {
    const kind = recordKind();
    if (!kind) return Promise.reject(new Error('This browser cannot record a video.'));
    if (this.rec) return Promise.reject(new Error('A video is being made already.'));
    if (this.total <= 0) return Promise.reject(new Error('The film is empty.'));
    this.pause(); this.sound();
    const [w, h] = sizeFor(this.project.aspect, side);
    this.out.width = w; this.out.height = h; this.painter.resize(w, h);
    return new Promise<Made>((yes, no) => {
      const parts: Blob[] = [];
      let rec: MediaRecorder, stream: MediaStream, failed: Error | null = null;
      const close = () => { this.rec = null; this.recEnd = null; stream?.getTracks().forEach((t) => t.stop()); if (this.tape && this.master) { try { this.master.disconnect(this.tape); } catch { /* was not joined */ } } this.tape = null; this.fit(this.side); this.dirty = true; };
      try {
        stream = this.out.captureStream(fps);
        if (this.ctx && this.master) { this.tape = this.ctx.createMediaStreamDestination(); this.master.connect(this.tape); for (const t of this.tape.stream.getAudioTracks()) stream.addTrack(t); }
        rec = new MediaRecorder(stream, { mimeType: kind[0], videoBitsPerSecond: bits, audioBitsPerSecond: 160_000 });
      } catch (e: any) { close(); return no(new Error(`The recording could not begin: ${e?.message ?? e}`)); }
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onerror = (e: any) => { failed = new Error(`The recording broke off: ${e?.error?.message ?? 'unknown fault'}`); this.pause(); try { rec.stop(); } catch { close(); no(failed); } };
      rec.onstop = () => { close(); if (failed) no(failed); else if (!parts.length) no(new Error('Nothing was recorded.')); else yes({ file: new Blob(parts, { type: kind[0].split(';')[0] }), type: kind[0].split(';')[0], ending: kind[1] }); };
      this.rec = rec;
      this.recEnd = (e) => { if (e) failed = e; this.recEnd = null; if (rec.state !== 'inactive') rec.stop(); else { close(); no(e ?? new Error('Nothing was recorded.')); } };
      this.t = 0; this.onTime(0);
      // The recording begins paused: the clock lets it run as soon as the first files are ready.
      rec.start(1000); rec.pause();
      this.play();
    });
  }
  /** Breaks a recording off; its promise then fails with this error. */
  stopRecording() { const end = this.recEnd; if (end) { this.pause(); end(new Error('Stopped.')); } }
  get recording() { return !!this.rec; }
  end() {
    cancelAnimationFrame(this.raf); document.removeEventListener('visibilitychange', this.hidden);
    this.stopRecording();
    for (const s of this.seats) { s.el.pause(); s.el.removeAttribute('src'); s.el.load(); }
    this.seats = []; this.painter.end(); void this.ctx?.close().catch(() => {}); this.ctx = null;
  }
}
