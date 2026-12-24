// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The picture of a group or channel: set when creating and from the chat's window, changed, removed. In a channel
// only the owner and admins can, and every device checks that itself. It travels only inside the encrypted group,
// newcomers get it, and a picture that is not our own small JPEG is dropped on arrival.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const sent = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); p.on('request', (r) => sent.push(r.postData() ?? '')); p.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(String(f.payload)))); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
// A picture drawn here: a wide one, larger than what is sent, with a see-through corner.
const drawn = (p, color, w = 1200, h = 800) => p.evaluate(async ([color, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(w / 4, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; }, [color, w, h]).then((x) => ({ name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from(x, 'base64') }));
const conv = (p, title) => p.evaluate((t) => { const c = [...globalThis.capetown.conversations.values()].find((x) => x.title === t); return c ? { icon: c.icon ?? null, v: c.iconV ?? 0 } : null; }, title);
const hasIcon = (p, title, other, timeout = 20000) => p.waitForFunction(([t, o]) => { const c = [...globalThis.capetown.conversations.values()].find((x) => x.title === t); return !!c?.icon && c.icon !== o; }, [title, other ?? null], { timeout }).then(() => true, () => false);
const noIcon = (p, title, timeout = 20000) => p.waitForFunction((t) => { const c = [...globalThis.capetown.conversations.values()].find((x) => x.title === t); return !!c && !c.icon; }, title, { timeout }).then(() => true, () => false);
const rowImg = (p, title) => p.$eval(`.convlist li:has-text("${title}") .avatar`, (e) => e.tagName === 'IMG' && e.getAttribute('src').startsWith('data:image/jpeg;base64,')).catch(() => false);
// What a changed app could do: put a wire straight into the encrypted group, past the screen.
const raw = (p, title, wire) => p.evaluate(async ([t, wire]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); await e.sendWire(c.id, wire); }, [title, wire]);
const post = async (p, text) => { await p.fill('.composer textarea', text); await p.waitForTimeout(100); await p.keyboard.press('Enter'); };
const sees = (p, text, timeout = 15000) => p.waitForSelector(`.msg .bubble:has-text("${text}")`, { timeout }).then(() => true, () => false);
const CH = 'Harbour News', GR = 'Plain Group';
try {
  const [A, B, C, D] = await Promise.all(['owner', 'bea', 'cal', 'dan'].map(mk));

  // A channel created with a picture
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', CH);
  await A.setInputFiles('.modal input[name=newicon]', await drawn(A, '#1f6feb'));
  await A.waitForSelector('.modal .newicon img.avatar');
  await pick(A, ['bea', 'cal']);
  await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), CH, { timeout: 20000 });
  check('the owner sees the picture in the chat list and on top of the chat', (await hasIcon(A, CH)) && (await rowImg(A, CH)) && (await A.$eval('.chathead .avatar', (e) => e.tagName === 'IMG')));
  const first = (await conv(A, CH)).icon;
  const shape = await A.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return { w: i.naturalWidth, h: i.naturalHeight, len: src.length }; }, first);
  check(`it was made small on the owner's device (${shape.w}x${shape.h}, ${shape.len} signs)`, shape.w === 192 && shape.h === 192 && shape.len < 40000 && first.startsWith('data:image/jpeg;base64,'));
  await B.waitForSelector(`.convlist li:has-text("${CH}")`, { timeout: 20000 }); await C.waitForSelector(`.convlist li:has-text("${CH}")`, { timeout: 20000 });
  check('subscribers get the same picture', (await hasIcon(B, CH)) && (await hasIcon(C, CH)) && (await conv(B, CH)).icon === first && (await conv(C, CH)).icon === first && (await rowImg(B, CH)));
  await open(B, CH); await open(C, CH);
  check('and see it on top of the chat', await C.$eval('.chathead .avatar', (e) => e.tagName === 'IMG'));
  const body = first.split(',')[1];
  check('the server never got the picture', !sent.some((x) => x.includes(body.slice(0, 200)) || x.includes('data:image/jpeg')));

  // A subscriber cannot change it: not on the screen, and not past it
  await C.click('.chathead .title'); await C.waitForSelector('.modal .channelnote');
  check('a subscriber sees the picture in the window, with nothing to change it', !!(await C.$('.modal .groupicon img.avatar')) && !(await C.$('.modal input[name=groupicon]')) && !(await C.$('.modal button[name=removeicon]')));
  await C.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await C.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 64; const blob = await new Promise((r) => c.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); });
  await C.click('.modal header b'); await C.keyboard.press('Control+V'); await C.waitForTimeout(500);
  check('a subscriber pasting a picture changes nothing and is told nothing can be pasted', (await conv(C, CH)).icon === first && !(await C.$('.modal [data-pastehint]')) && !(await C.$('.modal [data-iconerror]')));
  await C.click('.modal button[aria-label="Close"]');
  check('the app refuses a subscriber', await C.evaluate(async (t) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); return e.setIcon(c.id, null).then(() => false, () => true); }, CH));
  await raw(C, CH, { t: 'icon', icon: first.replace('/9j/', '/9j/AAAA'), v: Date.now() + 1000 });
  await raw(C, CH, { t: 'icon', icon: null, v: Date.now() + 2000 });
  await post(A, 'Post one'); await sees(B, 'Post one');
  check('a picture change sent by a subscriber is dropped on every other device', (await conv(A, CH)).icon === first && (await conv(B, CH)).icon === first);

  // What arrives is not trusted, also from the owner's device
  const big = 'data:image/jpeg;base64,' + 'A'.repeat(90000);
  for (const icon of ['data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,iVBORw0KGgo=', 'https://example.org/x.jpg', 'data:image/jpeg;base64,AAAA" onerror="x', big, 7, { a: 1 }]) await raw(A, CH, { t: 'icon', icon, v: Date.now() + 3000 });
  await raw(A, CH, { t: 'icon', icon: first, v: 'soon' });
  await post(A, 'Post two'); await sees(B, 'Post two');
  check('another format, a web address, a too large one and other junk change nothing', (await conv(B, CH)).icon === first && (await conv(C, CH)).icon === first);
  const second = await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.fillStyle = '#d29922'; g.fillRect(0, 0, 192, 192); return c.toDataURL('image/jpeg', 0.8); });
  await raw(A, CH, { t: 'icon', icon: second, v: Date.now() + 400 * 86_400_000 });
  check('a version far in the future is cut down, so it cannot fix a picture in place', (await hasIcon(B, CH, first)) && (await conv(B, CH)).v < Date.now() + 120_000);
  await A.evaluate(async ([t, icon]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); c.icon = icon; c.iconV = Date.now(); }, [CH, second]);

  // An admin can change it; the owner's window
  await A.click('.chathead .title'); await A.waitForSelector('.modal .members');
  await A.click(`.modal .members li:has-text("bea${s}") button[name=toggleadmin]`);
  await A.waitForSelector(`.modal .members li:has-text("bea${s}") .tag:has-text("admin")`);
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/group-icon.png' }).catch(() => {});
  await A.click('.modal button[aria-label="Close"]');
  await B.waitForSelector('.composer textarea', { timeout: 15000 });
  await B.click('.chathead .title'); await B.waitForSelector('.modal input[name=groupicon]', { state: 'attached' });
  await B.setInputFiles('.modal input[name=groupicon]', await drawn(B, '#2da44e', 300, 900));
  check('an admin changes the picture for everyone', (await hasIcon(A, CH, second)) && (await hasIcon(C, CH, second)) && (await conv(A, CH)).icon === (await conv(B, CH)).icon);
  const third = (await conv(B, CH)).icon;

  // A newcomer gets it
  await pick(B, ['dan']); await B.click('.modal button[name=addpeople]');
  await D.waitForSelector(`.convlist li:has-text("${CH}")`, { timeout: 20000 });
  check('someone added later gets the picture', (await hasIcon(D, CH)) && (await conv(D, CH)).icon === third && (await rowImg(D, CH)));
  check('and nothing changed for the others', (await conv(A, CH)).icon === third && (await conv(C, CH)).icon === third);
  await B.click('.modal button[aria-label="Close"]').catch(() => {});

  // Removing it
  await A.click('.chathead .title'); await A.click('.modal button[name=removeicon]');
  check('the owner removes it and the letters are back for everyone', (await noIcon(A, CH)) && (await noIcon(B, CH)) && (await noIcon(C, CH)) && (await noIcon(D, CH)) && !(await rowImg(C, CH)) && !(await A.$('.modal button[name=removeicon]')));
  await A.click('.modal button[aria-label="Close"]');

  // A group: any member can, like the name
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#bb2266'; g.fillRect(0, 0, 300, 300); const blob = await new Promise((r) => c.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); });
  await A.click('.modal header b'); await A.keyboard.press('Control+V');
  check('a picture pasted into the New group form shows on its round button', await A.waitForSelector('.modal .newicon img.avatar', { timeout: 5000 }).then(() => true, () => false));
  await A.click('.modal button[aria-label="Close"]'); await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  await C.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(C, GR);
  await C.click('.chathead .title'); await C.waitForSelector('.modal input[name=groupicon]', { state: 'attached' });
  check('a group without a picture shows letters and offers "Set picture"', /Set picture/.test(await C.textContent('.modal .groupicon')) && !(await C.$('.modal .groupicon img')));
  await C.setInputFiles('.modal input[name=groupicon]', await drawn(C, '#8250df'));
  await C.waitForSelector('.modal .groupicon img.avatar');
  check('a member sets the group picture and the other member sees it', (await hasIcon(A, GR)) && (await rowImg(A, GR)) && (await A.$eval('.chathead .avatar', (e) => e.tagName === 'IMG')));
  // Files a browser does not read the direct way, and files that are no picture at all
  const svg = { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff6600"/><path d="M2 2l3 4 3-4" stroke="#fff" fill="none"/></svg>') };
  check('this browser refuses an SVG logo the direct way (the case being tested)', await C.evaluate((t) => createImageBitmap(new Blob([t], { type: 'image/svg+xml' })).then((b) => !b.width, () => true), svg.buffer.toString()));
  const before = (await conv(C, GR)).icon;
  await C.setInputFiles('.modal input[name=groupicon]', svg);
  check('an SVG logo becomes the picture all the same', (await hasIcon(C, GR, before)) && (await hasIcon(A, GR, before)) && (await conv(C, GR)).icon.startsWith('data:image/jpeg;base64,'));
  const orange = await C.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(8, 180, 1, 1).data; return d[0] > 200 && d[1] > 60 && d[1] < 140 && d[2] < 60; }, (await conv(C, GR)).icon);
  check('and it shows the drawing, not an empty square', orange);
  const svgIcon = (await conv(C, GR)).icon;
  await C.setInputFiles('.modal input[name=groupicon]', await drawn(C, '#0a7ea4', 5000, 3600));
  check('a large photo (5000 x 3600) is taken', await hasIcon(C, GR, svgIcon));
  const large = (await conv(C, GR)).icon;
  await C.setInputFiles('.modal input[name=groupicon]', { name: 'holiday.heic', mimeType: 'image/heic', buffer: Buffer.from('this is not a picture') });
  await C.waitForSelector('.modal [data-iconerror]');
  check('a file that is no picture says so next to the picture, in view', /could not be read/.test(await C.textContent('.modal [data-iconerror]')) && (await C.$eval('.modal [data-iconerror]', (e) => { const r = e.getBoundingClientRect(), m = e.closest('.modal').getBoundingClientRect(); return r.top >= m.top && r.bottom <= m.bottom && r.bottom <= innerHeight; })));
  check('and the picture stays as it was', (await conv(C, GR)).icon === large && /Change picture/.test(await C.textContent('.modal .groupicon')));
  // No connection: the reason is shown, and the button comes back
  await C.context().setOffline(true);
  await C.setInputFiles('.modal input[name=groupicon]', await drawn(C, '#444444', 400, 400));
  await C.waitForSelector('.modal [data-iconerror]');
  check('a failed send is said next to the picture too', (await conv(C, GR)).icon === large && /Change picture/.test(await C.textContent('.modal .groupicon')));
  await C.context().setOffline(false);
  await C.waitForFunction(() => globalThis.capetown.status === 'online', null, { timeout: 30000 });
  await C.setInputFiles('.modal input[name=groupicon]', await drawn(C, '#8250df'));
  check('after that a new picture goes through and the message is gone', (await hasIcon(C, GR, large)) && (await hasIcon(A, GR, large)) && !(await C.$('.modal [data-iconerror]')));
  // Ctrl+V: a copied picture becomes the picture; copied text in the name field stays text
  await C.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const copyPicture = (p, color) => p.evaluate(async (color) => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 640, 480); const blob = await new Promise((r) => c.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); }, color);
  const colourOf = (p, src) => p.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(96, 96, 1, 1).data].slice(0, 3); }, src);
  check('the window says a picture can be pasted', /paste a copied picture \(Ctrl\+V\)/.test(await C.textContent('.modal .groupicon')));
  let was = (await conv(C, GR)).icon;
  await copyPicture(C, '#00aa55');
  await C.click('.modal header b'); await C.keyboard.press('Control+V');
  check('a copied picture pasted in the window becomes the group picture, for the other member too', (await hasIcon(C, GR, was)) && (await hasIcon(A, GR, was)));
  let rgb = await colourOf(C, (await conv(C, GR)).icon);
  check(`and it is the copied one (${rgb})`, rgb[0] < 40 && rgb[1] > 140 && rgb[2] > 50 && rgb[2] < 120);
  was = (await conv(C, GR)).icon;
  await copyPicture(C, '#3355ee');
  await C.click('.modal input[name=grouptitle]'); await C.keyboard.press('Control+V');
  check('also with the cursor in the name field, and the name stays as it was', (await hasIcon(C, GR, was)) && (await C.inputValue('.modal input[name=grouptitle]')) === GR);
  was = (await conv(C, GR)).icon;
  await C.evaluate(() => navigator.clipboard.writeText(' Two'));
  await C.click('.modal input[name=grouptitle]'); await C.keyboard.press('End'); await C.keyboard.press('Control+V');
  await C.waitForTimeout(500);
  check('copied text is pasted into the name as text and the picture stays', (await C.inputValue('.modal input[name=grouptitle]')) === `${GR} Two` && (await conv(C, GR)).icon === was);
  // Text that comes with a picture of itself (an office program): in a text field it is text
  const both = await C.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 32; const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.setData('text/plain', 'words'); dt.items.add(new File([blob], 'words.png', { type: 'image/png' })); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); document.querySelector('.modal input[name=grouptitle]').dispatchEvent(ev); return ev.defaultPrevented; });
  await C.waitForTimeout(300);
  check('text copied together with its own picture is left to the name field', !both && (await conv(C, GR)).icon === was);
  await C.fill('.modal input[name=grouptitle]', GR);
  await C.click('.modal button[aria-label="Close"]');
  // Two people change it at the same moment: both end with the same one
  const pics = await Promise.all([A, C].map((p, i) => p.evaluate(async (col) => { const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 192, 192); return c.toDataURL('image/jpeg', 0.8); }, i ? '#cf222e' : '#0969da')));
  await Promise.all([A, C].map((p, i) => p.evaluate(async ([t, icon]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); await e.setIcon(c.id, icon); }, [GR, pics[i]])));
  await post(A, 'After both'); await sees(C, 'After both'); await post(C, 'And back'); await sees(A, 'And back');
  const [ea, ec] = [await conv(A, GR), await conv(C, GR)];
  check('two changes at once end with the same picture on both devices', ea.icon === ec.icon && pics.includes(ea.icon));
  check('a chat with one person takes no picture', await A.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.kind === 'direct' || x.saved); return !c || e.setIcon(c.id, null).then(() => false, () => true); }));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/group-icon-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
