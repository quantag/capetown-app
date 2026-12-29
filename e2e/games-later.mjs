// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Games are downloaded when they are opened, not with the app (ui/gameWindows.tsx): nothing of a game comes at the
// start or with the list of games, opening one brings that one, and a download that fails says so and can be tried again.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const GAMES = ['Doubles', 'Mines', 'Bricks', 'Sudoku', 'Maze', 'Blocks', 'Claim', 'SkyGuard', 'Fives', 'Solitaire', 'Python', 'Rooftops', 'Cellars', 'Crates', 'Salvo', 'Buggies', 'Rotors', 'Pit', 'Coconuts', 'HomeGuard', 'Hanoi', 'Ahoy', 'Bomber', 'Volley', 'Kingdoms', 'Empires', 'Preferans', 'Trains', 'Builder', 'Pizza', 'Penguins', 'Fashion'];
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
try {
  const p = await (await b.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  const got = new Set();
  p.on('request', (r) => { const m = /\/src\/ui\/(\w+)\.tsx/.exec(r.url()); if (m && GAMES.includes(m[1])) got.add(m[1]); if (/\/src\/lib\/(ahoy|bomber|volley|race)Session\.ts/.test(r.url())) got.add('session'); });
  await p.goto(URL); await p.fill('input[type=email]', `gl${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]'));
  await p.waitForSelector('button[name=app-mines]'); await p.waitForTimeout(1500);
  check(`no game is downloaded with the app or the list (${[...got].join() || 'none'})`, got.size === 0);
  await p.click('button[name=app-mines]'); await p.waitForSelector('.mines .mfc');
  check(`opening Mines brings only Mines (${[...got].join()})`, [...got].join() === 'Mines');
  await p.click('.mines button[aria-label="Close"]');

  // A slow download shows a notice that can be put away.
  let free; const held = new Promise((r) => { free = r; });
  await p.route(/\/src\/ui\/Sudoku\.tsx/, async (r) => { await held; await r.continue(); });
  await p.click('button[name=app-sudoku]'); await p.waitForSelector('[data-gameload=loading]');
  await p.keyboard.press('Escape');
  check('Escape puts the notice of a slow download away', !(await p.$('[data-gameload]')));
  await p.click('button[name=app-sudoku]'); await p.waitForSelector('[data-gameload=loading]'); free();
  await p.waitForSelector('.gamemodal.sudoku');
  check('the game takes the place of the notice', !(await p.$('[data-gameload]')));
  await p.click('.sudoku button[aria-label="Close"]');

  // No connection: the notice, then a second try.
  await p.route(/\/src\/ui\/Bricks\.tsx/, (r) => r.abort('internetdisconnected'));
  await p.click('button[name=app-bricks]'); await p.waitForSelector('[data-gameload=failed]');
  check('a failed download offers another try', await p.isVisible('button[name=game-retry]') && !(await p.$('button[name=game-reload]')));
  await p.click('button[name=game-retry]'); await p.waitForSelector('button[name=game-reload]');
  check('after the second failure a reload is offered too', await p.isVisible('button[name=game-retry]'));
  await p.unroute(/\/src\/ui\/Bricks\.tsx/);
  await p.click('button[name=game-retry]'); await p.waitForSelector('.gamemodal.bricks');
  check('the game opens once the connection is back', !(await p.$('[data-gameload]')));
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
