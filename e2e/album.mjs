// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Several photos at once: the sending screen (large picture, numbers in order, add, remove, view once), one grid in
// the chat on both sides, full screen from photo to photo, selecting one of them, forwarding and deleting the whole.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS, PICS = process.env.PICS?.split(',');
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const user = async (email, opt) => { const p = await (await b.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, ...opt })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
const made = async (p, n) => p.evaluate(async (n) => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = `hsl(${n * 47} 70% 50%)`; g.fillRect(0, 0, 400, 300); return c.toDataURL('image/png').split(',')[1]; }, n);
const messages = (p) => p.evaluate(async () => { const out = []; for (const c of window.capetown.conversations.values()) for (const m of await window.capetown.messages(c.id)) if (m.type === 'file') out.push({ id: m.id, conv: c.id, saved: !!c.saved, album: m.album ?? null, name: m.file?.name, text: m.text ?? '', once: !!m.once }); return out; });
try {
  const A = await user(`ala${s}@x.com`, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), B = await user(`alb${s}@x.com`, { viewport: { width: 1100, height: 800 } });
  const pics = PICS ?? await Promise.all([1, 2, 3, 4, 5].map(async (n) => ({ name: `p${n}.png`, mimeType: 'image/png', buffer: Buffer.from(await made(A, n), 'base64') })));
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `alb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.click('.composer button.send'); await A.waitForSelector('.bubble:has-text("hello")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // The sending screen on a phone.
  await A.setInputFiles('input.mediainput', pics.slice(0, 1)); await A.waitForSelector('.sfstage img');
  check('one photo: large, no name, no strip numbers', await A.evaluate(() => { const r = document.querySelector('.sfstage').getBoundingClientRect(); return r.width === innerWidth && r.height > innerHeight * 0.6 && !document.querySelector('.sfnum') && !/\.png|KB/.test(document.querySelector('.sendfiles').textContent); }));
  check('a phone does not open the keyboard by itself', await A.evaluate(() => document.activeElement?.name !== 'caption'));
  await shot(A, 'phone-one');
  await A.setInputFiles('input.sfpick', pics.slice(1, 5)); await A.waitForSelector('button[name=pick-4]');
  check('five with their numbers, the first added one shown', (await A.$$eval('.sfnum', (l) => l.map((x) => x.textContent).join())) === '1,2,3,4,5' && !!(await A.$('.sfthumb.on button[name=pick-1]')));
  await A.click('button[name=pick-4]'); await A.click('button[name=dropfile]'); await A.waitForSelector('button[name=pick-4]', { state: 'detached' });
  check('one taken out again', (await A.$$('.sfnum')).length === 4);
  await A.setInputFiles('input.sfpick', pics.slice(4, 5)); await A.waitForSelector('button[name=pick-4]'); await A.click('button[name=pick-0]');
  await shot(A, 'phone-several');
  await A.fill('.sendfiles input[name=caption]', 'Five from today');
  // The connection fails in the middle: Send goes on, nothing arrives twice.
  let puts = 0; await A.route('**/attachments', (r) => (r.request().method() === 'POST' && ++puts === 3 ? r.abort() : r.continue()));
  await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles .error', { timeout: 20000 });
  await A.unroute('**/attachments');
  await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles', { state: 'detached', timeout: 60000 });
  await B.waitForFunction(() => document.querySelectorAll('.album .albumtile img.photo:not(.preview)').length === 5, null, { timeout: 30000 });
  const got = await messages(B);
  check('five messages of one album, the caption once', got.length === 5 && new Set(got.map((m) => m.album)).size === 1 && !!got[0].album && got.filter((m) => m.text).length === 1);
  check('one bubble on both sides', (await B.$$('.bubble.albumbubble')).length === 1 && (await A.$$('.bubble.albumbubble')).length === 1 && /Five from today/.test(await B.textContent('.albumbubble')));
  check('the chat list says Photo, not a file name', /Photo/.test(await B.textContent('.convlist li.active .preview')));
  await A.waitForFunction(() => document.querySelectorAll('.album img.photo:not(.preview)').length === 5); await A.waitForTimeout(300);
  await shot(A, 'phone-album'); await shot(B, 'desktop-album');

  // Full screen, from one to the next.
  await B.click('.albumtile >> nth=0'); await B.waitForSelector('.photoview'); check('opens at its place', (await B.textContent('.pvplace')) === '1 of 5');
  await B.keyboard.press('ArrowRight'); await B.waitForFunction(() => document.querySelector('.pvplace')?.textContent === '2 of 5');
  await B.click('button[name=nextphoto]'); await B.waitForFunction(() => document.querySelector('.pvplace')?.textContent === '3 of 5');
  await B.mouse.move(700, 400); await B.mouse.down(); await B.mouse.move(850, 405, { steps: 5 }); await B.mouse.up(); await B.waitForFunction(() => document.querySelector('.pvplace')?.textContent === '2 of 5');
  check('arrow key, button and swipe go from photo to photo', true);
  await B.keyboard.press('Escape'); await B.waitForSelector('.photoview', { state: 'detached' });

  // A reaction, then Select: the whole album first, one photo of it by its own tick.
  await B.click('.albumbubble', { button: 'right', position: { x: 60, y: 60 } }); await B.click('.reactbar button >> nth=0'); await A.waitForSelector('.reactions button', { timeout: 15000 });
  await A.waitForTimeout(200);
  await B.click('.albumbubble', { button: 'right', position: { x: 60, y: 60 } }); await B.click('.msgmenu button[name=select]');
  check('Select takes the whole album', /5 selected/.test(await B.textContent('.selbar')));
  await B.click('.albumtile >> nth=1'); check('one photo can be left out', /4 selected/.test(await B.textContent('.selbar')) && (await B.$$('.tiletick.on')).length === 4 && !(await B.$('.photoview')));
  await shot(B, 'desktop-select');
  await B.click('button[name=selclose]');

  // Saved Messages keeps it together, under an id of its own.
  await B.click('.albumbubble', { button: 'right', position: { x: 60, y: 60 } }); await B.click('.msgmenu button:has-text("Save")');
  let kept = []; for (let i = 0; i < 100 && kept.length < 5; i++) { await B.waitForTimeout(200); kept = (await messages(B)).filter((m) => m.saved); }
  check('saved as one album with a new id', kept.length === 5 && new Set(kept.map((m) => m.album)).size === 1 && kept[0].album !== got[0].album);

  // Forwarded: one album again, under an id of its own.
  const chat = got[0].conv, was = got.map((m) => m.id);
  await B.evaluate(([ids, to]) => window.capetown.forwardMessages(ids, to), [was, chat]);
  await A.waitForFunction(() => document.querySelectorAll('.albumtile').length === 10, null, { timeout: 20000 });
  const sent = (await messages(A)).filter((m) => m.conv === chat && !was.includes(m.id));
  if (sent.length !== 5) console.log('  forwarded:', JSON.stringify([sent.map((m) => m.name), got.length, (await messages(A)).length]));
  check('forwarded as one album with a new id', sent.length === 5 && new Set(sent.map((m) => m.album)).size === 1 && sent[0].album !== got[0].album);
  await B.evaluate((ids) => window.capetown.deleteMessagesFor(ids, true), sent.map((m) => m.id));
  await A.waitForFunction(() => document.querySelectorAll('.albumtile').length === 5, null, { timeout: 20000 });

  // View once: no album, each by itself.
  await A.setInputFiles('input.mediainput', pics.slice(0, 2)); await A.waitForSelector('.sendfiles'); await A.check('.sendfiles .oncetoggle input');
  await shot(A, 'phone-once');
  await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles', { state: 'detached', timeout: 30000 });
  await B.waitForFunction(() => document.querySelectorAll('.bubble .once').length === 2, null, { timeout: 20000 });
  check('view once photos carry no album', (await messages(B)).filter((m) => m.once).every((m) => !m.album));

  // The server takes the message and its answer is lost: the second try is not a second photo.
  const count = async (p) => (await messages(p)).filter((m) => m.name === 'lost.png').length;
  const lost = { name: 'lost.png', mimeType: 'image/png', buffer: Buffer.from(await made(A, 6), 'base64') };
  let cut = true; await A.route('**/conversations/*/messages', async (r) => { if (cut && r.request().method() === 'POST') { cut = false; await r.fetch(); return r.abort(); } return r.continue(); });
  await A.setInputFiles('input.mediainput', lost); await A.waitForSelector('.sfstage img'); await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles .error', { timeout: 20000 });
  await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles', { state: 'detached', timeout: 30000 });
  for (let i = 0; i < 50 && !(await count(B)); i++) await B.waitForTimeout(200);
  await B.waitForTimeout(1500); check('answer lost, sent again: arrives once', !cut && (await count(B)) === 1 && (await count(A)) === 1);
  // Again, but the window is closed: the photo is in the other chat, so its file must stay on the server.
  let gone = []; A.on('request', (r) => { if (r.method() === 'DELETE' && /attachments/.test(r.url())) gone.push(r.url()); });
  cut = true; await A.setInputFiles('input.mediainput', { ...lost, name: 'maybe.png' }); await A.waitForSelector('.sfstage img'); await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles .error', { timeout: 20000 });
  await A.click('.sendfiles button[aria-label="Cancel"]'); await A.waitForTimeout(1000); check('a file that may have arrived is not deleted', gone.length === 0);
  await A.unroute('**/conversations/*/messages');

  // Uploaded and then not sent: taken out, changed to view once, window closed.
  const stop = async () => { let n = 0; await A.route('**/attachments', (r) => (r.request().method() === 'POST' && ++n === 3 ? r.abort() : r.continue())); await A.setInputFiles('input.mediainput', [1, 2, 3].map((n) => ({ ...lost, name: `x${n}.png` }))); await A.waitForSelector('button[name=pick-2]'); await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles .error', { timeout: 20000 }); await A.unroute('**/attachments'); gone = []; };
  const drops = async (n) => { for (let i = 0; i < 30 && gone.length < n; i++) await A.waitForTimeout(100); await A.waitForTimeout(300); return gone.length === n; };
  await stop(); await A.click('button[name=pick-0]'); await A.click('button[name=dropfile]'); check('taken out: its upload is deleted', await drops(1));
  await A.click('.sendfiles button[aria-label="Cancel"]'); check('window closed: the other one too', await drops(2));
  await stop(); await A.check('.sendfiles .oncetoggle input'); check('switched to view once: both uploads deleted', await drops(2));
  await A.click('.sendfiles button[aria-label="Cancel"]'); await A.waitForSelector('.sendfiles', { state: 'detached' });
  await stop(); await A.route('**/attachments/*', (r) => (r.request().method() === 'DELETE' ? r.abort() : r.continue())); await A.click('.sendfiles button[aria-label="Cancel"]'); await A.waitForTimeout(800);
  await A.unroute('**/attachments/*'); gone = []; await A.evaluate(() => window.capetown.dropUploads()); check('no connection then: deleted later', await drops(2));

  // A changed app sends numbers where words belong: the chat still opens.
  await A.evaluate(async (c) => { const e = window.capetown, at = Date.now(), id = () => crypto.randomUUID();
    await e.sendWire(c, { t: 'text', id: id(), at, text: 7 }); await e.sendWire(c, { t: 'text', id: id(), at: 'x', text: 'no time' });
    const f = { id: id(), name: 'n', mime: 'image/png', size: 5, key: 'k', nonce: 'n', chunk: 65536, sha256: 's' };
    await e.sendWire(c, { t: 'file', id: id(), at, file: { ...f, mime: 5 } }); await e.sendWire(c, { t: 'file', id: id(), at, file: f, text: 9, replyTo: 4, album: 3 });
    await e.sendWire(c, { t: 'text', id: id(), at: Date.now(), text: 'after the bad ones' }); }, chat);
  await B.waitForSelector('.bubble:has-text("after the bad ones")', { timeout: 20000 });
  check('wrong kinds of fields never get stored', await B.evaluate(async (c) => (await window.capetown.messages(c)).every((m) => (m.text === undefined || typeof m.text === 'string') && Number.isFinite(m.at) && (!m.file || typeof m.file.mime === 'string')), chat));

  // One message out of the album for everyone, then the rest.
  await A.evaluate((id) => window.capetown.deleteMessageFor(id, true), got[4].id);
  await B.waitForFunction(() => document.querySelectorAll('.albumtile').length === 4, null, { timeout: 15000 });
  await A.click('.albumbubble', { button: 'right', position: { x: 60, y: 60 } }); await A.click('.menuactions button:has-text("Delete")'); await A.click('button[name=delall]');
  await B.waitForSelector('.albumbubble', { state: 'detached', timeout: 15000 }); await B.waitForTimeout(300);
  check('Delete takes the whole album', (await messages(B)).filter((m) => m.album && !m.saved).length === 0);

  // On a computer: photos and a file together.
  await B.setInputFiles('input.mediainput', pics.slice(0, 3)); await B.waitForSelector('.sfstage img');
  check('a computer puts the cursor in the caption', await B.evaluate(() => document.activeElement?.name === 'caption'));
  await shot(B, 'desktop-send');
  await B.setInputFiles('input.sfpick', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await B.waitForSelector('.sfcard .name:has-text("notes.txt")');
  await B.click('.sendfiles button:has-text("Send")'); await B.waitForSelector('.sendfiles', { state: 'detached', timeout: 30000 });
  await A.waitForFunction(() => document.querySelectorAll('.albumtile').length === 3 && [...document.querySelectorAll('.bubble .file')].some((x) => /notes/.test(x.textContent)), null, { timeout: 30000 });
  check('photos as an album, the file beside it', true);
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
