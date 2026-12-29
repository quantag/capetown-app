// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A browser that translates the page sends its words to the browser's maker. With an account only our own words may
// go there: games played alone, the list of apps and a few tools. This test translates as a browser does, asks of
// each text whether it may (translate="no" and "yes", the nearest one counts), and keeps what would have been sent.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch(), errors = [], s = Date.now();
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };

const translator = () => {
  window.__sent = [];
  const may = (e) => { const n = e.closest('[translate]'); return !n || n.getAttribute('translate') !== 'no'; };
  const go = (n) => {
    if (n.nodeType === 3) {
      const e = n.parentElement; if (!n.data.trim() || !e || e.closest('font,script,style,svg') || !may(e)) return;
      window.__sent.push(n.data);
      const f = document.createElement('font'), g = document.createElement('font'); g.textContent = `~${n.data}`; f.append(g); n.replaceWith(f);
    } else if (n.nodeType === 1 && !(n instanceof SVGElement)) for (const k of [...n.childNodes]) go(k);
  };
  document.addEventListener('DOMContentLoaded', () => {
    go(document.body);
    new MutationObserver((l) => { for (const m of l) { if (m.type === 'characterData') go(m.target); else for (const n of m.addedNodes) if (n.isConnected) go(n); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
};
const mk = async (name, opts) => {
  const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(translator); await p.goto(URL); await p.fill('input[type=email]', `${name}@x.com`); await p.click('.devlogin button[type=submit], .devlogin button'); await p.waitForSelector('.welcome');
  await p.click('.welcome button.primary, .welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const sent = (p, w) => p.evaluate((w) => window.__sent.filter((x) => x.includes(w)), w);
try {
  const an = `anna${s}`, bo = `boris${s}`, SECRET = `violet harbour ${s}`;
  const A = await mk(an, { viewport: { width: 1100, height: 800 } }), B = await mk(bo, { viewport: { width: 390, height: 780 } });
  check('before the sign-in the page may be translated', (await sent(A, '')).length > 0);
  check('with an account the page is closed to translation', await A.evaluate(() => document.body.translate === false));
  const before = (await sent(A, '')).length;
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `${bo}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), bo);
  await A.fill('.composer textarea', SECRET); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector(`.bubble:has-text("${SECRET}")`);
  await A.waitForSelector(`.bubble:has-text("${SECRET}")`);
  // The menu of a message is drawn beside the app, into the page itself.
  await A.click(`.bubble:has-text("${SECRET}")`, { button: 'right' }); await A.waitForTimeout(300); await A.keyboard.press('Escape');
  check('nothing of the chats goes out', (await sent(A, '')).length === before); if ((await sent(A, '')).length !== before) console.log((await sent(A, '')).slice(before));

  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]'); await A.click('button[name=sub-all]'); await A.waitForSelector('button[name=app-mines]'); await A.waitForTimeout(200);
  check('the list of games is translated', (await sent(A, 'Clear the field, touch no mine')).length > 0);
  await A.click('button[name=app-mines]'); await A.waitForSelector('.mines .mfc'); await A.waitForTimeout(300);
  check('a game played alone is translated', await A.evaluate(() => !!document.querySelector('.gamemodal.mines font')));
  await A.click('.mines button[aria-label="Close"]');
  // A game with somebody shows a name, a talk and moves: it stays closed.
  await A.click('button[name=app-reversi]'); await A.click(`.picklist li:has-text("${bo}")`); await A.waitForSelector('.gamemodal .revcount'); await A.waitForTimeout(500);
  check('a game with somebody from the chats is not', await A.evaluate(() => !document.querySelector('.gamemodal font')));
  await A.click('.gamemodal button[aria-label="Close"]');
  check('no name and no message went out in all this', !(await sent(A, bo)).length && !(await sent(A, SECRET)).length && !(await sent(B, SECRET)).length && !(await sent(B, an)).length);

  const tool = async (folder, id) => { await A.goto(`${URL}/app`); await A.waitForSelector('.sidebar'); await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click(`button[name=folder-${folder}]`); await A.waitForSelector(`button[name=tool-${id}]`); await A.waitForTimeout(200); await A.evaluate(() => { window.__sent.length = 0; }); await A.click(`button[name=tool-${id}]`); await A.waitForSelector('.backdrop .modal'); await A.waitForTimeout(800); return (await sent(A, '')); };
  check('Tasks is not translated', !(await tool('productivity', 'tasks')).length);
  check('Weather, with the towns of the person, is not', !(await tool('life', 'weather')).length);
  check('the Tuner is', (await tool('music', 'tuner')).length > 0);

  // Documents of their own, in frames, do not take it over from the page.
  const own = await A.evaluate(async () => (await import('/src/lib/mail/clean.ts')).framed('x'));
  check('a mail in its frame is closed too', /<html translate="no">/.test(own));
  check('no page errors', !errors.length); if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED', e.message, errors); ok = false; }
await b.close();
console.log(ok ? 'TRANSLATED CHATS OK' : 'TRANSLATED CHATS FAILED');
process.exit(ok ? 0 : 1);
