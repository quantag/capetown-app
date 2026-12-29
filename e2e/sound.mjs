// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The sounds of the games (lib/gameSound.ts): every game window has the speaker button, playing makes sounds, the
// button turns them off for all games and the choice is kept on the device.
// Runs on the public games pages, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const ALL = ['doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'rooftops', 'cellars', 'crates', 'salvo', 'buggies', 'rotors', 'pit', 'ahoy', 'coconuts', 'bomber', 'hanoi', 'volley', 'homeguard', 'kingdoms', 'empires', 'preferans', 'trains', 'builder', 'pizza', 'penguins', 'fashion', 'chess', 'checkers', 'reversi'];
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  // Counts what is really handed to the audio output: a sound that is only written down in the list is not enough.
  await ctx.addInitScript(() => {
    // The music has a test of its own (music.mjs), and would be counted here.
    try { localStorage.setItem('capetown.gamemusic', 'off'); } catch { /* the blank page between two games has no storage */ }
    window.__notes = 0;
    for (const k of ['createOscillator', 'createBufferSource']) {
      const f = AudioContext.prototype[k];
      AudioContext.prototype[k] = function (...a) { window.__notes++; return f.apply(this, a); };
    }
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  // Opening every game within seconds meets the server's limit on reading and adding plays, as it should.
  const busy = (m) => m.text().includes('status of 429') && /\/(plays|visit)(\?|$)/.test(m.location().url);
  p.on('console', (m) => { if (m.type() === 'error' && !busy(m)) errors.push(`${m.text()} ${m.location().url}`); });
  const heard = () => p.evaluate(() => [...globalThis.__capetownSfx]);
  const since = async (n) => (await heard()).slice(n);
  const open = async (id) => { await p.goto('about:blank'); await p.goto(`${URL}/games/${id}/#play`); await p.waitForSelector(`.gamemodal button[name=game-sound]`); };

  // Every game window has the button, and the sounds are on at first.
  let all = true;
  for (const id of ALL) {
    await open(id);
    if ((await p.getAttribute('.gamemodal button[name=game-sound]', 'aria-label')) !== 'Sound on') { all = false; console.log('no sound button:', id); }
  }
  check('seventeen games have the sound button, on at first', all);

  // Doubles: every move that slides makes a sound.
  await open('doubles');
  await p.waitForSelector('.dbltile[data-p]');
  let n = (await heard()).length;
  for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) { await p.keyboard.press(k); await p.waitForTimeout(120); }
  let got = await since(n);
  check('Numbers: moves are heard', got.length >= 2 && got.every((x) => ['slide', 'join', 'over', 'win'].includes(x)));
  await p.waitForTimeout(300);
  check('the sounds reach the audio output', (await p.evaluate(() => window.__notes)) > 0);

  // Chess at one device: a move, a check that ends the game, a move taken back.
  await open('chess');
  await p.waitForSelector('[data-gameboard=chess]');
  if ((await p.getAttribute('[data-gameboard=chess]', 'data-moves')) !== '0') { await p.click('button[name=lb-new]'); await p.waitForSelector('[data-gameboard=chess][data-moves="0"]'); }
  const sq = (t) => (8 - Number(t[1])) * 8 + 'abcdefgh'.indexOf(t[0]);
  const move = async (from, to) => { await p.click(`.board [data-sq="${sq(from)}"]`); await p.click(`.board [data-sq="${sq(to)}"]`); await p.waitForTimeout(80); };
  n = (await heard()).length;
  await move('e2', 'e4'); await move('d7', 'd5'); await move('e4', 'd5');
  got = await since(n);
  check('Chess: every move scrapes over the board; a move and a capture land with different sounds', got.join(' ') === 'chalk place chalk place chalk take');
  await p.click('button[name=lb-undo]'); await p.waitForTimeout(80);
  check('Chess: a move taken back is heard', (await since(n)).at(-1) === 'undo');
  await p.click('button[name=lb-new]'); await p.waitForSelector('[data-gameboard=chess][data-moves="0"]');
  n = (await heard()).length;
  await move('f2', 'f3'); await move('e7', 'e5'); await move('g2', 'g4'); await move('d8', 'h4');
  await p.waitForSelector('[data-gameboard=chess][data-turn=over]');
  check('Chess: the end of the game is heard', (await since(n)).at(-1) === 'win');
  await p.click('button[name=lb-new]');

  // Reversi turns discs.
  await open('reversi');
  await p.waitForSelector('[data-gameboard=reversi]');
  if ((await p.getAttribute('[data-gameboard=reversi]', 'data-moves')) !== '0') await p.click('button[name=lb-new]');
  await p.waitForTimeout(80);
  n = (await heard()).length;
  await p.click('.board .sq.target'); await p.waitForTimeout(80);
  check('Reversi: turned discs are heard', (await since(n)).join(' ') === 'flip');

  // Mines: opening a cell.
  await open('mines');
  await p.waitForSelector('.mfboard [data-i]');
  n = (await heard()).length;
  await p.click('.mfboard [data-i="0"]'); await p.waitForTimeout(80);
  check('Mines: opening a cell is heard', ['tap', 'win', 'boom'].includes((await since(n))[0]));

  // Bricks, a game that runs by itself: the launch, then the ball against walls, bricks and the bar.
  await open('bricks');
  await p.waitForSelector('.gamemodal.bricks canvas');
  await p.waitForTimeout(300);
  n = (await heard()).length;
  await p.focus('.gamemodal.bricks canvas');
  await p.keyboard.press('Space');
  await p.waitForFunction((k) => globalThis.__capetownSfx.slice(k).some((x) => x === 'wall' || x === 'brick'), n, { timeout: 15000 }).catch(() => {});
  got = await since(n);
  check('Bricks: the launch and the ball are heard', got[0] === 'start' && got.some((x) => x === 'wall' || x === 'brick'));

  // Off: the button turns the sounds off, nothing is heard, in other games too, and the choice is kept.
  await p.click('.gamemodal button[name=game-sound]');
  check('the button says the sounds are off', (await p.getAttribute('.gamemodal button[name=game-sound]', 'aria-label')) === 'Sound off' && (await p.getAttribute('.gamemodal button[name=game-sound]', 'aria-pressed')) === 'false');
  await open('doubles');
  await p.waitForSelector('.dbltile[data-p]');
  check('off is kept over a reload and holds for the other games', (await p.getAttribute('.gamemodal button[name=game-sound]', 'aria-label')) === 'Sound off');
  const notes = await p.evaluate(() => window.__notes);
  for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) { await p.keyboard.press(k); await p.waitForTimeout(120); }
  check('off: nothing is heard', (await heard()).length === 0 && (await p.evaluate(() => window.__notes)) === notes);
  // On again: the button itself answers with a sound.
  await p.click('.gamemodal button[name=game-sound]');
  check('on again, with a sound as the answer', (await p.getAttribute('.gamemodal button[name=game-sound]', 'aria-label')) === 'Sound on' && (await heard()).join(' ') === 'score');
  // The audio goes to sleep a moment after the last sound, so nothing is held open while the games are quiet.
  await p.waitForTimeout(3200);
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(400);
  check('a sound after a quiet while is played too', (await p.evaluate(() => window.__notes)) > notes);
  await ctx.close();
} finally {
  await b.close();
}
check('no errors on the pages', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5));
console.log(ok ? 'SOUND OK' : 'SOUND FAILED');
process.exit(ok ? 0 : 1);
