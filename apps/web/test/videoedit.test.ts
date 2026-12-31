// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// VideoEdit: where the clips of a film stand in time, without a browser. Run: npx tsx apps/web/test/videoedit.test.ts
import { EFFECTS, EMPTY, MIN, TEXT_PRESETS, TRANSITIONS, addClip, clock, duplicate, duration, frameAt, lanes, layout, lenOf, newText, patchClip, patchText, removeClip, reorder, setTransition, sizeFor, soon, soundClip, spanOf, splitAt, type Project, type Source } from '../src/lib/videoedit/model';
import { effectNo, transitionNo } from '../src/lib/videoedit/gl';
import { fits, kindOf } from '../src/lib/videoedit/media';

let failed = 0;
const ok = (name: string, v: boolean, more: unknown = '') => { if (!v) failed++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${JSON.stringify(more)}`}`); };
const near = (a: number, b: number, by = 1e-6) => Math.abs(a - b) <= by;
const video = (id: string, dur: number): Source => ({ id, name: `${id}.mp4`, kind: 'video', dur, w: 1920, h: 1080 });
const photo: Source = { id: 'p', name: 'p.jpg', kind: 'image', dur: 0, w: 800, h: 600 }, song: Source = { id: 's', name: 's.mp3', kind: 'audio', dur: 30, w: 0, h: 0 };
const a = video('a', 4), b = video('b', 6);

// ---------- a row of clips ----------
let p: Project = EMPTY;
p = addClip(p, a, 'main', 0).p; p = addClip(p, b, 'main', 0).p; p = addClip(p, photo, 'main', 0).p;
const [ca, cb, cp] = p.main;
ok('three clips stand one after another', layout(p.main).map((m) => [m.start, m.end]).join() === '0,4,4,10,10,13' && duration(p) === 13, layout(p.main));
ok('a photo is shown for three seconds', lenOf(cp) === 3);
ok('in the middle of a clip only that clip is seen', frameAt(p, 5).a?.clip.id === cb.id && frameAt(p, 5).b === null && near(frameAt(p, 5).a!.st, 1));
ok('at the very end the last clip still stands, and after it nothing', frameAt(p, 13).a?.clip.id === cp.id && frameAt(p, 13.5).a === null);

// ---------- transitions ----------
let t = setTransition(p, cb.id, 'fade', 1);
ok('a transition makes the film shorter by its length', duration(t) === 12 && layout(t.main)[1].start === 3 && layout(t.main)[1].lead === 1);
const mid = frameAt(t, 3.5);
ok('during it both clips are seen, each at its own second', mid.a?.clip.id === ca.id && mid.b?.clip.id === cb.id && mid.trans === 'fade' && near(mid.p, 0.5) && near(mid.a!.st, 3.5) && near(mid.b!.st, 0.5), mid);
ok('and their sound crosses over', near(mid.a!.gain, 0.5) && near(mid.b!.gain, 0.5));
ok('after it only the second one', frameAt(t, 4.2).a?.clip.id === cb.id && frameAt(t, 4.2).b === null && near(frameAt(t, 4.2).a!.st, 1.2));
ok('a transition is never longer than half of a clip', layout(setTransition(p, cp.id, 'fade', 3).main)[2].lead === 1.5);
ok('the first clip has none', setTransition(p, ca.id, 'fade', 1).main[0].trans === undefined);
ok('one transition for all cuts', setTransition(p, null, 'circle', 0.5, true).main.map((c) => c.trans?.id).join() === ',circle,circle');
ok('a hard cut takes it away', duration(setTransition(t, cb.id, 'none', 0)) === 13);
t = reorder(t, ca.id, 2);
ok('a clip put elsewhere leaves the transitions at their cuts', t.main.map((c) => c.id).join() === [cb.id, cp.id, ca.id].join() && t.main.map((c) => c.trans?.id ?? '-').join() === '-,fade,-', t.main);
ok('removing the first clip takes the transition of the next one along', removeClip(setTransition(p, cb.id, 'fade', 1), ca.id).main[0].trans === undefined);

