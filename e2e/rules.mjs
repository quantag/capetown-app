// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The rules of a game on a paper scroll: shown before the first game on this device, once per game, and the game
// starts only when the scroll is put away. Both on the public games pages and inside a chat of the messenger.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/rules';
const IDS = ['doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'rooftops', 'cellars', 'crates', 'salvo', 'buggies', 'rotors', 'pit', 'ahoy', 'coconuts', 'bomber', 'hanoi', 'volley', 'homeguard', 'kingdoms', 'empires', 'preferans', 'trains', 'builder', 'pizza', 'penguins', 'fashion', 'chess', 'checkers', 'reversi'];
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const GAME = '.gamemodal:not(.gamedialog)';
try {
  // The three screens side by side: together they take a third of the time.
  await Promise.all([['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }], ['sideways', { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }]].map(async ([name, options]) => {
    const ctx = await b.newContext(options);
    // The other tests meet no scroll on the development server; this one asks for it (ui/Rules.tsx).
    await ctx.addInitScript(() => { window.__rules = true; });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${URL}/games/`);
    await p.waitForSelector('a.gplay[data-game]');
    let all = true;
    const bad = (id, what) => { all = false; console.log(id, what); };
    for (const id of IDS) {
      await p.click(`a.gplay[data-game=${id}]`); await p.locator(`[data-try=${id}]`).first().click();
      await p.waitForSelector(`[data-rules=${id}]`);
      if (await p.$(GAME)) bad(id, 'the game is open behind its rules');
      await p.waitForTimeout(480);
      const v = await p.evaluate(() => {
        const s = document.querySelector('.rscroll'), r = s.getBoundingClientRect(), t = s.querySelector('.rpaper');
        return { fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, scrolls: t.scrollHeight > t.clientHeight + 1, wide: t.scrollWidth > t.clientWidth, lines: [...s.querySelectorAll('dd')].map((d) => d.textContent), focus: document.activeElement?.getAttribute('name') };
      });
      if (!v.fits || v.wide) bad(id, 'does not fit');
      if (v.scrolls && name !== 'sideways') bad(id, 'has to be scrolled');
      if (v.lines.length !== 3 || v.lines.some((l) => !l || l.length > 90)) bad(id, 'is not three short lines');
      if (v.focus !== 'rules-ok') bad(id, 'Play has no focus');
      if (name !== 'desktop' && /arrow key|mouse|right-click|W A S D|Space/i.test(v.lines[1])) bad(id, 'speaks of keys on a phone');
      if (['blocks', 'chess', 'ahoy'].includes(id)) await p.screenshot({ path: `${SHOTS}/${id}-${name}.png` }).catch(() => {});
      await p.click('button[name=rules-ok]');
      await p.waitForSelector(GAME);
      if (await p.$('[data-rules]')) bad(id, 'the scroll stays');
      await p.click(`${GAME} button[aria-label="Close"]`);
      await p.waitForSelector(GAME, { state: 'detached' });
      await p.locator(`[data-try=${id}]`).first().click();
      await p.waitForSelector(GAME);
      if (await p.$('[data-rules]')) bad(id, 'tells the rules a second time');
      await p.click(`${GAME} button[aria-label="Close"]`);
      await p.waitForSelector(GAME, { state: 'detached' });
      await p.goBack(); await p.waitForSelector(`a.gplay[data-game=${id}]`);
    }
    check(`${name}: every game tells its rules once, before it starts`, all);
    await p.goto('about:blank'); await p.goto(`${URL}/games/maze/#play`);
    await p.waitForSelector(GAME);
    check(`${name}: not again after a reload`, !(await p.$('[data-rules]')));
    await ctx.close();
  }));
  const ctx = await b.newContext();
  await ctx.addInitScript(() => { window.__rules = true; });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('about:blank'); await p.goto(`${URL}/games/blocks/#play`);
  await p.waitForSelector('[data-rules=blocks]');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.gamemodal.blocks');
  check('Enter puts the scroll away, and does not press anything in the game', (await p.getAttribute('.gamemodal.blocks', 'data-blocks')) === 'paused');
  await p.goto('about:blank'); await p.goto(`${URL}/games/maze/#play`);
  await p.waitForSelector('[data-rules=maze]');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.gamemodal.maze');
  check('Escape goes on to the game', true);
  await ctx.close();

  // In a chat: a board game and a challenge. The challenge's clock must not run while the rules are read.
  const s = Date.now();
  const mk = async (name) => { const c = await b.newContext({ viewport: { width: 1000, height: 820 } }); await c.addInitScript(() => { window.__rules = true; }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
  const [A, B] = await Promise.all(['rua', 'rub'].map(mk));
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `rub${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `rub${s}`);
  await A.fill('.composer textarea', 'a game?'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'yes'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');
  const conv = await A.evaluate(() => [...globalThis.capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.saved && c.userIds.length === 2)?.id);
  await A.evaluate((c) => globalThis.capetown.startGame(c, 'chess', 'me'), conv);
  await A.click('.card2.game button[name=gameopen]');
  await A.waitForSelector('[data-rules=chess]');
  await A.waitForTimeout(480);
  await A.screenshot({ path: `${SHOTS}/chat-chess.png` }).catch(() => {});
  check('chat: the board waits for the rules', !(await A.$('.board')));
  await A.click('button[name=rules-ok]');
  await A.waitForSelector('.board');
  await A.click('.gamemodal button[aria-label="Close"]');
  await A.evaluate((c) => globalThis.capetown.startDuel(c, 'sudoku', 'easy'), conv);
  await A.click('.card2.duel button[name=duelplay]');
  await A.waitForSelector('[data-rules=sudoku]');
  await A.waitForTimeout(2500);
  await A.click('button[name=rules-ok]');
  await A.waitForSelector('.gamemodal.sudoku [data-time]');
  const time = await A.textContent('.gamemodal.sudoku [data-time]');
  check(`chat: the clock of a challenge starts after the rules (${time})`, /^0?0:0[01]$/.test(time.trim()));
} catch (e) { console.log('FAIL', e.message); ok = false; }
await b.close();
console.log('errors:', errors);
console.log(ok && !errors.length ? 'OK' : 'FAIL');
process.exit(ok && !errors.length ? 0 : 1);
