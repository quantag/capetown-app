// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// /profiles/<username>: a public profile opens for anyone, with no account, and shows only what its owner made
// public; private and unknown names answer alike. Signed in, the same address opens the profile in the messenger.
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080';
const SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const open = async (path = '/', size = { width: 1000, height: 760 }, scale = 1) => {
  const ctx = await b.newContext({ viewport: size, deviceScaleFactor: scale, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL + path);
  return p;
};
async function signIn(p, email) { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
const pic = async (p, i) => ({ name: `secret-name-${i}.png`, mimeType: 'image/png', buffer: Buffer.from((await p.evaluate((i) => {
  const c = document.createElement('canvas'); c.width = 900; c.height = 900; const g = c.getContext('2d');
  const s = g.createLinearGradient(0, 0, 0, 900); s.addColorStop(0, `hsl(${i * 67 + 190} 70% 55%)`); s.addColorStop(1, `hsl(${i * 67 + 240} 80% 80%)`); g.fillStyle = s; g.fillRect(0, 0, 900, 900);
  for (let k = 0; k < 3; k++) { g.fillStyle = `hsl(${i * 47 + 200} 35% ${45 - k * 12}%)`; g.beginPath(); g.moveTo(0, 900); for (let x = 0; x <= 900; x += 10) g.lineTo(x, 560 + k * 110 + Math.sin(x / (90 + i * 9) + k * 2 + i) * 60); g.lineTo(900, 900); g.fill(); }
  return c.toDataURL('image/png');
}, i)).split(',')[1], 'base64') });
const s = Date.now(), nick = `Anna${s % 1e7}`, shy = `Shy${s % 1e7}`, mail = (x) => `pl${x}${s}@x.com`;
const get = async (name) => { const r = await fetch(`${API}/profiles/${name}`); return { status: r.status, text: await r.text(), robots: r.headers.get('x-robots-tag') }; };

const A = await open(), B = await open();
try {
  await signIn(A, mail('a')); await signIn(B, mail('b'));
  // A: public, with services, two public photos and a private one. B: a username, but private.
  await A.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, nick);
  await B.evaluate(async (n) => { await capetown.setUsername(n); }, shy);
  await A.evaluate(async () => { const { saveServices } = await import('/src/lib/services.ts'); await saveServices({ offers: ['Portrait photos'], needs: [], openToWork: true }); });
  await settingsPage(A, 'My Profile');
  const add = async (part, files, caption) => {
    await A.click(`button[name=part-${part}]`);
    await A.setInputFiles('input[name=galleryfiles]', files);
    if (caption) await A.fill('.postview textarea[name=caption]', caption);
    await A.click('.postview button:has-text("Share"), .postview button[name=sharephotos]');
    await A.waitForSelector('.postview', { state: 'detached' });
  };
  await add('private', [await pic(A, 5)], 'only for me');
  await add('public', [await pic(A, 1), await pic(A, 2)], 'Morning at the bay');
  // The page: its own lines, a link pasted as an address, a game, and the eye for the online dot.
  await A.fill('input[name=pagestatus]', 'Shooting in Lisbon this week');
  await A.fill('textarea[name=pageabout]', 'Portraits and weddings.');
  await A.fill('input[name=link-instagram]', 'https://www.instagram.com/anna.shoots/?hl=en');
  await A.fill('input[name=link-orcid]', 'https://orcid.org/0000-0002-1825-0097');
  await A.fill('input[name=link-patreon]', 'https://evil.example/x');
  check('a link to another place is not taken', await A.isDisabled('button[name=savepage]'));
  await A.fill('input[name=link-patreon]', '');
  await A.click('button[name=play-chess]');
  check('the online dot is off until I say so', (await A.getAttribute('button[name=show-online]', 'aria-pressed')) === 'false');
  await A.click('button[name=show-online]');
  await A.click('button[name=savepage]');
  await A.waitForSelector('button[name=savepage]:has-text("Saved")');
  // The cover: the one everybody has, until I pick a part of a photo of my own.
  check('my page starts with the cover everybody has', (await A.getAttribute('.pagecover', 'data-cover')) === 'default' && (await fetch(`${API}/profiles/${nick}/cover`)).status === 404);
  await A.setInputFiles('input[name=coverfile]', await pic(A, 7));
  await A.waitForSelector('.pagecover[data-cover=picking] canvas');
  await A.fill('input[name=coverzoom]', '1.6');
  { const box = await A.locator('.pagecover canvas').boundingBox(); await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await A.mouse.down(); await A.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 - 40, { steps: 4 }); await A.mouse.up(); }
  if (SHOTS) { await A.locator('.pagecover').scrollIntoViewIfNeeded(); await A.screenshot({ path: `${SHOTS}/cover-pick.png` }); }
  await A.click('button[name=coversave]');
  await A.waitForSelector('.pagecover[data-cover=own]');
  const cov = await fetch(`${API}/profiles/${nick}/cover`), covBytes = Buffer.from(await cov.arrayBuffer());
  check('my own cover is served as a plain picture', cov.status === 200 && cov.headers.get('content-type') === 'image/jpeg' && cov.headers.get('x-content-type-options') === 'nosniff' && covBytes[0] === 0xff && covBytes[1] === 0xd8 && covBytes.length < 400 * 1024);
  // The server takes every note out of a cover by itself: a picture sent past the app, with a place written into it.
  const tok = await A.evaluate(() => capetown.session.token);
  const put = (bytes) => fetch(`${API}/me/cover`, { method: 'PUT', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: JSON.stringify({ jpeg: bytes.toString('base64') }) });
  const note = Buffer.from('Exif\0\0SECRETPLACE 25.2048N 55.2708E'), app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (note.length + 2) >> 8, (note.length + 2) & 255]), note]);
  const com = Buffer.from('taken at home'), comSeg = Buffer.concat([Buffer.from([0xff, 0xfe, 0, com.length + 2]), com]);
  const noted = Buffer.concat([covBytes.subarray(0, 2), app1, comSeg, covBytes.subarray(2), Buffer.from('TRAILING')]);
  const putNoted = await put(noted), keptCover = Buffer.from(await (await fetch(`${API}/profiles/${nick}/cover`)).arrayBuffer());
  check('a place or a comment written into the picture is not kept', putNoted.status === 200 && !keptCover.includes("SECRETPLACE") && !keptCover.includes("Exif") && !keptCover.includes("taken at home") && !keptCover.includes("TRAILING") && keptCover.length > 1000 && keptCover.length <= covBytes.length);
  check('what is no JPEG is no cover', (await put(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'.padEnd(400, ' ')))).status === 400 && (await put(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(400)]))).status === 400);
  if (SHOTS) { await A.locator('.pageform').scrollIntoViewIfNeeded(); await A.screenshot({ path: `${SHOTS}/page-editor.png` }); }
  check('the profile and its parts say in words what is public', (await A.getAttribute('[data-profilekind]', 'data-profilekind')) === 'public' && (await A.textContent('button[name=show-online]')).includes('Public') && (await A.textContent('button[name=show-name]')).includes('Public') && (await A.locator('.vis.me').count()) === 3 && (await A.locator('.vis.public').count()) >= 3);
  if (SHOTS) { await A.locator('[data-profilekind]').scrollIntoViewIfNeeded(); await A.screenshot({ path: `${SHOTS}/my-profile.png` }); }
  const link = await A.textContent('.mylink span');
  check('my own address is shown, the short one, at the top of My Profile', link.endsWith(`/@${nick}`) && await A.evaluate(() => { const t = document.querySelector('[data-mylinktitle]'), g = document.querySelector('.settings .gallery, .settings [data-profilekind]'); return !!t && t.getBoundingClientRect().top < 400 && !!g; }));
  if (SHOTS) { await A.locator('.mylink').scrollIntoViewIfNeeded(); await A.screenshot({ path: `${SHOTS}/my-link.png` }); }
  await A.click('button[name=copymylink]');
  check('and copied', (await A.evaluate(() => navigator.clipboard.readText())) === `${URL}/@${nick}`);

  // The server's answer to a stranger.
  const pub = await get(nick.toLowerCase());
  check('public: answers, any case', pub.status === 200 && JSON.parse(pub.text).username === nick);
  check('public: no email, id or file names', !/@x\.com|secret-name|"email"/.test(pub.text) && !pub.text.includes(await A.evaluate(() => capetown.me.id)));
  check('public: only the Public photos', JSON.parse(pub.text).gallery.length === 2 && !pub.text.includes('only for me'));
  const page = JSON.parse(pub.text);
  check('public: the page lines, link, game and online', page.status === 'Shooting in Lisbon this week' && page.about === 'Portraits and weddings.' && page.links.instagram === 'anna.shoots' && page.links.orcid === '0000-0002-1825-0097' && Object.keys(page.links).length === 2 && page.games.join() === 'chess' && page.online === true);
  const post = (body) => A.evaluate(async (body) => { const { savePage } = await import('/src/lib/page.ts'); return savePage(body); }, body);
  const kept = await post({ about: 'x', status: 'y', links: { instagram: 'a/b', website: 'https://evil.example', tiktok: 'ok.name' }, games: ['chess', 'DROP TABLE'], show: {} }).catch((e) => e.message);
  check('the server refuses what is not a game', typeof kept === 'string' && !/unauthor/i.test(kept));
  const odd = await post({ about: 'x', status: 'y', links: { instagram: 'a/b', website: 'https://evil.example', tiktok: 'ok.name' }, games: [], show: { name: false, offers: false, about: false, junk: true } });
  check('the server keeps only names on known sites', JSON.stringify(odd.links) === '{"tiktok":"ok.name"}' && odd.about === '' && !('junk' in odd.show));
  const hidden = JSON.parse((await get(nick)).text);
  check('a part with the eye off is left out by the server', hidden.name === '' && hidden.about === '' && hidden.services.offers.length === 0 && !hidden.services.openToWork && hidden.status === 'y' && !hidden.online);
  const forB = await B.evaluate(async (id) => { const { servicesOf } = await import('/src/lib/services.ts'); return servicesOf(id); }, await A.evaluate(() => capetown.me.id));
  check('and from the lists for signed-in people', forB.offers.length === 0 && !forB.openToWork);
  const seen = await B.evaluate(async (n) => ({ u: await capetown.lookupUser(`@${n}`), list: await (await fetch(`http://localhost:8080/users/browse?q=${n}`, { headers: { authorization: `Bearer ${capetown.session.token}` } })).json() }), nick);
  check('a signed-in stranger gets the @username in place of a hidden name', seen.u.name === `@${nick}` && seen.list.length === 1 && seen.list[0].name === `@${nick}`);
  await A.evaluate(async () => { const { look } = await import('/src/lib/seek.ts'); await look('chess'); });
  const room = await B.evaluate(async () => { const { waiting } = await import('/src/lib/seek.ts'); return waiting('chess'); });
  check('and in a game\'s waiting room', room.some((w) => w.name === `@${nick}`) && !room.some((w) => w.name.startsWith('pla')));
  await A.evaluate(async () => { const { stop } = await import('/src/lib/seek.ts'); stop(); });
  const rows = await (await fetch(`${API}/profiles/${nick}`)).json();
  check('and the page itself too', rows.name === '');
  await post({ about: 'Portraits and weddings.', status: 'Shooting in Lisbon this week', links: { instagram: 'anna.shoots' }, games: ['chess'], show: { online: true } });
  check('search engines are asked to stay out', pub.robots === 'noindex');
  const priv = await get(shy), none = await get(`nobody${s % 1e6}`);
  const pj = JSON.parse(priv.text);
  check('a private profile answers with its @username and nothing else', priv.status === 200 && pj.private === true && pj.username === shy && pj.name === '' && pj.picture === '' && pj.gallery.length === 0 && !/plb|@x\.com/.test(priv.text));
  check('an unknown name is not there', none.status === 404);
  // Signed in: found by @username or by exact email, a private profile stays unnamed until its owner answers.
  const shyFor = await A.evaluate(async ([n, mail]) => { const a = await capetown.lookupUser(`@${n}`), b = await capetown.lookupUser(mail); const d = (await capetown.directory([a.id])).get(a.id).user; return { a, b, d }; }, [shy, mail('b')]);
  check('by @username and by email: the @username, no name, marked private', [shyFor.a, shyFor.b, shyFor.d].every((u) => u.private === true && !u.picture) && [shyFor.a, shyFor.b, shyFor.d].every((u) => u.name === `@${shy}`));
  check('odd names are refused quietly', (await get('%00')).status === 404 && (await get('a%27b')).status === 404);

  // Somebody with no account.
  const V = await open(`/profiles/${nick}`, { width: 390, height: 844 }, 2);
  await V.waitForSelector('[data-publicprofile]');
  check('the page has the name and services', (await V.textContent('.profilepage')).includes(`@${nick}`) && (await V.textContent('.profilepage')).includes('Portrait photos'));
  check('title', (await V.title()).includes(nick));
  const text = await V.textContent('.profilepage');
  check('the page has status, about, link and game', text.includes('Shooting in Lisbon') && text.includes('online') && text.includes('Portraits and weddings.') && text.includes('Chess') && (await V.getAttribute('.pplinks a', 'href')) === 'https://www.instagram.com/anna.shoots/' && (await V.getAttribute('.pplinks a', 'rel')).includes('nofollow'));
  check('the page shows their own cover', await V.waitForSelector('.ppcover[data-cover=own]', { timeout: 10000 }).then(() => true, () => false));
  // The short address: the same page, for somebody with no account and for somebody signed in; the long one stays.
  const S = await open(`/@${nick}`, { width: 390, height: 844 });
  check('the short address opens the same page with no account', await S.waitForSelector('.profilepage .ppwho', { timeout: 15000 }).then(() => true, () => false) && (await S.textContent('.profilepage')).includes('Portraits and weddings.') && (await S.evaluate(() => location.pathname)) === `/profiles/${nick}`);
  await S.goto(`${URL}/@${nick}x9`); await S.waitForSelector('.profilepage');
  check('a short address of nobody says so, like the long one', /No profile here/.test(await S.textContent('.profilepage')));
  await S.goto(`${URL}/@`); await S.waitForTimeout(800);
  check('an @ with no name is no profile address', (await S.evaluate(() => location.pathname)) === '/@' || !(await S.$('.profilepage .ppwho')));
  await S.context().close();
  check('no field to type in on the page', (await V.locator('.profilepage input, .profilepage textarea').count()) === 0);
  await V.waitForFunction(() => document.querySelectorAll('.gallery .thumb img').length === 2);
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/public-phone.png` });
  await V.click('.gallery .thumb:last-child');
  await V.waitForSelector('.postview img.postimg');
  await V.keyboard.press('ArrowLeft');
  await V.waitForFunction(() => document.querySelector('.postcount')?.textContent === '1 of 2');
  await V.waitForSelector('.postview img.postimg');
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/public-photo.png` });
  await V.keyboard.press('Escape');
  await V.waitForSelector('.postview', { state: 'detached' });
  await V.click('button[name=ppmessage]');
  check('sign-in says what opens', (await V.textContent('[data-opensprofile]')).includes(`@${nick}`));
  await signIn(V, mail('v'));
  await V.waitForSelector('.composer textarea');
  check('after the sign-in the chat with them opens', !(await V.$('.profilecard')) && (await V.textContent('.chat, .main')).includes('pla'));
  check('the address is the messenger again', V.url() === `${URL}/app`);

  const D = await open(`/profiles/${nick}`, { width: 1280, height: 800 });
  await D.waitForFunction(() => document.querySelectorAll('.gallery .thumb img').length === 2);
  if (SHOTS) await D.screenshot({ path: `${SHOTS}/public-desktop.png` });
  await D.goto(`${URL}/profiles/${shy}`);
  await D.waitForSelector('[data-private]');
  check('a private profile says so, with Message and no name', (await D.textContent('.profilepage')).includes(`@${shy}`) && (await D.textContent('[data-private]')) === 'Profile is private' && !!(await D.$('button[name=ppmessage]')) && !(await D.textContent('.profilepage')).includes('plb'));
  if (SHOTS) await D.screenshot({ path: `${SHOTS}/no-profile.png` });

  // Signed in.
  await B.goto(`${URL}/profiles/${nick}/`);
  await B.waitForSelector('.profilecard');
  await B.click('button[name=copyprofile]');
  await B.waitForSelector('button[name=copyprofile]:has-text("Link copied")');
  check('copied from the card', (await B.evaluate(() => navigator.clipboard.readText())) === `${URL}/@${nick}`);
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/card.png` });
  await B.click('.actions3 button:has-text("Message")');
  await B.fill('.composer textarea', `see ${URL}/profiles/${shy}. And ${URL}/profiles/${nick}.`);
  await B.keyboard.press('Enter');
  await B.click(`.messages a:has-text("/profiles/${nick}")`);
  await B.waitForSelector('.profilecard');
  check('a link in a chat opens here, in this tab', B.context().pages().length === 1);
  await B.click('.profiletop button');
  await B.goto(`${URL}/profiles/${shy}`);
  await B.waitForSelector('.settings input[placeholder="@username"]');
  check('my own address opens My Profile', true);
  await A.goto(`${URL}/profiles/nobody${s % 1e6}`);
  await A.waitForSelector('[data-noprofile]');
  check('unknown name, signed in', (await A.textContent('[data-noprofile]')).includes('no profile'));
  await A.goto(`${URL}/profiles/`);
  await A.waitForSelector('.browse, input[placeholder^="Search by"]');
  check('/profiles/ is Browse People', true);

  // Private again: gone for strangers at once.
  await A.evaluate(() => capetown.setPublic(false));
  check('and the cover is erased with the page', (await fetch(`${API}/profiles/${nick}/cover`)).status === 404);
  check('made private: the address says private and no more', JSON.parse((await get(nick)).text).private === true && !(await get(nick)).text.includes('Portrait'));
  await A.evaluate(() => capetown.setPublic(true));
  const again = JSON.parse((await get(nick)).text);
  check('and the page was erased with it', again.about === '' && again.status === '' && again.games.length === 0 && Object.keys(again.links).length === 0);
  await A.evaluate(() => capetown.setPublic(false));
  await D.goto(`${URL}/profiles/${nick}`);
  await D.waitForSelector('[data-private]');
  // Who has a chat with them still gets there by the address, the short one too.
  await B.goto(`${URL}/@${nick}`);
  await B.waitForSelector('.profilecard');
  check('a person I know opens although private', true);
  // Written in a chat, the short address opens the profile right there, with the full stop of a sentence after it.
  await B.goto(URL); await B.waitForSelector('.sidebar');
  // The shortest form, at the short address, is given out only while the server says that address works.
  check('the shortest form is not given out while the address does not answer', !(await B.evaluate(() => capetown.config.shortLink)) && await B.evaluate(async (n) => (await import('/src/lib/profileLink.ts')).profileLink(n), nick) === `${URL}/@${nick}`);
  check('once it works, links are the shortest', await B.evaluate(async (n) => { const m = await import('/src/lib/profileLink.ts'); m.shortLinks(true); const l = m.profileLink(n); m.shortLinks(false); return l; }, nick) === `https://gcape.me/${nick}`);
  check('the shortest form in a chat is understood, with and without @', await B.evaluate(async (n) => { const m = await import('/src/lib/profileLink.ts'); return m.openProfileHere(`https://gcape.me/@${n}`) && m.openProfileHere(`https://gcape.me/${n}.`) && !m.openProfileHere('https://gcape.me/a/b') && !m.openProfileHere(`https://gcape.me.evil.example/${n}`); }, nick));
  check('a short address in a chat is understood', await B.evaluate(async (u) => (await import('/src/lib/profileLink.ts')).openProfileHere(`${u}.`), `${URL}/@${nick}`) && await B.waitForSelector('.profilecard', { timeout: 10000 }).then(() => true, () => false));
  // V wrote to A from the page, and A never answered: for V the profile stays closed until A writes back.
  const aId = await A.evaluate(() => capetown.me.id), vId = await V.evaluate(() => capetown.me.id);
  const vSees = () => V.evaluate(async (id) => { const u = (await capetown.directory([id])).get(id).user; return { name: u.name, closed: !!u.private, picture: u.picture }; }, aId);
  const before = await vSees();
  check('who only started a chat gets no name of a private profile', before.name === `@${nick}` && before.closed && !before.picture);
  await A.evaluate(async (id) => { const c = await capetown.createConversation('direct', [id]); await capetown.sendText(c, 'hello back'); }, vId);
  const after = await vSees();
  check('once the owner answered, the name is there', after.name.startsWith('pla') && !after.closed);
  // A group that a stranger puts a private person into: no name, and nothing of theirs goes there, until they write in it.
  const X = await open(); await signIn(X, mail('x'));
  await X.evaluate((id) => capetown.createConversation('group', [id], 'Pulled in'), aId);
  const xSees = () => X.evaluate(async (id) => { const u = (await capetown.directory([id])).get(id).user; return { name: u.name, closed: !!u.private }; }, aId);
  const inGroup = () => A.evaluate(() => { const c = [...capetown.conversations.values()].find((x) => x.title === 'Pulled in'); return c ? { met: c.met, photo: capetown.photoAllowed(c) } : null; });
  await A.waitForFunction(() => [...capetown.conversations.values()].some((x) => x.title === 'Pulled in'), null, { timeout: 20000 });
  const g0 = await inGroup(), x0 = await xSees();
  check('in a group a stranger made, a private person is a username', x0.name === `@${nick}` && x0.closed);
  check('and their photo, About and status are not sent there', g0.met === false && g0.photo === false);
  await A.evaluate(async () => { const c = [...capetown.conversations.values()].find((x) => x.title === 'Pulled in'); await capetown.sendText(c.id, 'hello all'); });
  const g1 = await inGroup(), x1 = await xSees();
  check('once they write there, both open', g1.met === true && g1.photo === true && x1.name.startsWith('pla') && !x1.closed);
  check('the moment of a photo is not told', JSON.parse(pub.text).gallery.every((x) => x.at % 86_400_000 < 43_200_000 + 1000));
  // The limit counts an address however it is written.
  let last = 0;
  for (let i = 0; i < 45; i++) last = (await fetch(`${API}/${i % 2 ? '%70rofiles' : 'profiles'}/nobody`)).status;
  check('limited, however the address is written', last === 429);
  if (ok) console.log('PASS');
} catch (e) { ok = false; console.log('FAIL', e.message); await A.screenshot({ path: '/tmp/e2e/pl-a.png' }); await B.screenshot({ path: '/tmp/e2e/pl-b.png' }); }
console.log('errors', errors);
await b.close();
process.exit(ok ? 0 : 1);