// ---------- cutting and shortening ----------
const cut = splitAt(p, cb.id, 6);
ok('a cut makes two clips of one, with nothing lost', cut.id !== null && cut.p.main.length === 4 && cut.p.main[1].out === 2 && cut.p.main[2].in === 2 && duration(cut.p) === 13);
ok('no cut at the very edge of a clip', splitAt(p, cb.id, 4 + MIN / 2).id === null && splitAt(p, cb.id, 20).id === null);
const fast = patchClip(p, cb.id, { speed: 2 }, b);
ok('twice as fast is half as long', lenOf(fast.main[1]) === 3 && near(frameAt(fast, 5).a!.st, 2));
ok('a clip never uses more than its file has', patchClip(p, ca.id, { out: 99, in: -5 }, a).main[0].out === 4 && patchClip(p, ca.id, { in: -5 }, a).main[0].in === 0);
ok('nor less than a moment', lenOf(patchClip(p, ca.id, { in: 3.99 }, a).main[0]) >= MIN - 1e-9);
ok('strange numbers are put right', (({ speed, volume, scale, opacity }) => [speed, volume, scale, opacity].join())(soundClip({ ...ca, speed: 99, volume: -3, scale: NaN, opacity: 7 }, a)) === '4,0,0.05,1');
ok('a copy stands right behind', duplicate(p, ca.id).p.main.map((c) => c.src).join() === 'a,a,b,p');

// ---------- track 2, sound and texts ----------
let q = addClip(p, b, 'over', 2.5); const over = q.p.over[0];
ok('a clip of track 2 lies over the film where it was put, small at first', spanOf(q.p, over.id)?.start === 2.5 && over.scale < 1 && frameAt(q.p, 3).over[0]?.clip.id === over.id && near(frameAt(q.p, 3).over[0].st, 0.5));
ok('sound goes to the sound track whatever was asked', addClip(p, song, 'main', 1).p.audio.length === 1 && addClip(p, song, 'over', 1).p.audio[0].at === 1);
ok('a film can be longer than its track 1', duration(addClip(p, song, 'audio', 0).p) === 30);
ok('what comes soon is known ahead', soon(q.p, 3, 2).map((c) => c.id).join() === cb.id && soon(q.p, 1, 2).map((c) => c.id).join() === over.id);
const x1 = { ...newText('title', 1), dur: 3 }, x2 = { ...newText('ticker', 2), dur: 5 }, x3 = { ...newText('credits', 4.5), dur: 2 };
const withText: Project = { ...p, texts: [x1, x2, x3] };
ok('texts that share a moment get rows of their own', [x1, x2, x3].map((x) => lanes(withText.texts).get(x.id)).join() === '0,1,0');
ok('a text is seen only in its time', frameAt(withText, 2.5).texts.map((x) => x.item.kind).join() === 'text,ticker' && near(frameAt(withText, 2.5).texts[0].t, 1.5) && frameAt(withText, 0.5).texts.length === 0);
ok('a text keeps sound numbers', (({ dur, size, speed }) => [dur, size, speed].join())(patchText(withText, x1.id, { dur: -1, size: 9, speed: 0 }).texts[0]) === `${MIN},0.3,0.05`);
ok('every ready-made text is one of the three kinds', TEXT_PRESETS.every(([id]) => ['text', 'credits', 'ticker'].includes(newText(id, 0).kind)) && TEXT_PRESETS.some(([id]) => newText(id, 0).kind === 'credits') && TEXT_PRESETS.some(([id]) => newText(id, 0).kind === 'ticker'));

// ---------- the libraries and small things ----------
ok('thirty transitions and twenty-eight effects, each named once', TRANSITIONS.length === 30 && new Set(TRANSITIONS.map((x) => x[0])).size === 30 && EFFECTS.length === 28 && new Set(EFFECTS.map((x) => x[0])).size === 28);
ok('the picture knows each by its place in the library', effectNo('none') === 0 && effectNo('zoomin') === 27 && effectNo('nothing') === 0 && transitionNo('fade') === 0 && transitionNo('squeeze') === 29 && transitionNo('none') === -1);
ok('the picture has even sides', sizeFor('9:16', 720).join() === '720,1280' && sizeFor('16:9', 1080).join() === '1920,1080' && sizeFor('4:5', 720).join() === '720,900' && sizeFor('1:1', 540).join() === '540,540');
ok('a clock', clock(75.52) === '1:15.5' && clock(5, false) === '0:05');
ok('files are known by their kind or their ending', kindOf('a.MOV', '') === 'video' && kindOf('x', 'audio/mpeg') === 'audio' && kindOf('p.webp', '') === 'image' && !fits('notes.txt', 'text/plain'));

console.log(failed ? `${failed} FAILED` : 'ALL OK');
process.exit(failed ? 1 : 0);
