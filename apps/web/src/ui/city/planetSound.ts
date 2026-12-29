// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { onSound, soundOn } from '../../lib/gameSound';

/**
 * What one hears on the other planet: a wind, a low hum that never quite settles, and from time to time a call from far
 * away. Made with Web Audio, nothing is downloaded. It keeps to the speaker button of the games. Quiet while `rest`.
 */
export function planetSound(): { rest(on: boolean): void; close(): void } {
  let ctx: AudioContext | null = null, timer: ReturnType<typeof setTimeout> | undefined, resting = false, closed = false;
  const call = () => {
    const c = ctx; if (!c || c.state !== 'running') return;
    // A howl that rises and sinks, or three clicks, from one side, with an echo.
    const t = c.currentTime + 0.05, pan = c.createStereoPanner(), g = c.createGain(), echo = c.createDelay(2), back = c.createGain(); pan.pan.value = Math.random() * 1.6 - 0.8; echo.delayTime.value = 0.46; back.gain.value = 0.42; g.connect(pan); g.connect(echo); echo.connect(back); back.connect(echo); back.connect(pan); pan.connect(c.destination);
    const tone = (at: number, f: number[], d: number, vol: number, type: OscillatorType) => { const o = c.createOscillator(), v = c.createGain(); o.type = type; f.forEach((x, i) => (i ? o.frequency.exponentialRampToValueAtTime(x, t + at + d * i / (f.length - 1)) : o.frequency.setValueAtTime(x, t + at))); v.gain.setValueAtTime(0.0001, t + at); v.gain.exponentialRampToValueAtTime(vol, t + at + d * 0.35); v.gain.exponentialRampToValueAtTime(0.0001, t + at + d); o.connect(v); v.connect(g); o.start(t + at); o.stop(t + at + d + 0.05); };
    const k = 0.8 + Math.random() * 0.5;
    if (Math.random() < 0.65) { tone(0, [170 * k, 330 * k, 290 * k, 120 * k], 2.6, 0.035, 'sine'); tone(0.04, [172 * k, 336 * k, 293 * k, 121 * k], 2.6, 0.02, 'triangle'); } else for (let i = 0; i < 4; i++) tone(i * 0.17, [900 * k, 420 * k], 0.07, 0.03, 'triangle');
    setTimeout(() => pan.disconnect(), 9000);
  };
  const next = () => { timer = setTimeout(() => { call(); next(); }, 9000 + Math.random() * 16000); };
  const start = () => {
    if (ctx || closed || resting || !soundOn()) return;
    try { ctx = new AudioContext(); } catch { return; }
    const c = ctx, all = c.createGain(); all.gain.setValueAtTime(0.0001, c.currentTime); all.gain.exponentialRampToValueAtTime(1, c.currentTime + 3); all.connect(c.destination);
    const air = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = air.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6 * Math.min(1, i / 4000, (d.length - i) / 4000); }
    const wind = c.createBufferSource(), band = c.createBiquadFilter(), loud = c.createGain(); wind.buffer = air; wind.loop = true; band.type = 'bandpass'; band.frequency.value = 420; band.Q.value = 1.4; loud.gain.value = 0.09; wind.connect(band); band.connect(loud); loud.connect(all); wind.start();
    const sway = (into: AudioParam, f: number, much: number) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = much; o.connect(g); g.connect(into); o.start(); }; sway(band.frequency, 0.07, 230); sway(loud.gain, 0.11, 0.045);
    for (const f of [55, 58.3, 82.6]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.value = 0.022; sway(g.gain, 0.03 + f / 3000, 0.012); o.connect(g); g.connect(all); o.start(); }
    next();
  };
  const stop = () => { clearTimeout(timer); const c = ctx; ctx = null; void c?.close().catch(() => {}); };
  const follow = () => { if (resting || document.hidden || !soundOn()) stop(); else start(); };
  // An iPhone lets sound begin only while a finger is on the screen.
  const wake = () => { if (ctx?.state === 'suspended') void ctx.resume().catch(() => {}); }; window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);
  const off = onSound(follow); document.addEventListener('visibilitychange', follow); follow();
  return { rest(on) { resting = on; follow(); }, close() { closed = true; off(); window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); document.removeEventListener('visibilitychange', follow); stop(); } };
}
