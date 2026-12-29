// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Fashion, the outfit game: every piece has its drawing, every theme can bring all the points and none brings them for
// an empty board or for clothes picked blindly, nonsense in the store is left out, a whole show in the window (wear,
// drag, dye, undo, the clock, the jury, the result), the lookbook, a challenge's themes, and how it fits on phones.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/fashion';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(`${URL}/games/fashion/#play`); await p.waitForSelector('.fashion .fsmenu');
  return p;
};
const attr = (p, a) => p.getAttribute('.fashion', `data-${a}`);
const wear = async (p, cat, id) => { await p.click(`.fashion [name=fs-cat-${cat}]`); await p.click(`.fashion [name=fs-w-${id}]`); };
const middle = async (p, k) => { const r = await p.locator(`.fsboard [data-k=${k}]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const items = (p) => p.evaluate(() => window.__fashion.look().items.map((i) => ({ ...i })));

try {
  const p = await mk({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/fashion.ts'), a = await import('/src/ui/fashionArt.tsx'), d = await import('/src/lib/games/duel.ts');
    const out = { art: m.PIECES.filter((x) => !a.drawn(x.id)).map((x) => x.id), ids: new Set(m.PIECES.map((x) => x.id)).size === m.PIECES.length, n: m.PIECES.length, colours: m.PIECES.every((x) => m.COLOURS[x.c]), best: [], empty: [], blind: 0, full: false };
    const tags = new Set(m.PIECES.flatMap((x) => x.tags)); out.words = m.THEMES.every((t) => [...t.want, ...t.avoid].every((w) => tags.has(w)) && (t.colours ?? []).every((c) => m.COLOURS.some((x) => x.id === c)));
    for (const t of m.THEMES) {
      // A careful player: from every part of the wardrobe the first piece that suits, dyed to go together.
      let l = m.emptyLook();
      const good = (x) => (!t.want.length || x.tags.some((g) => t.want.includes(g))) && !(x.tags.some((g) => t.avoid.includes(g)) && !x.tags.some((g) => t.want.includes(g)));
      for (const c of ['tops', 'skirts', 'pants', 'shoes', 'coats', 'bags', 'jewels', 'extras', 'extras', 'hair', 'beauty']) { const q = m.PIECES.find((x) => x.cat === c && good(x) && !l.items.some((i) => i.k === x.id)); if (q) l = m.lay(l, q.id) ?? l; }
      const has = (c) => l.items.some((i) => m.pieceOf(i.k).cat === c);
      if (!has('tops') || !(has('skirts') || has('pants'))) { const q = m.PIECES.find((x) => x.cat === 'dresses' && good(x)); if (q) l = m.lay(l, q.id); }
      const ids = t.rainbow ? ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] : t.colours ?? ['white', 'blue'];
      l.items.forEach((i, n) => { i.c = m.COLOURS.findIndex((c) => c.id === ids[t.rainbow || t.only ? n % ids.length : n % Math.min(2, ids.length)]); });
      const v = m.judge(t, l, 180), w = m.judge(t, l, 180); out.best.push(v.sum === 115 && v.stars === 5 && w.sum === v.sum ? '' : `${t.id} ${v.theme}/${v.whole}/${v.colours}`);
      const e = m.judge(t, m.emptyLook(), 180); out.empty.push(e.sum === 0 && e.stars === 0);
    }
    const rnd = d.seeded('0123456789abcdef').rnd; let sum = 0;
    for (let k = 0; k < 400; k++) { let l = m.emptyLook(); for (let j = 0; j < 9; j++) l = m.lay(l, m.PIECES[Math.floor(rnd() * m.PIECES.length)].id) ?? l; sum += m.judge(m.THEMES[k % m.THEMES.length], l).sum; }
    out.blind = sum / 400;
    let l = m.emptyLook(), n = 0; for (const x of m.PIECES.filter((q) => ['jewels', 'extras'].includes(q.cat))) { const q = m.lay(l, x.id); if (!q) { out.full = true; break; } l = q; n++; } out.fullAt = n;
    const s1 = m.showFor('00112233445566aa'), s2 = m.showFor('00112233445566aa'), s3 = m.showFor('ff112233445566aa');
    out.same = s1.themes.join() === s2.themes.join() && s1.themes.join() !== s3.themes.join();
    out.one = Array.from({ length: 300 }, (_, i) => m.showFor(String(i).padStart(16, '0'))).every((s) => new Set(s.themes).size === 3 && s.themes.filter((t) => m.THEMES[t].only || m.THEMES[t].rainbow).length <= 1);
    const bad = m.lookFrom({ board: 99, items: [null, 5, { k: 'nothing', x: 1, y: 1, s: 1, r: 0, c: 0, p: 0 }, { k: 'tee', x: 1e9, y: 0, s: 1, r: 0, c: 0, p: 0 }, { k: 'tee', x: 1, y: 1, s: 1, r: 0, c: 500, p: 0 }, { k: 'constructor', x: 1, y: 1, s: 1, r: 0, c: 0, p: 0 }, { k: 'tee', x: 10, y: 10, s: 1, r: 0, c: 0, p: 0, f: 'x' }] });
    out.nonsense = bad.board === 0 && bad.items.length === 1 && bad.items[0].f === false && m.lookFrom('x').items.length === 0 && m.showFrom({ themes: [1, 1, 2], pts: [], round: 0, left: 5, phase: 'card' }) === null && m.showFrom({ themes: [1, 2, 3], pts: [1e9], round: 0, left: 5, phase: 'judged', hung: [{}] }) === null;
    out.max = d.duelSpec('fashion').max === m.SHOW_MAX;
    return out;
  });
  check(`every one of the ${r.n} pieces has its drawing, a name of its own and a dye`, r.n === 110 && !r.art.length && r.ids && r.colours);
  check(`every theme can bring all the points ${r.best.filter(Boolean).join(', ')}`, r.best.length === 23 && r.best.every((x) => !x) && r.words);
  check('an empty board brings nothing', r.empty.every(Boolean));
  check(`clothes picked blindly bring about ${Math.round(r.blind)} of 115`, r.blind > 25 && r.blind < 65);
  check('the board holds sixteen things', r.full && r.fullAt === 16);
  check('a seed names the same three themes for everybody, one colour theme at most', r.same && r.one && r.max);
  check('nonsense from the store is left out', r.nonsense);

  await shot(p, 'start');
  await p.click('[name=fs-new]');
  check('a show opens with its first theme, and the clock stands', (await attr(p, 'fashion')) === 'card' && (await attr(p, 'round')) === '1' && (await attr(p, 'left')) === '180');
  await p.evaluate(() => { const s = window.__fashion.st.current.show; s.themes = [8, 1, 22]; window.__fashion.draw(); });
  await p.click('[name=fs-open]');
  check('an empty board is not handed in', await p.click('[name=fs-done]').then(async () => (await attr(p, 'fashion')) === 'dress' && /empty/.test(await p.textContent('[data-fsnote]'))));
  await p.click('[name=fs-w-blouse]'); await wear(p, 'skirts', 'tutu');
  check('two pieces lie on the board', (await items(p)).map((i) => i.k).join() === 'blouse,tutu');
  await p.click('[name=fs-w-maxi]');
  check('another skirt takes the place of the first', (await items(p)).map((i) => i.k).join() === 'blouse,maxi');
  await wear(p, 'dresses', 'sundress');
  check('a dress stands for top and skirt', (await items(p)).map((i) => i.k).join() === 'sundress');
  await p.click('[name=fs-undo]');
  check('Undo brings them back', (await items(p)).map((i) => i.k).join() === 'blouse,maxi');
  await p.click('[name=fs-redo]'); check('and Redo the dress', (await items(p)).map((i) => i.k).join() === 'sundress');
  const [x, y] = await middle(p, 'sundress'), was = (await items(p))[0];
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 20, y + 10); await p.mouse.move(x + 50, y + 20); await p.mouse.up();
  const now = (await items(p))[0]; check('it is dragged', now.x > was.x + 20 && now.y > was.y + 5);
  await p.mouse.click(x + 50, y + 20);
  check('a press on the chosen piece opens its dyes', (await p.getAttribute('.fsgrid', 'data-panel')) === 'dye');
  await p.click('[name=fs-c-mint]'); await p.click('[name=fs-p-2]'); await p.click('[name=fs-more]'); await p.click('[name=fs-turn]'); await p.click('[name=fs-flip]');
  const dyed = (await items(p))[0]; check('dye, pattern, size, turn and mirror', dyed.c === 14 && dyed.p === 2 && dyed.s > 1 && dyed.r === 15 && dyed.f);
  await p.click('.fsboard', { position: { x: 5, y: 5 } }).catch(() => {});
  await p.mouse.click(x + 50, y + 20); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('r');
  const keyed = (await items(p))[0]; check('the keys move and turn it', keyed.x < dyed.x && keyed.r === 30);
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); check('Ctrl+Z takes two steps back', (await items(p))[0].x === dyed.x);
  for (const [c, i] of [['coats', 'cardigan'], ['shoes', 'ballet'], ['bags', 'heartbag'], ['jewels', 'pearls'], ['extras', 'bow'], ['hair', 'waves'], ['beauty', 'perfume']]) await wear(p, c, i);
  await p.click('[name=fs-cat-boards]'); await p.click('[name=fs-board-blush]'); await p.click('[name=fs-cat-extras]');
  await shot(p, 'dress');
  const l0 = Number(await attr(p, 'left')); await p.waitForTimeout(1600); check('the clock runs', Number(await attr(p, 'left')) < l0 && l0 < 180);
  await p.click('[name=fs-cat-jewels]'); await p.click('[name=fs-w-pearls]'); check('a second press takes a piece off', !(await items(p)).some((i) => i.k === 'pearls')); await p.click('[name=fs-w-pearls]');
  // A show goes on after the page was closed.
  await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('.fashion [name=fs-goon]'); await p.click('[name=fs-goon]');
  check('a show that was begun goes on where it was', (await attr(p, 'fashion')) === 'dress' && (await items(p)).length === 8 && Number(await attr(p, 'left')) < 180);
  await p.click('[name=fs-done]');
  const one = Number(await p.getAttribute('.fsjudged .fsbig', 'data-sum')); await p.waitForTimeout(1000);
  check(`the jury likes it: ${one}`, (await attr(p, 'fashion')) === 'judged' && one >= 90 && (await p.locator('.fssheet li').count()) >= 1);
  await shot(p, 'jury'); await p.click('[name=fs-keep]'); check('an outfit is kept once', await p.isDisabled('[name=fs-keep]'));
  await p.click('[name=fs-next]'); await p.click('[name=fs-open]'); await wear(p, 'tops', 'tank'); await wear(p, 'pants', 'shorts');
  await p.evaluate(() => { window.__fashion.st.current.show.left = 1; });
  await p.waitForSelector('.fashion[data-fashion=judged]'); const two = Number(await p.getAttribute('.fsjudged .fsbig', 'data-sum'));
  check(`time is up: beach clothes in the snow bring ${two}, with a word why`, two < 40 && /not for this theme/.test(await p.textContent('.fssheet ul')));
  await p.click('[name=fs-next]'); await p.click('[name=fs-open]'); await p.click('[name=fs-w-tee]'); await p.click('[name=fs-done]'); const three = Number(await p.getAttribute('.fsjudged .fsbig', 'data-sum')); await p.click('[name=fs-next]');
  check('the show ends with the three outfits and their sum', (await attr(p, 'fashion')) === 'final' && Number(await p.getAttribute('.fsfinal .fsbig', 'data-sum')) === one + two + three && (await p.locator('.fshung figure').count()) === 3 && (await p.evaluate(() => globalThis.__capetownSfx.includes('win'))));
  await shot(p, 'result');
  // With a server that answers, a best result brings the invitation to the hall of fame.
  const inv = await p.waitForSelector('.fameinvite button[name=fame-invite-close]', { timeout: 2500 }).catch(() => null); if (inv) await inv.click();
  await p.click('[name=fs-home]'); check('the best show is remembered', Number(await p.getAttribute('[data-best]', 'data-best')) === one + two + three && !(await p.$('[name=fs-goon]')));
  check('an outfit that comes from another device while the game is open stays, and one taken out does not return', await p.evaluate(async () => {
    const { secureGet, secureSet } = await import('/src/lib/storage.ts'), m = await import('/src/lib/games/fashion.ts');
    const now = await secureGet('fashion'), open = structuredClone(now), extra = { ...now.book[0], name: 'From afar', at: 77 };
    await secureSet('fashion', { ...now, book: [...now.book, extra] }); await m.saveFashion(open);
    const joined = (await m.loadFashion()).book.some((b) => b.at === 77);
    const later = structuredClone(await secureGet('fashion')); later.book = later.book.filter((b) => b.at !== 77); later.gone = [77]; await m.saveFashion(later);
    const left = (await m.loadFashion()).book; await secureSet('fashion', now);
    return joined && !left.some((b) => b.at === 77) && left.length === now.book.length;
  }));
  await p.click('[name=fs-book]'); await p.click('[name=fs-page-0]'); await p.click('[name=fs-drop]');
  await p.evaluate(() => { const f = window.__fashion, s = f.st.current; window.__book = s.book; s.book = [{ ...s.book[0], name: 'From afar', at: s.book[0].at + 5 }, ...s.book]; f.draw(); });
  await p.click('[name=fs-yes]');
  check('Take out takes the chosen outfit, also when others came in meanwhile', await p.evaluate(() => { const s = window.__fashion.st.current, was = window.__book; return s.book[0].name === 'From afar' && s.book.length === was.length && !s.book.some((b) => b.at === was[0].at) && s.gone[0] === was[0].at; }));
  await p.waitForTimeout(200); await p.evaluate(() => { const f = window.__fashion; f.st.current.book = window.__book; f.st.current.gone = []; f.draw(); });
  await p.click('[name=fs-home]');
  await p.click('[name=fs-book]'); await p.click('[name=fs-page-0]'); await p.click('[name=fs-again]'); check('a kept outfit is worn again, with no clock', (await attr(p, 'fashion')) === 'free' && (await items(p)).length === 8 && !(await p.$('[data-clock]')));
  await p.click('[name=fs-picture]'); await p.waitForTimeout(300); check('with no account the picture asks for the sign-in', /account/i.test(await p.evaluate(() => [...document.querySelectorAll('[role=dialog], .modal')].at(-1)?.textContent ?? '')) && (await p.locator('.modal').count()) > 1);
  const png = await p.evaluate(async () => { const { isGuest } = await import('/src/lib/guest.ts'); const s = document.querySelector('.fsboard').cloneNode(true); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', 400); s.setAttribute('height', 480); const im = new Image(); im.src = globalThis.URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(s)], { type: 'image/svg+xml' })); await im.decode(); const c = document.createElement('canvas'); c.width = 400; c.height = 480; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, 400, 480).data, seen = new Set(); for (let i = 0; i < d.length; i += 400) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return isGuest() && seen.size; });
  check(`the board can be drawn as a picture (${png} colours)`, png > 20);
  await p.close();

  for (const [name, width, height] of [['phone', 390, 844], ['small phone', 360, 600], ['phone on its side', 844, 390]]) {
    const q = await mk({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await q.tap('[name=fs-new]'); await q.tap('[name=fs-open]'); await q.tap('[name=fs-w-tee]'); await q.tap('[name=fs-cat-skirts]'); await q.tap('[name=fs-w-pleat]');
    check(`${name}: board, wardrobe and Done are all on the screen`, await q.evaluate(() => { const f = (s) => document.querySelector(s).getBoundingClientRect(), a = f('.fashion [name=fs-done]'), g = f('.fsboard'), w = f('.fsgrid'), body = document.querySelector('.fashion .body'); return a.bottom <= innerHeight + 1 && g.width >= 140 && g.bottom <= innerHeight + 1 && w.height >= 90 && w.width >= 200 && body.scrollWidth <= body.clientWidth && body.scrollHeight <= body.clientHeight + 1; }));
    if (name === 'phone') {
      const [cx, cy] = await middle(q, 'tee'), cdp = await q.context().newCDPSession(q), t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
      await t('touchStart', [[cx - 10, cy]]); await t('touchStart', [[cx - 10, cy], [cx + 10, cy]]); await t('touchMove', [[cx - 14, cy - 8], [cx + 14, cy + 8]]); await t('touchMove', [[cx - 16, cy - 10], [cx + 16, cy + 10]]); await t('touchEnd', []); await q.waitForTimeout(100);
      const i = (await items(q))[0]; check(`two fingers size and turn (${i.s.toFixed(2)}, ${Math.round(i.r)})`, i.s > 1.3 && i.r > 15);
      await shot(q, 'phone');
    }
    await q.tap('[name=fs-done]'); await q.waitForTimeout(700);
    check(`${name}: the way on from the jury is on the screen`, await q.evaluate(() => { const a = document.querySelector('[name=fs-next]').getBoundingClientRect(); return a.bottom <= innerHeight + 1 && a.top > 0; }));
    if (name !== 'small phone') await shot(q, name === 'phone' ? 'phone-jury' : 'phone-side-jury');
    await q.close();
  }
} catch (e) { console.log('STOPPED', e.message); ok = false; }
check('no errors in the browser', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
await b.close();
console.log(ok ? 'FASHION OK' : 'FASHION FAILED');
process.exit(ok ? 0 : 1);
