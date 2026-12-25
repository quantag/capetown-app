// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { drawn, micBuffer } from '../lib/synth/sound';
import { ENGINES, KITS, MIC, STEPS, TRACKS, lengthOf } from '../lib/synth/song';
import type { Machine } from '../lib/synth/machine';

/** The small screen of the Pocket Synth: big square dots, one picture per page. Nothing here is heard or changed. */
export type Page = 'synth' | 'drum' | 'tape' | 'mix';
export const COLOURS = ['#2b5cf0', '#5fcf93', '#f29a1f', '#ee6352', '#cfc7bd'];
const INK = '#f1efe9', DIM = '#6b7079', DOT = '#4a4e57', BACK = '#1b1d23';

// Letters of five by seven dots, one byte per column, from the space to the z.
const FONT = '0000000000' + '00005F0000' + '0007000700' + '147F147F14' + '242A7F2A12' + '2313086462' + '3649562050' + '0008070300' + '001C224100' + '0041221C00' + '2A1C7F1C2A' + '08083E0808' + '0080703000' + '0808080808' + '0000606000' + '2010080402'
  + '3E5149453E' + '00427F4000' + '7249494946' + '2141494D33' + '1814127F10' + '2745454539' + '3C4A494931' + '4121110907' + '3649494936' + '464949291E' + '0000140000' + '0040340000' + '0008142241' + '1414141414' + '0041221408' + '0201590906'
  + '3E415D594E' + '7C1211127C' + '7F49494936' + '3E41414122' + '7F4141413E' + '7F49494941' + '7F09090901' + '3E41415173' + '7F0808087F' + '00417F4100' + '2040413F01' + '7F08142241' + '7F40404040' + '7F021C027F' + '7F0408107F' + '3E4141413E'
  + '7F09090906' + '3E4151215E' + '7F09192946' + '2649494932' + '03017F0103' + '3F4040403F' + '1F2040201F' + '3F4038403F' + '6314081463' + '0304780403' + '6159494D43' + '007F414141' + '0204081020' + '004141417F' + '0402010204' + '4040404040'
  + '0003070800' + '2054547840' + '7F28444438' + '3844444428' + '384444287F' + '3854545418' + '00087E0902' + '18A4A49C78' + '7F08040478' + '00447D4000' + '2040403D00' + '7F10284400' + '00417F4000' + '7C04780478' + '7C08040478' + '3844444438'
  + 'FC18242418' + '18242418FC' + '7C08040408' + '4854545424' + '04043F4424' + '3C4040207C' + '1C2040201C' + '3C4030403C' + '4428102844' + '4C9090907C' + '4464544C44';

type G = CanvasRenderingContext2D;
export function text(g: G, s: string, x: number, y: number, colour: string, k = 1) {
  g.fillStyle = colour;
  for (const ch of s) {
    const i = (ch.charCodeAt(0) - 32) * 10;
    if (i >= 0 && i < FONT.length) for (let c = 0; c < 5; c++) { const b = parseInt(FONT.slice(i + c * 2, i + c * 2 + 2), 16); for (let r = 0; r < 8; r++) if (b & (1 << r)) g.fillRect(x + c * k, y + r * k, k, k); }
    x += 6 * k;
  }
}
const ring = (g: G, x: number, y: number, colour: string) => { g.fillStyle = colour; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const d = Math.hypot(a, b); if (d < 4.6 && d > 2.2) g.fillRect(Math.round(x) + a, Math.round(y) + b, 1, 1); } g.fillStyle = BACK; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.hypot(a, b) <= 2.2) g.fillRect(Math.round(x) + a, Math.round(y) + b, 1, 1); };

export interface Look { page: Page; shift: boolean; pad: number; strip: number; /** A knob being turned: its name and value. */ say: string | null; mic: { level: number; time: number } | null }

