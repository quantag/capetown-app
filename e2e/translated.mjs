// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The page under the browser's own translation (lib/translated.ts). Players on Android had Preferans go blank: the
// translation puts a <font> in the place of every text, and React then cannot remove what it wrote. Headless Chromium
// has no translation, so the test does to the page what it does, and plays Preferans on a phone, deal after deal.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const DEALS = Number(process.env.DEALS ?? 2);
const b = await chromium.launch(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };

/** Like the browser: every text goes out of the page, a <font> in a <font> with other words comes in; new text too. */
const translate = () => {
  const out = [];
  const go = (n) => {
    if (n.nodeType === 3) {
      if (!n.data.trim() || n.data.startsWith('~') || !n.parentElement || n.parentElement.closest('font,script,style,svg')) return;
      const f = document.createElement('font'), g = document.createElement('font');
      g.textContent = `~${n.data}`; f.append(g); n.replaceWith(f); out.push({ n, f, was: n.data });
    } else if (n.nodeType === 1 && !(n instanceof SVGElement)) for (const k of [...n.childNodes]) go(k);
  };
  go(document.body);
  new MutationObserver((l) => { for (const m of l) { if (m.type === 'characterData') go(m.target); else for (const n of m.addedNodes) if (n.isConnected) go(n); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
  /** Words that the page has changed since, while the old ones are still on the screen. */
  window.__stale = () => out.filter((x) => x.f.isConnected && !x.n.parentNode && x.n.data !== x.was).map((x) => `${x.was} / ${x.n.data}`);
  window.__count = () => out.length;
};

try {
  const p = await (await b.newContext({ ...devices['Pixel 7'], locale: 'ru-RU' })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${URL}/games/preferans/#play`); await p.waitForSelector('.preferans [name=prf-size-20]');
  await p.evaluate(translate);
  await p.tap('[name=prf-size-20]'); await p.waitForSelector('.preferans[data-deal="1"]');
  const state = () => p.evaluate(() => { const e = document.querySelector('.preferans'); return e && { phase: e.dataset.preferans, mine: e.dataset.mine, no: Number(e.dataset.deal), stale: window.__stale() }; });
  let deals = 0, lost = false; const stale = new Set(), end = Date.now() + 90000 * DEALS;
  while (deals < DEALS && Date.now() < end) {
    const s = await state(); if (!s) { lost = true; break; }
    for (const x of s.stale) stale.add(x);
    if (s.phase === 'done' && await p.$('[data-paper=deal]')) {
      deals++; await p.tap('[name=prf-next]'); await p.waitForSelector(`.preferans[data-deal="${s.no + 1}"]`, { timeout: 5000 });
    } else if (s.mine === 'true') await p.evaluate(() => {
      const all = (q) => [...document.querySelectorAll(`.preferans ${q}`)], any = (a) => a[Math.floor(Math.random() * a.length)], drop = document.querySelector('[name=prf-drop]');
      if (drop) { (drop.disabled ? all('.prfmine .prfcard:not(.on)')[0] : drop).click(); return; }
      const box = all('.prfbox button:enabled');
      (box.length ? (Math.random() < 0.5 ? box[0] : any(box)) : any(all('.turn button.prfcard:not(.off)')))?.click();
    });
    await p.waitForTimeout(60);
  }
  check(`${DEALS} deals of Preferans on a translated page, and on to the next`, deals === DEALS && !lost);
  check('the page was translated all the way', await p.evaluate(() => window.__count() > 100 && document.querySelector('[data-prfstatus]') !== null && !!document.querySelector('.preferans font')));
  check('no old words stay on the screen', !stale.size); if (stale.size) console.log([...stale].slice(0, 10));
  // New match, the sheet and the way out.
  await p.tap('[name=prf-new]'); await p.tap('[name=prf-new-yes]'); await p.tap('[name=prf-size-6]'); await p.waitForSelector('.preferans[data-size="6"][data-deal="1"]');
  await p.tap('[name=prf-paper]'); await p.waitForSelector('[data-paper=look]'); await p.tap('[name=prf-paper-close]');
  check('a new match of another length starts', !!(await p.$('.preferans[data-size="6"]')));

  // Words wrapped together with a sign between them: React takes the sign away, and changes the words after it.
  const r = await p.evaluate(async () => {
    const box = document.body.appendChild(document.createElement('div')), a = document.createTextNode('one '), i = document.createElement('i'), c = document.createTextNode(' two');
    box.append(a, i, c); const f = document.createElement('font'); box.replaceChildren(f); f.append('~all', i);
    await new Promise((q) => setTimeout(q)); box.insertBefore(document.createElement('u'), i); box.removeChild(i); c.data = ' three';
    await new Promise((q) => setTimeout(q)); const text = box.textContent.replaceAll('~', ''); box.removeChild(c); box.remove();
    return { text, left: !!i.parentNode };
  });
  check('words and signs wrapped together come apart again', r.text === 'one  three' && !r.left); if (r.text !== 'one  three') console.log(r);
  // What the page itself took away stays away: a word shown for a moment, such as a password, beside translated words.
  const gone = await p.evaluate(async () => {
    const box = document.body.appendChild(document.createElement('div')), a = document.createTextNode('Show'), secret = document.createTextNode('~SECRET1'), tick = () => new Promise((q) => setTimeout(q));
    box.append(a, secret); await tick(); const was = !!box.querySelector('font');
    box.removeChild(secret); await tick(); a.data = 'Hide'; await tick();
    const font = box.querySelector('font'), other = document.createElement('font'); other.textContent = '~autre'; font.replaceWith(other); await tick(); a.data = 'Copy'; await tick();
    const text = box.textContent.replaceAll('~', ''); box.remove(); return { was, text };
  });
  check('words that the page took away do not come back', gone.was && gone.text === 'Copy'); if (gone.text !== 'Copy') console.log(gone);
  check('no page errors', !errors.length); if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED', e, errors); ok = false; }
await b.close();
console.log(ok ? 'TRANSLATED OK' : 'TRANSLATED FAILED');
process.exit(ok ? 0 : 1);
