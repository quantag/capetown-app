// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Hostile WebSocket frames, sent without signing in, must close that one connection and nothing else: the API
// keeps answering afterwards. (A frame holding the JSON value null once ended the whole process.)
const API = 'http://localhost:8080', WS = 'ws://localhost:8080/ws';
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const health = async () => { try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) })).status === 200; } catch { return false; } };

/** Opens a socket, sends the frames, and tells how it ended: { closed, code, got } within the time given. */
function attempt(frames, ms = 2500) {
  return new Promise((resolve) => {
    const got = [];
    let done = false;
    const end = (r) => { if (!done) { done = true; resolve({ got, ...r }); } };
    let w;
    try { w = new WebSocket(WS); } catch (e) { return end({ closed: true, code: -1 }); }
    w.binaryType = 'arraybuffer';
    w.onopen = () => { for (const f of frames) { try { w.send(f); } catch { /* closed meanwhile */ } } };
    w.onmessage = (m) => got.push(String(m.data));
    w.onclose = (e) => end({ closed: true, code: e.code });
    w.onerror = () => {};
    setTimeout(() => { try { w.close(); } catch {} end({ closed: false, code: 0 }); }, ms);
  });
}

check('the API answers before the test', await health());

const hostile = [
  ['the JSON value null', ['null']],
  ['a number', ['1']],
  ['a string', ['"auth"']],
  ['an array', ['[{"t":"auth"}]']],
  ['an empty object', ['{}']],
  ['true', ['true']],
  ['not JSON', ['{t:auth']],
  ['an empty frame', ['']],
  ['sign-in with an object as token', ['{"t":"auth","token":{"a":1}}']],
  ['sign-in with a number as token', ['{"t":"auth","token":12345678901234567890}']],
  ['sign-in with null as token', ['{"t":"auth","token":null}']],
  ['sign-in with an array as token', ['{"t":"auth","token":["x"]}']],
  ['sign-in with an unknown token', [JSON.stringify({ t: 'auth', token: 'x'.repeat(43) })]],
  ['sign-in with a huge token', [JSON.stringify({ t: 'auth', token: 'x'.repeat(5000) })]],
  ['a ping before sign-in', ['{"t":"ping"}']],
  ['an unknown type', ['{"t":"__proto__"}']],
  ['a prototype key', ['{"__proto__":{"t":"auth"},"constructor":{"prototype":{}}}']],
  ['deeply nested JSON', ['['.repeat(200) + ']'.repeat(200)]],
  ['binary bytes', [new Uint8Array([0, 255, 254, 1, 2, 3]).buffer]],
  ['binary bytes that are not UTF-8, as text length', [new Uint8Array(300).fill(0xff).buffer]],
  ['a frame larger than the limit before sign-in', ['{"t":"auth","token":"' + 'a'.repeat(2000) + '"}']],
  ['a frame larger than the server accepts at all', ['x'.repeat(200_000)]],
  ['many frames at once', Array.from({ length: 300 }, () => 'null')],
  ['two sign-ins at once', [JSON.stringify({ t: 'auth', token: 'y'.repeat(43) }), JSON.stringify({ t: 'auth', token: 'z'.repeat(43) })]],
];
for (const [name, frames] of hostile) {
  const r = await attempt(frames);
  const alive = await health();
  check(`${name}: that connection is closed, the API still answers`, r.closed && alive && !r.got.some((g) => g.includes('ready')));
  if (!alive) break;
}

// Many connections from one address that never sign in: the extra ones are refused, the API still answers.
const many = await Promise.all(Array.from({ length: 40 }, () => attempt([], 1500)));
check('connections that never sign in are limited per address', many.filter((r) => r.closed && r.code === 1013).length >= 15 && (await health()));
await new Promise((r) => setTimeout(r, 500));

// A silent connection is closed after the sign-in time.
const silent = await attempt([], 12_000);
check('a connection that sends nothing is closed after ten seconds', silent.closed && silent.code === 4001);

// And a real sign-in still works afterwards (the test login exists only in the test server).
const login = await fetch(`${API}/auth/dev`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `wsh${Date.now()}@x.com` }) });
check('the API still signs people in', login.status === 200);
check('the API answers after everything', await health());
process.exit(failed ? 1 : 0);