export class Screen {
  private bins = new Uint8Array(256); private peaks: number[] = []; private turn = 0; private last = 0; private loud = 0;
  draw(cv: HTMLCanvasElement, m: Machine, look: Look) {
    // About three hundred dots across on a computer; fewer on a phone, so that the letters stay readable.
    const cw = cv.clientWidth, ch = cv.clientHeight; if (!cw || !ch) return;
    const W = ch < 110 ? 300 : Math.round(Math.max(210, Math.min(300, cw / 1.6))), H = Math.round((W * ch) / cw);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d')!, now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    g.fillStyle = BACK; g.fillRect(0, 0, W, H);
    const [l, r] = m.loud(); this.loud = Math.max(Math.max(l, r), this.loud * 0.9);
    if (m.playing) this.turn += dt * (m.song.bpm / 60) * 1.4;
    const s = m.song, t = s.tracks[m.track], two = (n: number) => String(n).padStart(2, '0');
    const title = look.say ?? (look.page === 'synth' ? `${two(t.slot + 1)} / ${ENGINES[t.slot].name}` : look.page === 'drum' ? `P${m.pat} / ${KITS[s.drums.kit]}` : look.page === 'tape' ? this.clock(m) : look.strip < TRACKS ? `T${look.strip + 1} / ${ENGINES[s.tracks[look.strip].slot].name}` : 'Drums');
    const tall = H > 78, top = tall ? 28 : 18, foot = H - (tall ? 20 : 15);
    // The four track buttons lie over the right end of the first line: a name that would run under them is put shorter.
    const room = look.page === 'synth' && !look.mic ? W * (1 - 4 * (Math.max(28, (cw / 750) * 46) + 8) / cw) - 18 : W - 28, short = title.replace(/^0(\d) \/ /, '$1 ');
    const name = title.length * 12 <= room ? title : short, big = tall && name.length * 12 <= room ? 2 : 1;
    text(g, big === 1 ? title : name, 14, tall ? 9 : 6, INK, big);
    if (look.page === 'synth') this.synth(g, m, look, W, top, foot);
    if (look.page === 'drum') this.drum(g, m, look, W, top, foot);
    if (look.page === 'tape') this.tape(g, m, W, top, foot);
    if (look.page === 'mix') this.mix(g, m, look, W, top, foot);
    this.ruler(g, m, W, H);
  }
  private clock(m: Machine) { const w = m.now(); if (w < 0) return `In ${Math.ceil(-w / 4)}`; const p = m.place(); return `${String(Math.floor(p / 16) + 1).padStart(2, '0')}.${Math.floor((p % 16) / 4) + 1} / ${m.song.bars} bar${m.song.bars > 1 ? 's' : ''}`; }
  /** The tape as a ruler: a long line per bar (or per beat of a short tape), and where it stands now. */
  private ruler(g: G, m: Machine, W: number, H: number) {
    const x0 = 14, w = W - 28, L = lengthOf(m.song), marks = m.song.bars > 8 ? L / 16 : L / 4, y = H - 9;
    for (let i = 0; i <= marks; i++) { const bar = m.song.bars > 8 ? i % 4 === 0 : i % 4 === 0; g.fillStyle = bar ? INK : DIM; g.fillRect(Math.round(x0 + (i / marks) * w), bar ? y - 4 : y - 1, 1, bar ? 7 : 3); }
    const p = Math.round(x0 + (m.place() / L) * w);
    g.fillStyle = m.recording ? COLOURS[3] : COLOURS[1]; g.fillRect(p - 1, y - 5, 3, 9);
  }
  private grid(g: G, W: number, top: number, foot: number) { g.fillStyle = DOT; for (let y = top + 2; y < foot; y += 10) for (let x = 14; x < W - 8; x += 10) g.fillRect(x, y, 1, 1); }

