// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Tuner without a microphone: which note a piece of sound is, the strings of the instruments, what is kept.
// Run: cd apps/server && npx tsx ../web/test/tuner.test.ts
import { INSTRUMENTS, advice, centsFrom, hzOf, instrument, letter, nearest, noteName, octave, range, stringFor, tuning } from '../src/lib/tuner/notes';
import { pitch, steady } from '../src/lib/tuner/pitch';
import { clean, first } from '../src/lib/tuner/choice';

let bad = 0;
const check = (name: string, v: boolean) => { if (!v) { bad++; console.log('FAIL', name); } };

/** A plucked string: the note with overtones that die away, some of them stronger than the note itself, and the hiss of a room. */
function string(hz: number, rate: number, n: number, opts: { over?: number[]; noise?: number; gain?: number } = {}): Float32Array {
  const over = opts.over ?? [1, 0.7, 0.45, 0.3, 0.2, 0.12], x = new Float32Array(n);
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  for (let i = 0; i < n; i++) {
    let v = 0;
    // The overtones of a real string are a little sharp, the more the higher.
    over.forEach((a, k) => { const h = k + 1; v += a * Math.sin(2 * Math.PI * hz * h * Math.sqrt(1 + 0.00008 * h * h) * (i / rate) + k) * Math.exp(-(i / rate) * 1.5 * h); });
    x[i] = (opts.gain ?? 0.2) * v + (opts.noise ?? 0.004) * rnd();
  }
  return x;
}
const cents = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b));

check('A is 440 and the octaves double', hzOf(69) === 440 && hzOf(57) === 220 && Math.abs(hzOf(40) - 82.4069) < 0.001);
check('another pitch for A', Math.abs(hzOf(69, 432) - 432) < 1e-9 && Math.abs(hzOf(40, 432) - 80.9086) < 0.001);
check('names', noteName(40) === 'E2' && noteName(69) === 'A4' && noteName(60) === 'C4' && letter(66) === 'F♯' && octave(23) === 0);
check('cents', Math.abs(centsFrom(440, 69)) < 1e-9 && Math.abs(centsFrom(hzOf(69.25), 69) - 25) < 1e-6 && nearest(445) === 69 && nearest(82) === 40 && nearest(453) === 70);
check('what to do with the peg', advice(-12) === 'up' && advice(9) === 'down' && advice(3) === 'ok' && advice(-4) === 'ok');

// Every string of every instrument, a little off, at the two usual sample rates.
for (const rate of [48000, 44100]) for (const ins of INSTRUMENTS) for (const t of ins.tunings) {
  const { low, high } = range(t), n = low < 55 ? 8192 : 4096;
  for (const s of t.strings) for (const off of [-0.3, 0, 0.18]) {
    const hz = hzOf(s + off), h = pitch(string(hz, rate, n), rate, low, high);
    check(`${ins.name}, ${t.name}: ${noteName(s)} ${off} at ${rate} is heard within 2 cents (${h?.hz.toFixed(2)} for ${hz.toFixed(2)})`, !!h && cents(h.hz, hz) < 2);
    check(`${ins.name}, ${t.name}: ${noteName(s)} ${off} is that string`, !!h && t.strings[stringFor(t, h.hz)] === s);
  }
}
// The low E of a guitar through a phone: the note itself is nearly gone, its overtones are loud.
{
  const t = tuning(instrument('guitar'), 'standard'), { low, high } = range(t);
  const h = pitch(string(82.41, 48000, 4096, { over: [0.15, 1, 0.8, 0.5, 0.3] }), 48000, low, high);
  check(`a weak first overtone does not move the note an octave up (${h?.hz.toFixed(2)})`, !!h && cents(h.hz, 82.41) < 4);
  const g = pitch(string(196, 48000, 4096, { over: [1, 0.9, 0.9, 0.6] }), 48000, low, high);
  check(`strong overtones do not move it an octave down (${g?.hz.toFixed(2)})`, !!g && cents(g.hz, 196) < 3);
}
// Any note: from a low voice to a whistle.
for (const hz of [70, 110, 261.63, 440, 880, 1318.5, 1760]) { const h = pitch(string(hz, 48000, 4096, { over: [1, 0.3, 0.1] }), 48000); check(`any note: ${hz} (${h?.hz.toFixed(2)})`, !!h && cents(h.hz, hz) < 3); }
check('silence is no note', pitch(new Float32Array(4096), 48000) === null && pitch(string(110, 48000, 4096, { gain: 0.0005, noise: 0.001 }), 48000) === null);
{
  const x = new Float32Array(4096); let seed = 7;
  for (let i = 0; i < x.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; x[i] = (seed / 0x7fffffff - 0.5) * 0.6; }
  check('noise is no note', pitch(x, 48000) === null);
}
check('a note outside of the strings is not taken', pitch(string(880, 48000, 8192), 48000, ...Object.values(range(tuning(instrument('bass'), 'standard'))) as [number, number]) === null);
check('a noisy room still gives the string', (() => { const h = pitch(string(110, 48000, 4096, { noise: 0.05 }), 48000, 60, 500); return !!h && cents(h.hz, 110) < 4; })());
check('a hum under the note (offset) changes nothing', (() => { const x = string(146.83, 48000, 4096); for (let i = 0; i < x.length; i++) x[i] += 0.3; const h = pitch(x, 48000, 60, 500); return !!h && cents(h.hz, 146.83) < 2; })());
check('the middle reading', steady([3, -40, 4]) === 3 && steady([1, 2]) === 1.5 && steady([5]) === 5);

// What is kept.
const d = first();
check('it starts with a guitar at 440', d.instrument === 'guitar' && d.a4 === 440 && d.sound === true);
check('only what is known is taken', JSON.stringify(clean({ instrument: 'tuba', tunings: { guitar: 'dropd', ukulele: 'nothing', evil: 'x' }, a4: 9000, sound: 'yes', more: 1 })) === JSON.stringify({ instrument: 'guitar', tunings: { guitar: 'dropd' }, a4: 440, sound: true }));
check('a choice comes back as it was', JSON.stringify(clean({ instrument: 'ukulele', tunings: { ukulele: 'lowg' }, a4: 432, sound: false, v: 5 })) === JSON.stringify({ instrument: 'ukulele', tunings: { ukulele: 'lowg' }, a4: 432, sound: false, v: 5 }));

console.log(bad ? `${bad} FAILED` : 'PASS');
process.exit(bad ? 1 : 0);
