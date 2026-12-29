// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Food. A meal typed in a line becomes diary entries with numbers from the table on the device; the
// balance of the day, the advice, the person's own details; an entry changed, its food changed, deleted; something
// the table does not have; the rough alcohol estimate with the country's limit and its warning; a dish named from a
// photo by the model in the page; a receipt read off a photo; other days; a phone. And that nothing of it goes to any server.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/food';
const API = process.env.API_URL ?? 'http://localhost:8080';
const BURGER = fileURLToPath(new URL('./fixtures/food-drawn.jpg', import.meta.url));
const MEAL = fileURLToPath(new URL('./fixtures/receipt-meal.jpg', import.meta.url)), SHOP = fileURLToPath(new URL('./fixtures/receipt-shop.jpg', import.meta.url));
/** A picture as a camera hands it over: with the date it was taken, "2026:12:28 10:28:00". */
const dated = (file, date) => {
  const jpg = readFileSync(file), t = Buffer.alloc(8 + 18 + 18 + 20);
  t.write('MM\0*', 0, 'latin1'); t.writeUInt32BE(8, 4);
  t.writeUInt16BE(1, 8); t.writeUInt16BE(0x8769, 10); t.writeUInt16BE(4, 12); t.writeUInt32BE(1, 14); t.writeUInt32BE(26, 18);
  t.writeUInt16BE(1, 26); t.writeUInt16BE(0x9003, 28); t.writeUInt16BE(2, 30); t.writeUInt32BE(20, 32); t.writeUInt32BE(44, 36); t.write(date, 44, 'latin1');
  const head = Buffer.from([0xff, 0xe1, 0, 0]); head.writeUInt16BE(2 + 6 + t.length, 2);
  return { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpg.subarray(0, 2), head, Buffer.from('Exif\0\0', 'latin1'), t, jpg.subarray(2)]) };
};
const errors = [], sent = [];
let opened;
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };

const b = await chromium.launch(), s = Date.now(), W = '.modal.food';
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, serviceWorkers: 'block', ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push({ url: r.url(), method: r.method(), body: r.postData() ?? '' }));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await tool(p, !!opts.isMobile);
  return p;
}
async function tool(p, mobile) {
  if (mobile) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-life]'); opened ??= sent.length; await p.click('button[name=tool-food]'); await p.waitForSelector(`${W}[data-food=ready]`);
}
const rows = (p, part) => p.$$eval(`${W} button[name=food-row][data-kind=${part === 'drinks' ? 'drink' : 'food'}] .fdtitle`, (l) => l.map((x) => x.textContent));
const kcal = (p) => p.$eval(`${W} [data-kcal]`, (x) => +x.dataset.kcal);
const add = async (p, text, count) => {
  const before = (await p.$$(`${W} button[name=food-row]`)).length;
  await p.fill('input[name=food-text]', text); await p.click('button[name=food-add]');
  await p.waitForFunction(([n]) => document.querySelectorAll('.modal.food button[name=food-row]').length >= n, [before + count]);
};
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.food'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });
const meter = (p, k) => p.$eval(`${W} [data-meter=${k}]`, (x) => ({ state: x.dataset.state, text: x.textContent }));

