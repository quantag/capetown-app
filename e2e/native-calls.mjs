// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Calls, notices and "Share to GateCape" inside the iPhone app (apps/ios). This test plays the app's part of the
// bridge and Apple's push service: the page must give the server the phone's push addresses, a call must be pushed
// with nothing but its id, ring on the phone's own screen and not in the page, and follow what is pressed there.
// Needs the API started with APNS_* pointing at port 9443 (e2e/run-all.sh sets them).
import { createRequire } from 'node:module';
import http2 from 'node:http2';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const errors = []; let failed = false;
const check = (name, ok, more = '') => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name, more); } };
const s = Date.now();
const ALERT = 'a1'.repeat(32), VOIP = 'b2'.repeat(32);

const pushes = [];
const apple = http2.createServer();
apple.on('stream', (st, h) => { let d = ''; st.on('data', (c) => { d += c; }); st.on('end', () => { pushes.push({ path: h[':path'], type: h['apns-push-type'], topic: h['apns-topic'], ticket: h.authorization, body: JSON.parse(d) }); st.respond({ ':status': 200 }); st.end(); }); });
await new Promise((r) => apple.listen(9443, r));

const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const x = await f(); if (x) return x; await new Promise((r) => setTimeout(r, 100)); } return null; };
const user = async (tag, native) => {
  const c = await b.newContext({ viewport: native ? { width: 393, height: 852 } : { width: 1000, height: 700 }, permissions: ['camera', 'microphone'] });
  if (native) await c.addInitScript(({ ALERT, VOIP }) => {
    Object.defineProperty(window, 'capetownApp', { value: Object.freeze({ platform: 'ios', version: '1.1.0' }) });
    if (window !== window.top) return;
    window.__calls = []; window.__allowed = 'ask'; window.__shared = null; window.__reads = [];
    let waiting = null; const queue = [];
    window.__tell = (e) => { if (waiting) { const w = waiting; waiting = null; w(e); } else queue.push(e); };
    window.webkit = { messageHandlers: { capetown: { postMessage: async (m) => {
      if (m.t === 'hello') return { platform: 'ios', version: '1.1.0', can: ['google', 'push', 'calls', 'share'] };
      if (m.t === 'next') { waiting?.(null); return queue.length ? queue.shift() : new Promise((r) => { waiting = r; }); }
      if (m.t === 'push') { if (m.prompt) window.__allowed = 'on'; return { state: window.__allowed, voip: VOIP, ...(window.__allowed === 'on' ? { alert: ALERT } : {}) }; }
      if (m.t === 'call') { window.__calls.push(m); return true; }
      if (m.t === 'share') { const x = window.__shared; window.__shared = null; window.__file = x?.data; return x ? { text: x.text, files: x.files } : null; }
      if (m.t === 'share-read') { window.__reads.push(m.at); return btoa(window.__file.slice(m.at, m.at + 6)); }
      if (m.t === 'share-done') { window.__reads.push('done'); return true; }
      throw new Error('unknown request');
    } } } };
  }, { ALERT, VOIP });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', `${tag}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar'); return p;
};
const said = (p, state, id) => p.evaluate(([state, id]) => window.__calls.find((c) => c.state === state && (!id || c.callId === id)) ?? null, [state, id]);
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached', timeout: 15000 }).then(() => true, () => false);
const hangUp = async (p) => { await p.click('.panel button[title="End"]'); await gone(p, '.callscreen'); };
const tell = (p, e) => p.evaluate((e) => window.__tell(e), e);
const fresh = (p) => p.evaluate(() => { window.__calls = []; });
const rang = async (p) => (await until(() => said(p, 'ring')))?.callId;
try {
  const A = await user('nca', false), B = await user('ncb', true);
  const sent = []; B.on('request', (r) => { if (/\/push\/native$/.test(r.url())) sent.push(r.postDataJSON()); });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ncb${s}@x.com`); await A.click('.modal button:has-text("Start")'); await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'hi'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:has-text("Message request")');
  // A request that waits for its answer rings no phone: its sender is still a stranger.
  const keys = (p) => p.evaluate(() => [...globalThis.capetown.conversations.keys()]);
  const idsA = await keys(A); const direct = (await keys(B)).find((id) => idsA.includes(id));
  await B.evaluate(() => globalThis.capetown.enablePush());
  pushes.length = 0; const early = await A.evaluate((c) => globalThis.capetown.callInvite(c, false), direct); await A.waitForTimeout(1000);
  const quiet = !!direct && !pushes.some((x) => x.type === 'voip');
  await A.evaluate(([c, id]) => globalThis.capetown.callEnd(c, id, false), [direct, early]); await A.waitForTimeout(300);
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // Notices are allowed with a tap; the phone's address for them goes to the server.
  await B.evaluate(() => globalThis.capetown.enablePush());
  check('both push addresses reach the server', !!(await until(() => sent.some((x) => x.alert === ALERT && x.voip === VOIP))), JSON.stringify(sent));

  // Who may ring a closed phone: only a chat its owner has written in, and only if they take calls at all.
  const rings = async (from, how = 'button[title="Voice call"]') => {
    pushes.length = 0; await fresh(B); await from.click(how); await rang(B); await from.waitForTimeout(700);
    const r = pushes.some((x) => x.type === 'voip'); await hangUp(from); await until(() => said(B, 'over')); await gone(B, '.callbar'); return r;
  };
  check('a call from somebody I never answered is not pushed as a ring', quiet, String(direct));
  check('once I accepted their request it is (my own press, like an answer)', await rings(A));
  await B.fill('.composer textarea', 'hello'); await B.waitForTimeout(100); await B.keyboard.press('Enter'); await A.waitForSelector('.msg:has-text("hello"), .bubble:has-text("hello")');
  check('after I wrote there it is', await rings(A));
  const group = await A.evaluate((u) => globalThis.capetown.createConversation('group', [u], 'Ring group'), await B.evaluate(() => globalThis.capetown.me.id));
  await until(() => B.evaluate((g) => globalThis.capetown.conversations.has(g), group));
  pushes.length = 0; const inGroup = await A.evaluate((g) => globalThis.capetown.callInvite(g, false), group); await A.waitForTimeout(1000);
  check('a new group cannot ring me either', !pushes.some((x) => x.type === 'voip'));
  await A.evaluate(([g, id]) => globalThis.capetown.callEnd(g, id, false), [group, inGroup]);
  const nobody = (calls) => B.evaluate((calls) => fetch('http://localhost:8080/me/privacy', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + globalThis.capetown.session.token }, body: JSON.stringify({ calls, photo: 'everyone', groups: 'everyone' }) }).then((r) => r.status), calls);
  const st = await nobody('nobody'); pushes.length = 0;
  await A.click('button[title="Voice call"]'); await A.waitForTimeout(1500);
  check('"Who can call me: nobody" is never rung', st < 300 && !pushes.some((x) => x.type === 'voip'), st);
  await hangUp(A); await nobody('everyone'); await B.waitForTimeout(500); pushes.length = 0; await fresh(B); await gone(B, '.callbar, .incoming');

  // Answered on the phone's call screen.
  await A.click('button[title="Voice call"]');
  let id = await rang(B);
  check('the phone rings with the caller\'s name', !!id && (await said(B, 'ring')).name.includes(`nca${s}`));
  check('the page shows no call window of its own', !(await B.$('.incoming')));
  const voip = await until(() => pushes.find((x) => x.type === 'voip'));
  check('the call is pushed though the app is connected', voip?.path === `/3/device/${VOIP}` && voip.topic === 'app.getcapetown.voip' && /^bearer /.test(voip.ticket));
  check('the id is this phone\'s own, not the one the others have', !(await A.evaluate((id) => [...globalThis.capetown.conversations.values()].some((c) => c.activeCall?.callId === id), id)));
  check('the push carries the call\'s id and nothing else', JSON.stringify(voip?.body) === JSON.stringify({ aps: {}, call: id }), JSON.stringify(voip?.body));
  await tell(B, { e: 'wake', callId: id });
  await tell(B, { e: 'answer', callId: id });
  check('answering there opens the call', await B.waitForSelector('.callscreen', { timeout: 20000 }).then(() => true, () => false));
  check('the phone hears that the call runs', !!(await until(() => said(B, 'joined', id))));
  await tell(B, { e: 'mute', callId: id, on: true });
  check('Mute there mutes the call', !!(await until(() => B.evaluate(() => window.__calls.some((c) => c.state === 'mute' && c.on)))));
  await B.waitForTimeout(7000);
  check('a running call is not taken for a finished one', !(await said(B, 'over')) && !!(await B.$('.callscreen')));
  await tell(B, { e: 'end', callId: id });
  check('End there ends the call', await gone(B, '.callscreen') && !!(await until(() => said(B, 'over', id))));
  if (await A.$('.callscreen')) await hangUp(A);
  await gone(B, '.callbar');

  // Declined there.
  await fresh(B); await A.click('button[title="Voice call"]'); id = await rang(B);
  await tell(B, { e: 'end', callId: id });
  check('declining stops the ring', !!(await until(() => said(B, 'over', id))) && !(await B.$('.callscreen')));
  await hangUp(A); await gone(B, '.callbar');

  // The caller gives up.
  await fresh(B); await A.click('button[title="Video call"]'); id = await rang(B);
  check('a video call says so', (await said(B, 'ring')).video === true);
  await hangUp(A);
  check('the caller hangs up: the phone stops', !!(await until(() => said(B, 'over', id))));

  // The push is there but no message explains it (somebody who may not call): the phone is told to stop.
  const ghost = '11111111-1111-4111-8111-111111111111';
  await tell(B, { e: 'wake', callId: ghost });
  check('a ring nobody explains is stopped', !!(await until(() => said(B, 'over', ghost), 12000)));

  // A quiet call never rings the phone.
  await fresh(B); pushes.length = 0;
  await A.click('button[title="Voice call"]', { button: 'right' }); await A.click('.callmenu button:has-text("Quiet")');
  check('a quiet call is a strip in the app', await B.waitForSelector('.incoming.quiet', { timeout: 15000 }).then(() => true, () => false));
  check('and rings nothing', !(await said(B, 'ring')) && !pushes.some((x) => x.type === 'voip'));
  await hangUp(A); await gone(B, '.callbar');

  // Put away, the app hangs up its connection; a message then comes as a notice with no content.
  pushes.length = 0;
  await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  check('put away, the app disconnects', !!(await until(() => B.evaluate(() => globalThis.capetown.status !== 'online'), 25000)));
  await A.fill('.composer textarea', 'a secret word'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  const note = await until(() => pushes.find((x) => x.type === 'alert'));
  check('a message arrives as a notice with no content', note?.path === `/3/device/${ALERT}` && note.body.aps.alert.body === 'New activity' && !/secret|nca/.test(JSON.stringify(note.body)), JSON.stringify(note?.body));
  await B.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  check('back in the app the message is there', await B.waitForSelector('.msg:has-text("a secret word"), .bubble:has-text("a secret word")', { timeout: 15000 }).then(() => true, () => false));

  // Shared from another app.
  await B.evaluate(() => { window.__shared = { text: 'https://example.org/', files: [{ name: 'note.txt', type: 'text/plain', size: 13 }], data: 'thirteen byte' }; window.__tell({ e: 'shared' }); });
  check('what was shared asks for a chat', await B.waitForSelector('.modal:has-text("note.txt"), .modal:has-text("Share")', { timeout: 8000 }).then(() => true, () => false));
  check('the file came in pieces and is deleted in the app', !!(await until(() => B.evaluate(() => JSON.stringify(window.__reads) === '[0,6,12,"done"]'))), JSON.stringify(await B.evaluate(() => window.__reads)));
  await B.screenshot({ path: '/tmp/e2e/native-share.png' });

  // Signed out with no connection: the phone's addresses leave the server as soon as there is one again.
  const token = await B.evaluate(() => globalThis.capetown.session.token);
  const still = async () => (await fetch('http://localhost:8080/me', { headers: { authorization: 'Bearer ' + token } })).status;
  await B.context().route('**/localhost:8080/**', (r) => r.abort());
  await B.evaluate(() => { void globalThis.capetown.logout(); });
  await B.waitForSelector('.card.login', { timeout: 20000 }).catch(() => {});
  const before = await still();
  await B.context().unroute('**/localhost:8080/**'); await B.reload(); await B.waitForSelector('.card.login', { timeout: 20000 });
  check('a sign-out without a connection is made up for', before === 200 && !!(await until(async () => (await still()) === 401)), before);
  // A ring while nobody is signed in here.
  await fresh(B); await tell(B, { e: 'wake', callId: ghost });
  check('with nobody signed in the ring is stopped', !!(await until(() => said(B, 'over', ghost), 14000)));
} catch (e) { failed = true; console.log('FAIL', e.message.split('\n')[0]); }
if (errors.length) { failed = true; console.log('FAIL page errors', errors.slice(0, 5)); }
await b.close(); apple.close();
process.exit(failed ? 1 : 0);