  private synth(g: G, m: Machine, look: Look, W: number, top: number, foot: number) {
    this.grid(g, W, top, foot);
    const t = m.song.tracks[m.track], p = t.p[t.slot], mid = (top + foot) / 2, amp = (foot - top) / 2 - 4;
    if (look.mic) {
      const b = Math.round(look.mic.level * 24);
      for (let i = 0; i < 24; i++) { g.fillStyle = i < b ? COLOURS[3] : DOT; g.fillRect(16 + i * ((W - 32) / 24), mid - 8, (W - 32) / 24 - 2, 16); }
      text(g, `Listening ${look.mic.time.toFixed(1)}`, 16, mid + 14, INK, 1); return;
    }
    if (look.shift) {
      // The shape of a note: up, down to the level it holds, and away.
      const a = 8 + p[4] * W * 0.25, d = 10 + p[3] * W * 0.25, h = W * 0.2, r = 10 + p[3] * W * 0.2, base = foot - 4, hi = top + 6, su = t.slot === 4 ? 0.4 : p[5], k = Math.min(1, (W - 40) / (a + d + h + r));
      let x = 18, was = base;
      const line = (w: number, from: number, to: number, bend: number, c: string) => { for (let i = 0; i < w * k; i += 2) { const q = i / (w * k), y = base + (hi - base) * (from + (to - from) * (bend ? (1 - Math.exp(-4 * q)) / 0.982 : q)); g.fillStyle = c; g.fillRect(Math.round(x + i), Math.round(Math.min(y, was)), 2, Math.max(4, Math.round(Math.abs(y - was)) + 2)); was = y; } x += w * k; };
      line(a, 0, 1, 0, COLOURS[0]); const px = x; line(d, 1, su, 1, COLOURS[1]); const sx = x; line(h, su, su, 0, COLOURS[2]); line(r, su, 0, 1, COLOURS[3]);
      ring(g, px, hi, COLOURS[0]); ring(g, sx, base + (hi - base) * su, COLOURS[1]); return;
    }
    const mic = t.slot === MIC ? m.song.mics[m.track] : null;
    if (t.slot === MIC) {
      if (!mic) { text(g, 'Record a sound: a voice,', 16, mid - 10, DIM, 1); text(g, 'a clap, a cat.', 16, mid + 2, DIM, 1); return; }
      const d = micBuffer(mic).fwd.getChannelData(0), n = Math.floor((W - 28) / 3), step = d.length / n;
      for (let i = 0; i < n; i++) {
        let v = 0; for (let k = Math.floor(i * step); k < (i + 1) * step; k += 8) v = Math.max(v, Math.abs(d[k] ?? 0));
        const q = i / n, inside = q >= Math.min(p[0], 0.98) && q <= Math.max(p[0] + 0.01, p[2]), h = Math.max(1, Math.round(v * amp));
        g.fillStyle = inside ? COLOURS[1] : DOT; g.fillRect(14 + i * 3, Math.round(mid - h), 2, h * 2);
      }
      for (const [v, c] of [[p[0], COLOURS[0]], [p[2], COLOURS[2]]] as const) { g.fillStyle = c; g.fillRect(Math.round(14 + v * (W - 30)), top, 2, foot - top - 2); }
      return;
    }
    // Blue: the wave, or what sounds right now. Green: the same, as rounded off by TONE. The rings sit on MOD and DECAY.
    const live = this.loud > 0.02 ? m.scope() : null, turns = 2.35;
    let z = 0; if (live) while (z < 200 && !(live[z] <= 0 && live[z + 1] > 0)) z++;
    const gain = live ? 0.9 / Math.max(0.12, this.loud) : 0, soft = 0.03 + p[1] * p[1] * 0.97;
    const wave = (x: number) => (live ? live[z + Math.round((x / W) * 300)] * gain : drawn(t.slot, p, (x / W) * turns + 0.75));
    const blue: number[] = [], green: number[] = []; let low = wave(0);
    for (let x = 0; x < W - 6; x += 2) { const v = Math.max(-1, Math.min(1, wave(x))); low += (v - low) * soft; blue.push(mid - v * amp * 0.86); green.push(mid + low * amp * 0.62); }
    const plot = (ys: number[], c: string) => ys.forEach((y, i) => { const b = ys[i - 1] ?? y; g.fillStyle = c; const a = Math.round(Math.min(y, b) / 2) * 2, e = Math.round(Math.max(y, b) / 2) * 2; g.fillRect(4 + i * 2, a, 2, Math.max(4, e - a + 2)); });
    plot(green, COLOURS[1]); plot(blue, COLOURS[0]);
    const at = (v: number) => Math.round((0.08 + v * 0.84) * (blue.length - 1)), i = at(p[2]), j = at(p[3]);
    ring(g, 5 + i * 2, blue[i] + 2, COLOURS[2]); ring(g, 5 + j * 2, green[j] + 2, COLOURS[3]);
  }