try {
  const A = await open({ viewport: { width: 1200, height: 1000 }, locale: 'en-US' }, `diary${s}@x.com`);
  check('an empty day', (await kcal(A)) === 0 && (await rows(A, 'food')).length === 0 && !(await A.$(`${W} .fdblood`)) && !(await A.$(`${W} .fdadvice`)));
  check('the numbers are an average adult\'s until one says who one is', /average adult/.test(await A.textContent(`${W} .fdhint`)) && /of about 2,000 kcal/.test(await A.textContent(`${W} .fdenergy`)));

  // A meal in one line
  await add(A, '2 eggs, toast with butter and a coffee', 4);
  check('a line becomes its foods and its drink', JSON.stringify([await rows(A, 'food'), await rows(A, 'drinks')]) === JSON.stringify([['Egg, whole, boiled or poached', 'Bread, white, toasted', 'Butter'], ['Coffee, brewed']]), JSON.stringify([await rows(A, 'food'), await rows(A, 'drinks')]));
  const first = await kcal(A);
  check('the energy is added up', first > 220 && first < 300, first);
  check('the field is empty again', (await A.inputValue('input[name=food-text]')) === '');
  check('protein and caffeine are counted', /^Protein1[3-9] g/.test((await meter(A, 'protein')).text) && /Caffeine8\d mg/.test((await meter(A, 'caffeine')).text), JSON.stringify([await meter(A, 'protein'), await meter(A, 'caffeine')]));

  // Who one is
  await A.click('button[name=food-me-hint]'); await A.click('button[name=me-m]'); await A.fill('input[name=me-kg]', '80'); await A.fill('input[name=me-cm]', '180'); await A.fill('input[name=me-born]', String(new Date().getFullYear() - 40));
  await A.fill('input[name=me-kg]', '8'); await A.click('button[name=me-save]');
  check('a weight that cannot be is not taken', /25 to 400/.test(await A.textContent('.fddialog .error')));
  await A.fill('input[name=me-kg]', '80'); await A.selectOption('select[name=me-country]', 'DE'); await A.click('button[name=me-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
  check('the day\'s energy is this person\'s now', /of about 2,380 kcal/.test(await A.textContent(`${W} .fdenergy`)) && !(await A.$(`${W} .fdhint`)), await A.textContent(`${W} .fdenergy`));

  // Changing an entry
  await A.click(`${W} button[name=food-row]:has-text("Egg, whole")`);
  check('the entry opens with its amount', (await A.inputValue('input[name=food-amount]')) === '100' && (await A.$eval('[data-entry-kcal]', (x) => +x.dataset.entryKcal)) === 143);
  await A.fill('input[name=food-amount]', '150');
  check('the numbers follow the amount', (await A.$eval('[data-entry-kcal]', (x) => +x.dataset.entryKcal)) === 215);
  await A.click('button[name=food-portion]:has-text("egg")');
  check('a usual amount by a press', (await A.inputValue('input[name=food-amount]')) === '50');
  await A.click('button[name=food-change]'); await A.fill('input[name=food-look]', 'fried egg'); await A.click('button[name=food-pick]:has-text("Egg, whole, fried")');
  await A.fill('input[name=food-amount]', '110'); await A.click('button[name=food-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
  check('another food in its place', (await rows(A, 'food')).includes('Egg, whole, fried') && !(await rows(A, 'food')).includes('Egg, whole, boiled or poached') && (await kcal(A)) > first + 30, await kcal(A));
  await A.click(`${W} button[name=food-row]:has-text("Butter")`); await A.fill('input[name=food-amount]', '0'); await A.click('button[name=food-save]');
  check('no amount is refused', /between 1 and/.test(await A.textContent('.fddialog .error')));
  await A.click('button[name=food-delete]'); await A.waitForSelector('.fddialog', { state: 'detached' });
  check('an entry is deleted', !(await rows(A, 'food')).includes('Butter'));

  // Other languages, and what the table does not have
  await add(A, 'борщ и 2 куска хлеба', 2);
  check('Russian is read', (await rows(A, 'food')).includes('Soup, borscht') && (await rows(A, 'food')).includes('Bread'));
  await A.fill('input[name=food-text]', 'kvass'); await A.click('button[name=food-add]'); await A.waitForSelector(`${W} .fdmiss`);
  check('what the table does not have is said', /no "kvass"/.test(await A.textContent(`${W} .fdmiss`)));
  await A.click('button[name=food-own]'); await A.click('button[name=own-drink]'); await A.fill('input[name=own-amount]', '500'); await A.fill('input[name=own-kcal]', '2700'); await A.click('button[name=own-save]');
  check('numbers that cannot be right are refused', /cannot be right/.test(await A.textContent('.fddialog .error')));
  await A.fill('input[name=own-kcal]', '27'); await A.fill('input[name=own-carbs]', '5'); await A.fill('input[name=own-sugar]', '5'); await A.click('button[name=own-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
  check('it is added with one\'s own numbers', (await rows(A, 'drinks')).includes('kvass') && /500 ml/.test(await A.textContent(`${W} button[name=food-row]:has-text("kvass")`)));
  await shot(A, 'day');

  await add(A, 'Capuchino', 1);
  check('a misspelled word finds its drink', (await rows(A, 'drinks')).includes('Coffee, Cappuccino'));
  await add(A, 'Big Morning Farmer', 1);
  check('an item of McDonald\'s by its name', (await rows(A, 'food')).includes("Big Morning Farmer (McDonald's)") && /194 g534/.test((await A.textContent(`${W} button[name=food-row]:has-text("Big Morning")`)).replace(/\s+(?=\d+$)/, '')));

  // Too much of something
  await add(A, '1.5 l cola, 100 g candy', 2);
  check('too much sugar is said in words', (await meter(A, 'sugar')).state === 'over' && /over/.test((await meter(A, 'sugar')).text) && /Too much sugar/.test(await A.textContent(`${W} .fdadvice li[data-about=sugar]`)), JSON.stringify(await meter(A, 'sugar')));
  await shot(A, 'advice');

  // Alcohol
  check('no alcohol, no estimate', !(await A.$(`${W} .fdblood`)));
  await add(A, '0.5 l beer', 1);
  await A.waitForSelector(`${W} .fdblood`);
  check('a drink just taken is not in the blood yet', +(await A.getAttribute(`${W} .fdblood`, 'data-bac')) < 0.05);
  // Two beers an hour ago
  await A.click(`${W} button[name=food-row]:has-text("Beer")`);
  check('a beer shows its strength', (await A.inputValue('input[name=food-vol]')) === '5');
  const ago = new Date(Date.now() - 3_600_000), hhmm = `${String(ago.getHours()).padStart(2, '0')}:${String(ago.getMinutes()).padStart(2, '0')}`, sameDay = ago.getDate() === new Date().getDate();
  if (sameDay) await A.fill('input[name=food-time]', hhmm);
  await A.fill('input[name=food-amount]', '1000'); await A.click('button[name=food-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
  if (sameDay) {
    await A.waitForFunction(() => +document.querySelector('.modal.food .fdblood').dataset.bac > 0.2);
    const bac = +(await A.getAttribute(`${W} .fdblood`, 'data-bac')), words = await A.textContent(`${W} .fdblood`);
    check('a litre of beer an hour ago', bac > 0.3 && bac < 0.75, bac);
    check('the limit of the country is named', /Limit for driving in Germany: 0\.50\u2030/.test(words), words);
    check('until when, by the careful course', /over that limit until about \d\d:\d\d/.test(words) && /in your blood until about \d\d:\d\d/.test(words), words);
    check('it never says that one may drive', /This is rough\. Do not drive anyway\./.test(words) && !/you (may|can) drive|safe to drive|allowed to drive/i.test(words));
    check('the course is drawn with the limit', (await A.$$(`${W} .fdcurve path`)).length === 2 && !!(await A.$(`${W} .fdcurve .fdlimit`)) && !!(await A.$(`${W} .fdcurve .fddot`)));
    await A.hover(`${W} .fdcurve svg`); check('the line tells its values under the pointer', /about \d\.\d\d\u2030, at most about/.test(await A.textContent(`${W} .fdtip`)));
    await A.click(`${W} button[name=food-row]:has-text("Beer")`); await A.fill('input[name=food-vol]', '8'); await A.click('button[name=food-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
    await A.waitForFunction((was) => +document.querySelector('.modal.food .fdblood').dataset.bac > was + 0.15, bac);
    check('a stronger beer counts for more', true);
    await A.locator(`${W} .fdblood`).scrollIntoViewIfNeeded(); await shot(A, 'alcohol');
    await A.click('button[name=food-country]'); await A.selectOption('select[name=me-country]', 'CZ'); await A.click('button[name=me-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
    check('another country, another limit', /Czechia: 0\.00\u2030/.test(await A.textContent(`${W} .fdblood`)) && (await A.getAttribute(`${W} .fdblood`, 'data-over')) === 'yes');
    await A.click('button[name=food-country]'); await A.selectOption('select[name=me-country]', 'DE'); await A.check('input[name=me-fresh]'); await A.click('button[name=me-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
    check('a new driver has the lower limit', /0\.00\u2030 for new drivers/.test(await A.textContent(`${W} .fdblood`)));
  } else console.log('(just after midnight: the hour before is yesterday, the alcohol checks are left out)');

  // A photo
  await A.locator(`${W} .body`).evaluate((x) => { x.scrollTop = 0; });
  const before = (await rows(A, 'food')).length;
  const photoFrom = sent.length;
  await A.setInputFiles('input[name=food-file]', BURGER);
  await A.waitForSelector('.fdphoto[data-photo=ready]', { timeout: 90_000 });
  const seen = await A.$$eval('.fdphoto button[name=food-seen]', (l) => l.map((x) => x.textContent));
  check('the model names dishes on a picture of a burger', seen.length > 0 && seen.some((x) => /burger/i.test(x)), seen.join(' | '));
  await shot(A, 'photo');
  const withFood = A.locator('.fdphoto button[name=food-seen]', { hasNotText: 'not in the table' }).first();
  if (await withFood.count()) {
    check('a photo with no date: one is asked', (await A.getAttribute('.fdwhen', 'data-when')) === 'asked' && (await A.inputValue('input[name=when-time]')) === '');
    await withFood.click(); check('and nothing is added without it', /Give the day and the time/.test(await A.textContent('.fdphoto .error')) && (await rows(A, 'food')).length === before);
    await A.click('button[name=when-now]'); await withFood.click(); await A.waitForSelector('input[name=food-amount]');
    check('the dish picked is an entry whose amount is asked', (await A.inputValue('input[name=food-amount]')) !== '' && (await rows(A, 'food')).length === before + 1);
    await A.click('button[name=food-save]'); await A.waitForSelector('.fddialog', { state: 'detached' });
  } else check('a guess leads to a food of the table', false, seen.join(' | '));
  // A receipt
  const lines = () => A.$$eval('.fdbill li', (l) => l.map((x) => `${x.dataset.on} ${x.querySelector('.fdtitle').textContent}: ${x.querySelector('.small').textContent}`));
  await A.setInputFiles('input[name=food-file]', MEAL); await A.waitForSelector('.fdbill', { timeout: 90_000 });
  const meal = await lines();
  check('a receipt of a meal is read, everything ticked', JSON.stringify(meal) === JSON.stringify(['yes 2 \u00d7 Cappuccino: Coffee, Cappuccino · 400 ml', 'yes Schnitzel: Chicken fillet, breaded · 120 g', 'yes Pommes: Potato, french fries · 110 g', 'yes Pils 0,5l: Beer · 500 ml', 'yes Apfelkuchen: Pie, apple · 150 g']), JSON.stringify(meal));
  await shot(A, 'receipt');
  await A.uncheck('.fdbill li:nth-child(4) input[name=bill-on]');
  await A.click('.fdbill li:nth-child(2) button[name=bill-item]'); await A.fill('input[name=bill-look]', 'pork chop'); await A.click('button[name=bill-pick]'); await A.click('.fdbill li:nth-child(2) button[name=bill-item]'); await A.fill('input[name=bill-amount]', '180');
  check('an item is changed', /^yes Schnitzel: Pork, chop.* · 180 g$/.test((await lines())[1]), (await lines())[1]);
  const count0 = (await A.$$(`${W} button[name=food-row]`)).length;
  check('only what is ticked is added', (await A.textContent('button[name=bill-add]')) === 'Add 4');
  // The day on the drawn receipt is long ago, so the day is asked for (test/food.test.ts has the other days).
  check('a receipt of long ago does not decide the day by itself', (await A.getAttribute('.fdwhen', 'data-when')) === 'asked');
  await A.click('button[name=bill-add]'); check('it is asked when that was', /Give the day and the time/.test(await A.textContent('.fdbill .error')));
  await A.click('button[name=when-now]'); await A.click('button[name=bill-add]'); await A.waitForSelector('.fdbill', { state: 'detached' });
  await A.waitForFunction(([n]) => [...document.querySelectorAll('.modal.food button[name=food-row]')].some((x) => /Pie, apple/.test(x.textContent)) && document.querySelectorAll('.modal.food button[name=food-row]').length !== n, [count0]);
  check('they are in the diary, the beer is not', (await rows(A, 'food')).some((x) => /^Pork, chop/.test(x)) && !(await rows(A, 'drinks')).includes('Coffee, espresso'));
  await A.setInputFiles('input[name=food-file]', SHOP); await A.waitForSelector('.fdbill', { timeout: 90_000 });
  const shop = await lines();
  check('a shop\'s receipt lying on its side, in Ukrainian: read, nothing ticked by itself', shop.length === 4 && shop.every((x) => x.startsWith('no ')) && /Milk/.test(shop[0]) && /Bread/.test(shop[1]) && /Cheese/.test(shop[2]) && /Banana/.test(shop[3]) && (await A.isDisabled('button[name=bill-add]')), JSON.stringify(shop));
  await A.click('button[name=bill-dish]'); await A.waitForSelector('.fdphoto[data-photo=ready]', { timeout: 60_000 });
  check('a receipt can be looked at as a dish', !(await A.$('.fdbill'))); await A.click('.fdphoto header button[aria-label=Close]');
  await A.setInputFiles('input[name=food-file]', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') });
  await A.waitForSelector(`${W} .error`); check('a file that is no picture is said', /not a picture/.test(await A.textContent(`${W} .error`)));

  // Nothing of it goes anywhere
  // The diary travels only as sealed messages to one's own devices: no request names a food, a weight or a level
  const plain = /borscht|kvass|Egg, whole|Cheeseburger|"kcal"|"bac"|"kg":/i;
  const out = sent.filter((r) => !/^(data|blob):/.test(r.url)).filter((r) => plain.test(decodeURIComponent(r.url)) || plain.test(r.body));
  check('no server is told what was eaten', out.length === 0, JSON.stringify(out.slice(0, 3)).slice(0, 400));
  const far = sent.slice(opened).filter((r) => !/^(data|blob):/.test(r.url) && !r.url.startsWith(URL_) && !r.url.startsWith(API)
    && !r.url.startsWith('https://accounts.google.com/gsi/')); // the sign-in page's own script, asked for late
  check('nothing is fetched from elsewhere', far.length === 0, far.slice(0, 3).map((r) => r.url).join(' '));
  check('the photo is sent nowhere', !sent.slice(photoFrom).some((r) => r.method !== 'GET' && r.body.length > 5_000));

  // Other days, and it stays
  const total = await kcal(A), count = (await A.$$(`${W} button[name=food-row]`)).length;
  check('there is no tomorrow', await A.isDisabled('button[name=food-next]'));
  await A.click('button[name=food-prev]'); await A.waitForSelector(`${W}[data-food=ready]`);
  check('yesterday is empty', (await A.textContent(`${W} .fdday span`)) === 'Yesterday' && (await kcal(A)) === 0);
  await add(A, 'apple', 1);
  check('a day that is over says what was too little', /Too little/.test(await A.textContent(`${W} .fdadvice`)));
  await A.click('button[name=food-next]'); await A.waitForSelector(`${W}[data-food=ready]`);
  await A.waitForFunction(([w, n]) => +document.querySelector(`${w} [data-kcal]`)?.dataset.kcal === n, [W, total], { timeout: 10000 }).catch(() => {}); // the day before stays in the window until this one is read
  check('today is as it was', (await kcal(A)) === total && (await A.$$(`${W} button[name=food-row]`)).length === count);
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A, false);
  check('after a reload the diary is there', (await kcal(A)) === total && /of about 2,380 kcal/.test(await A.textContent(`${W} .fdenergy`)), await kcal(A));
  check('the window fits', await fits(A));

  // Meals: by day and time, each one changed, moved, deleted; and photos with their own date
  const D = await open({ viewport: { width: 1200, height: 1000 }, locale: 'en-US' }, `meals${s}@x.com`);
  const cards = (p) => p.$$eval(`${W} .fdmeal`, (l) => l.map((x) => `${x.closest('[data-list-day]')?.dataset.listDay ?? ''} ${x.dataset.meal} ${x.querySelectorAll('button[name=food-row]').length}`.trim()));
  const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const closed = () => D.waitForSelector('.fddialog', { state: 'detached' });
  await D.setInputFiles('input[name=food-file]', dated(MEAL, `${day(3).replaceAll('-', ':')} 19:42:10`)); await D.waitForSelector('.fdbill', { timeout: 90_000 });
  check('a photo\'s own date and time are taken', (await D.getAttribute('.fdwhen', 'data-when')) === 'photo' && (await D.inputValue('input[name=when-day]')) === day(3) && (await D.inputValue('input[name=when-time]')) === '19:42', await D.inputValue('input[name=when-time]'));
  await shot(D, 'photo-date');
  await D.click('button[name=bill-add]'); await closed(); await D.waitForFunction((d) => document.querySelector('.fdday span').dataset.day === d, day(3)); await D.waitForSelector(`${W} .fdmeal`);
  check('the meal stands on that day at that time', JSON.stringify(await cards(D)) === '["19:42 5"]' && /Dinner/.test(await D.textContent(`${W} .fdmeal`)), JSON.stringify(await cards(D)));
  await D.click('button[name=food-view-all]'); await D.waitForSelector(`${W} [data-list-day]`);
  await D.click('button[name=food-clock]'); await D.fill('input[name=food-at]', '00:05'); await add(D, '2 eggs and a coffee', 2);
  check('typed for another time; all meals stand by day, the newest first', JSON.stringify(await cards(D)) === JSON.stringify([`${day(0)} 00:05 2`, `${day(3)} 19:42 5`]), JSON.stringify(await cards(D)));
  await D.click(`${W} [data-list-day="${day(0)}"] button[name=food-meal]`); await D.fill('input[name=meal-more]', 'an apple'); await D.click('button[name=meal-add]'); await D.waitForFunction(() => document.querySelectorAll('.fddialog button[name=food-row]').length === 3);
  check('more is added to a meal', (await cards(D))[0] === `${day(0)} 00:05 3`, (await cards(D))[0]); await shot(D, 'meal');
  await D.fill('input[name=meal-day]', ''); await D.click('button[name=meal-save]'); await D.waitForSelector('.fddialog .error'); check('a meal needs its day', /Give the day/.test(await D.textContent('.fddialog .error')));
  await D.fill('input[name=meal-day]', day(1)); await D.fill('input[name=meal-time]', '08:30'); await D.click('button[name=meal-save]'); await closed();
  check('a whole meal is moved to another day and time', JSON.stringify(await cards(D)) === JSON.stringify([`${day(1)} 08:30 3`, `${day(3)} 19:42 5`]), JSON.stringify(await cards(D)));
  await D.click(`${W} button[name=food-row]:has-text("Apple")`); await D.click('button[name=food-change]'); check('while another food is looked for, the present one stays named', /Apple/.test(await D.textContent('[data-entry-name]'))); await D.click('button[name=food-keep]');
  await D.fill('input[name=food-day]', day(2)); await D.fill('input[name=food-time]', '16:10'); await D.click('button[name=food-save]'); await closed();
  check('one entry is moved out of a meal', JSON.stringify(await cards(D)) === JSON.stringify([`${day(1)} 08:30 2`, `${day(2)} 16:10 1`, `${day(3)} 19:42 5`]), JSON.stringify(await cards(D)));
  await shot(D, 'all-meals');
  await D.click(`${W} [data-list-day="${day(3)}"] button[name=food-meal]`); await D.click('button[name=meal-delete]'); check('deleting a meal asks once more', /Delete all 5/.test(await D.textContent('button[name=meal-delete]'))); await D.click('button[name=meal-delete]'); await closed();
  await D.reload(); await D.waitForSelector('.sidebar'); await tool(D, false); await D.click('button[name=food-view-all]'); await D.waitForSelector(`${W} [data-list-day]`);
  check('it is all kept', JSON.stringify(await cards(D)) === JSON.stringify([`${day(1)} 08:30 2`, `${day(2)} 16:10 1`]), JSON.stringify(await cards(D)));
  await D.click(`${W} [data-list-day="${day(1)}"] button[name=food-open-day]`); await D.waitForSelector(`${W} [data-kcal]`); check('a day is opened from the list', (await D.textContent(`${W} .fdday span`)) === 'Yesterday' && (await cards(D)).length === 1 && await fits(D));

  // A phone
  const P = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' }, `foodp${s}@x.com`);
  await add(P, '200 g pasta, a glass of red wine', 2);
  check('on a phone: a meal, and the window fits', (await rows(P, 'food'))[0] === 'Pasta, cooked' && (await rows(P, 'drinks'))[0] === 'Wine, red' && await fits(P));
  check('on a phone: with no country the limit is asked for, the warning stays', /Choose your country/.test(await P.textContent(`${W} .fdblood`)) && /Do not drive anyway/.test(await P.textContent(`${W} .fdblood`)));
  await shot(P, 'phone');
  await P.setInputFiles('input[name=food-file]', MEAL); await P.waitForSelector('.fdbill', { timeout: 90_000 });
  check('on a phone: the receipt fits', await P.evaluate(() => { const m = document.querySelector('.fdbill'), body = m.querySelector('.body'); return m.getBoundingClientRect().right <= innerWidth + 1 && body.scrollWidth <= body.clientWidth + 1; })); await shot(P, 'phone-receipt'); await P.click('.fdbill header button[aria-label=Close]');
  await P.click(`${W} button[name=food-row]:has-text("Wine")`); check('on a phone: the entry fits', await P.evaluate(() => document.querySelector('.fddialog').getBoundingClientRect().right <= innerWidth + 1)); await shot(P, 'phone-entry');
  // With the keyboard up: the visible part is small, Delete and Save stay in it (main.tsx sets these from the real one).
  const kept = await P.evaluate(() => { const r = document.documentElement; r.style.setProperty('--app-height', '430px'); r.classList.add('kb-open'); document.querySelector('.fdover').classList.add('fdkeys'); const b = document.querySelector('button[name=food-save]').getBoundingClientRect(), t = document.querySelector('input[name=food-time]').getBoundingClientRect(), m = document.querySelector('.fddialog').getBoundingClientRect(); return { save: b.bottom <= 430 - 62 && b.top > 0, time: t.right <= m.right - 10 }; });
  check('on a phone: with the keyboard up Save is in sight above the iPhone\'s bar, the time inside the window', kept.save && kept.time, JSON.stringify(kept)); await shot(P, 'phone-keyboard');
} catch (e) { console.error(e); ok = false; }
check('no page errors', errors.length === 0, errors.join(' | '));
await b.close();
process.exit(ok ? 0 : 1);