  private drum(g: G, m: Machine, look: Look, W: number, top: number, foot: number) {
    const pat = m.song.drums.pats[m.pat - 1], cw = Math.floor((W - 28) / STEPS), rh = Math.max(3, Math.floor((foot - top - 2) / 8)), gap = rh > 5 ? 2 : 1, x0 = Math.round((W - cw * STEPS) / 2), at = m.playing && m.now() >= 0 ? Math.floor(m.place()) % 16 : -1, now = performance.now();
    for (let p = 0; p < 8; p++) for (let i = 0; i < STEPS; i++) {
      const on = pat[p] & (1 << i), x = x0 + i * cw, y = top + p * rh;
      g.fillStyle = on ? (i === at ? INK : p === look.pad ? COLOURS[2] : COLOURS[[0, 1, 3, 1][p % 4]]) : i === at ? '#3a3e48' : p === look.pad ? '#343842' : i % 4 === 0 ? '#2c3038' : '#24272e';
      g.fillRect(x, y, cw - 2, rh - gap);
    }
    for (let p = 0; p < 8; p++) if (now - m.lit[p] < 90 && now >= m.lit[p]) { g.fillStyle = INK; g.fillRect(x0 - 6, top + p * rh, 3, rh - gap); }
  }

  /** Two reels that turn while the tape runs; the full one empties into the other. */
  private tape(g: G, m: Machine, W: number, top: number, foot: number) {
    const R = Math.min((foot - top) / 2 - 2, W * 0.17), y = (top + foot) / 2, done = m.place() / lengthOf(m.song), xs = [W * 0.28, W * 0.72];
    xs.forEach((cx, k) => {
      const full = R * (0.5 + 0.5 * Math.sqrt(k ? done : 1 - done));
      for (let a = -Math.ceil(R); a <= R; a += 2) for (let b = -Math.ceil(R); b <= R; b += 2) {
        const d = Math.hypot(a, b); if (d > R) continue;
        const an = Math.atan2(b, a) - this.turn * (k ? 1 : 1.25), spoke = Math.abs(Math.sin(an * 1.5)) < 0.3;
        const c = d > R - 2 ? DIM : d > full ? null : d > R * 0.4 ? (Math.floor(d / 2) % 3 === 0 ? '#23304f' : COLOURS[0]) : d > R * 0.13 ? (spoke ? INK : '#2c3038') : COLOURS[2];
        if (c) { g.fillStyle = c; g.fillRect(Math.round(cx + a), Math.round(y + b), 2, 2); }
      }
    });
    g.fillStyle = DIM; for (let x = xs[0]; x < xs[1]; x += 4) g.fillRect(Math.round(x), Math.round(y + R + 1), 2, 2);
    m.song.tracks.forEach((t, i) => { g.fillStyle = t.notes.length && !t.mute ? COLOURS[i] : DOT; g.fillRect(Math.round(W / 2 - 15 + i * 8), Math.round(y - 3), 5, 5); });
  }

  private mix(g: G, m: Machine, look: Look, W: number, top: number, foot: number) {
    this.grid(g, W, top, foot);
    m.spectrum(this.bins);
    const n = 28, w = (W - 28) / n, wide = Math.floor(w) - 2, h = foot - top - 4;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(1.5 * 1.19 ** i), b = Math.max(a + 1, Math.floor(1.5 * 1.19 ** (i + 1))); let v = 0; for (let k = a; k < Math.min(256, b); k++) v = Math.max(v, this.bins[k]);
      v = Math.round(((v / 255) * h) / 4); this.peaks[i] = Math.max(v, (this.peaks[i] ?? 0) - 0.25);
      for (let k = 0; k < v; k++) { g.fillStyle = k * 4 > h * 0.8 ? COLOURS[3] : k * 4 > h * 0.55 ? COLOURS[2] : COLOURS[1]; g.fillRect(Math.round(14 + i * w), foot - 4 - k * 4, wide, 3); }
      g.fillStyle = COLOURS[look.strip] ?? INK; g.fillRect(Math.round(14 + i * w), Math.round(foot - 4 - Math.ceil(this.peaks[i]) * 4), wide, 1);
    }
  }
}
