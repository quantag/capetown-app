// Copyright 2026 Office IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Tasks. My Day, Important, Planned, own lists; due day, reminder, repeat, steps, note; Grid and List;
// finished tasks folded away; tasks with a due day in the Calendar; a reminder; a second device; the next account.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.TASK_SHOTS ?? '/mnt/project-files/capetown/tasks';
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const page = async (opts) => { const p = await (await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'en-GB', deviceScaleFactor: 2, ...opts })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const tool = async (p, phone, id, sel) => {
  if (await p.isVisible('.toolspage')) { /* there already */ } else if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  if (!(await p.isVisible('.toolspage'))) await p.click('button[name=folder-productivity]'); await p.click(`button[name=tool-${id}]`); await p.waitForSelector(sel);
};
const open = (p, phone) => tool(p, phone, 'tasks', '.modal.tasks[data-ready=true]');
const view = async (p, v, phone) => { if (phone) await p.click('button[name=tk-lists]'); await p.click(v.startsWith('tk-') ? `button[name=${v}]` : `.tknav[data-list="${v}"]`); };
const add = async (p, title) => { await p.fill('input[name=tk-add]', title); await p.keyboard.press('Enter'); await p.waitForSelector(`[data-task="${title}"]`); };
const has = (p, title, state = 'attached') => p.waitForSelector(`.tkbody [data-task="${title}"]`, { timeout: 15000, state }).then(() => true, () => false);
const row = (title) => `.tkbody [data-task="${title}"]`;
const count = (p, name) => p.textContent(`button[name=${name}] i`);
const day = (n) => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); d.setDate(d.getDate() + n); const z = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
// A minute that begins at least 40 s from now, as the page's own clock shows it.
const soon = (p) => p.evaluate(() => { const d = new Date(Date.now() + 100_000), z = (n) => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, time: `${z(d.getHours())}:${z(d.getMinutes())}`, at: new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()).getTime() }; });
try {
  const A = await page({ viewport: { width: 1280, height: 860 } });
  const wakes = []; A.on('request', (r) => { if (r.method() === 'PUT' && r.url().endsWith('/me/wakeups')) wakes.push(r.postData() ?? ''); });
  const early = []; A.on('request', (r) => { if (/\/src\/(ui\/Tasks|lib\/tasks\/)/.test(r.url())) early.push(r.url()); });
  await signIn(A, `tina${s}@x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar'); await A.waitForTimeout(2500);
  check('nothing of Tasks is fetched before it is opened', early.length === 0);

  // My Day and the list that is always there.
  await open(A);
  check('it opens on My Day, empty', (await A.getAttribute('.modal.tasks', 'data-view')) === 'myday' && /Your day is clear/.test(await A.textContent('.tkempty')));
  await add(A, 'Buy milk'); check('a task written in My Day counts there', (await count(A, 'tk-myday')) === '1');
  await view(A, 'tk-tasks'); check('and it lives in the list Tasks', await has(A, 'Buy milk') && /My Day/.test(await A.textContent(row('Buy milk'))));

  // Due day, reminder and repeat from the line for a new task.
  await A.fill('input[name=tk-add]', 'Send the tax form');
  await A.click('button[name=tk-add-due]'); await A.click('button[name=tk-due-1]');
  await A.click('button[name=tk-add-repeat]'); await A.click('button[name=tk-rep-week]');
  check('the line says what was chosen', /Tomorrow/.test(await A.textContent('button[name=tk-add-due]')) && /Every week/.test(await A.textContent('button[name=tk-add-repeat]')));
  await A.click('button[name=tk-addsave]'); await A.waitForSelector(row('Send the tax form'));
  check('the due day stands on the task', (await A.getAttribute(`${row('Send the tax form')} [data-due]`, 'data-due')) === day(1));
  check('and the line is clear again', (await A.inputValue('input[name=tk-add]')) === '' && !/Tomorrow/.test(await A.textContent('button[name=tk-add-due]')));
  await add(A, 'Write the quantum computing book'); await add(A, 'Call the plumber');
  check('Planned counts the tasks with a due day', (await count(A, 'tk-planned')) === '1' && (await count(A, 'tk-tasks')) === '4');

  // The page of one task: star, steps, note, name.
  await A.click(`${row('Write the quantum computing book')} .tkname`); await A.waitForSelector('.tkdetail');
  await A.click('button[name=tk-star]'); check('a star brings it into Important', await A.waitForFunction(() => document.querySelector('button[name=tk-important] i')?.textContent === '1').then(() => true, () => false));
  for (const t of ['Outline', 'First chapter']) { await A.fill('input[name=tk-step]', t); await A.keyboard.press('Enter'); await A.waitForSelector(`[data-step="${t}"]`); }
  await A.click('[data-step="Outline"] .tktick'); check('steps are counted on the task', await A.waitForFunction((r) => /1 of 2/.test(document.querySelector(r)?.textContent ?? ''), row('Write the quantum computing book')).then(() => true, () => false));
  await A.fill('textarea[name=tk-note]', 'Start with\nlogical qubits'); await A.fill('input[name=tk-title]', 'Write the quantum book'); await A.keyboard.press('Enter');
  check('a new name is kept', await has(A, 'Write the quantum book'));
  await A.click('button[name=tk-due]'); await A.fill('input[name=tk-due-date]', day(-2));
  check('a day that has passed is shown as late', await A.waitForSelector(`${row('Write the quantum book')} .late[data-due="${day(-2)}"]`).then(() => true, () => false));
  // Written and pressed in one go: the step is kept by leaving its field, the star by the press, and neither undoes the other.
  await A.fill('input[name=tk-step]', 'Find a publisher'); await A.click('button[name=tk-star]'); await A.click('button[name=tk-star]');
  check('two quick changes are both kept', await A.waitForFunction(() => document.querySelectorAll('.tkdetail [data-step]').length === 3 && document.querySelector('button[name=tk-star]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('textarea[name=tk-note]')?.value === 'Start with\nlogical qubits').then(() => true, () => false));
  await A.click('button[name=tk-inmyday]'); check('any task can be put into My Day', await A.waitForFunction(() => document.querySelector('button[name=tk-myday] i')?.textContent === '2').then(() => true, () => false));
  await shot(A, 'desktop-task');
  await A.click('button[name=tk-back]');
  await view(A, 'tk-planned'); check('Planned stands under headings', (await A.locator('.tkgroup h3').allTextContents()).join().replace(/\d/g, '') === 'Earlier,Tomorrow'); await shot(A, 'desktop-planned');
  await view(A, 'tk-important'); check('Important shows the starred one with its list', await has(A, 'Write the quantum book') && /Tasks/.test(await A.textContent(row('Write the quantum book'))) && (await A.locator('.tkbody [data-task]').count()) === 1);

  // A list of one's own.
  await A.click('button[name=tk-newlist]'); await A.fill('input[name=tk-listname]', 'Work'); await A.keyboard.press('Enter'); await A.waitForSelector('.tknav.on[data-list="Work"]');
  await add(A, 'Implement logical qubits'); await add(A, 'Review the paper');
  check('the list counts its tasks', (await A.textContent('.tknav[data-list="Work"] i')) === '2');
  await A.click('button[name=tk-more]'); await A.click('button[name=tk-renamelist]'); await A.fill('input[name=tk-rename]', 'Office'); await A.keyboard.press('Enter');
  check('a list can be renamed', await A.waitForSelector('.tknav.on[data-list="Office"]').then(() => true, () => false));
  await A.click('button[name=tk-more]'); await A.click('button[name=tk-sort-name]');
  check('sorted by name', (await A.locator('.tkbody [data-task]').evaluateAll((l) => l.map((e) => e.dataset.task))).join() === 'Implement logical qubits,Review the paper');

  // Done tasks are folded away.
  await A.click(`${row('Review the paper')} .tktick`); await A.waitForSelector('button[name=tk-completed]');
  check('a ticked task leaves the list and is counted under Completed', (await A.locator('.tkbody [data-task]').count()) === 1 && /Completed\s*1/.test(await A.textContent('button[name=tk-completed]')));
  await A.click('button[name=tk-completed]'); check('unfolded, it is there, struck out', await A.waitForSelector(`${row('Review the paper')}.done`).then(() => true, () => false));
  await A.click(`${row('Review the paper')} .tktick`); check('and can be opened again', await A.waitForFunction(() => !document.querySelector('button[name=tk-completed]')).then(() => true, () => false));

  // A repeated task comes back with its next day.
  await view(A, 'tk-tasks'); await A.click(`${row('Send the tax form')} .tktick`);
  check('a repeated task, ticked, is due a week later', await A.waitForSelector(`${row('Send the tax form')}:not(.done) [data-due="${day(8)}"]`).then(() => true, () => false));
  check('and what was done is kept under Completed', await A.waitForSelector(`${row('Send the tax form')}.done [data-due="${day(1)}"]`).then(() => true, () => false));

  // The grid.
  await A.click('button[name=tk-grid]'); await A.waitForSelector('.tasks[data-mode=grid] .tkrow.head');
  check('the grid has columns for the due day, the reminder and the repeat', /Title\s*Due date\s*Reminder\s*Repeat/.test(await A.textContent('.tkrow.head')) && /Every week/.test(await A.textContent('.tkrow[data-task="Send the tax form"]:not(.done)')));
  await shot(A, 'desktop-grid');
  await A.click('button[name=tk-list]'); await shot(A, 'desktop-list');

  // A reminder: asked of the server as a moment and nothing else, shown by name only inside the app.
  const near = await soon(A);
  await A.click(`${row('Call the plumber')} .tkname`); await A.click('button[name=tk-remind]'); await A.fill('input[name=tk-rem-date]', near.date); await A.fill('input[name=tk-rem-time]', near.time); await A.click('button[name=tk-rem-set]');
  await A.waitForFunction(() => /Remind me (Today|Tomorrow)/.test(document.querySelector('button[name=tk-remind]')?.textContent ?? '')); await A.click('button[name=tk-back]');
  await A.waitForTimeout(3000);
  check('the server is told the minute and nothing else', wakes.length > 0 && wakes.every((w) => { const o = JSON.parse(w); return Object.keys(o).join() === 'times' && o.times.every(Number.isInteger); }) && JSON.parse(wakes.at(-1)).times.includes(near.at));
  await A.click('.modal.tasks .tkmain > header button[aria-label=Close]');
  await A.waitForSelector('button[name=tasknote]', { timeout: 120000 }); check('the reminder names the task', /Call the plumber/.test(await A.textContent('button[name=tasknote]')));
  await A.click('button[name=tasknote]'); check('and leads to it', await A.waitForSelector('.tkdetail[data-detail="Call the plumber"]').then(() => true, () => false));
  await A.click('.modal.tasks .tkmain > header button[aria-label=Close]');

  // The calendar shows what is due.
  await tool(A, false, 'calendar', '.calendar[data-ready=true]'); await A.click('button[name=cal-list]');
  check('a task with a due day stands in the calendar', await A.waitForSelector('.calendar [data-item="Send the tax form"]').then(() => true, () => false));
  await A.click('.calendar [data-item="Send the tax form"]'); check('and opens in Tasks from there', await A.waitForSelector('.tkdetail[data-detail="Send the tax form"]').then(() => true, () => false) && !(await A.$('.modal.calendar')));
  await A.click('button[name=tk-back]');

  // A task given in a chat: a card there, and a line under "Assigned to me" for the other person.
  const B = await page({ viewport: { width: 1280, height: 860 } }); await signIn(B, `ben${s}@x.com`); await B.click('.welcome button:has-text("Continue")'); await B.waitForSelector('.sidebar');
  await A.click('.modal.tasks .tkmain > header button[aria-label=Close]'); await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]');
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ben${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:has-text("Message request")');
  await open(A); await view(A, 'tk-tasks'); await A.fill('input[name=tk-add]', 'Review the contract'); await A.click('button[name=tk-add-due]'); await A.click('button[name=tk-due-1]'); await A.keyboard.press('Enter'); await A.waitForSelector(row('Review the contract'));
  await A.click(`${row('Review the contract')} .tkname`); await A.fill('textarea[name=tk-note]', 'Pages 3 to 5'); await A.click('.tkmade'); await A.click('button[name=tk-give]'); await A.fill('input[name=tk-chatsearch]', 'ben'); await A.click('.tkpick li[data-chat]');
  check('a given task says to whom', await A.waitForFunction((r) => /Given to ben/i.test(document.querySelector(r)?.textContent ?? ''), row('Review the contract')).then(() => true, () => false));
  await B.waitForTimeout(2500); await open(B); await view(B, 'tk-assigned'); await B.waitForTimeout(500);
  check('nothing from a message request', (await B.locator('.tkbody [data-task]').count()) === 0 && /somebody gives you/.test(await B.textContent('.tkempty')));
  await B.click('.modal.tasks .tkmain > header button[aria-label=Close]'); await B.click('button[name=folderback]'); await B.click('button[aria-label="Back to chats"]');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")');
  check('the chat shows the task as a card', await B.waitForSelector('.todocard[data-todo="Review the contract"]').then(() => true, () => false) && /Task from tina/i.test(await B.textContent('.todocard')) && /Pages 3 to 5/.test(await B.textContent('.todocard')));
  await shot(B, 'chat-card');
  await open(B); await view(B, 'tk-assigned');
  check('it stands under Assigned to me, with who gave it and the due day', await has(B, 'Review the contract') && /tina/i.test(await B.textContent(row('Review the contract'))) && (await B.getAttribute(`${row('Review the contract')} [data-due]`, 'data-due')) === day(1) && (await count(B, 'tk-assigned')) === '1');
  await B.click(`${row('Review the contract')} .tkname`); check('its page has the note', /Pages 3 to 5/.test(await B.textContent('.tkdetail .tknote'))); await shot(B, 'desktop-assigned');
  await B.click('.tkdetail button[name=tk-done]');
  check('ticked there, it is done for the one who gave it', await A.waitForFunction(() => !document.querySelector('.tkbody .tkitem:not(.done)[data-task="Review the contract"]') && /Completed/.test(document.querySelector('button[name=tk-completed]')?.textContent ?? ''), null, { timeout: 20000 }).then(() => true, () => false));
  await A.click('button[name=tk-back]').catch(() => {}); if ((await A.getAttribute('button[name=tk-completed]', 'aria-expanded')) !== 'true') await A.click('button[name=tk-completed]');
  await A.click(`${row('Review the contract')}.done .tktick`);
  check('opened again by its giver, it is open again for the other', await B.waitForFunction(() => document.querySelector('.tkdetail button[name=tk-done]')?.getAttribute('aria-checked') === 'false', null, { timeout: 20000 }).then(() => true, () => false));
  await B.click('.tkdetail button[name=tk-givenchat]'); check('Open the chat leads to the card', await B.waitForSelector('.messages .todocard').then(() => true, () => false) && !(await B.$('.modal.tasks')));
  await B.click('.todocard button[name=todo-tick]'); check('the card can be ticked in the chat too', await B.waitForSelector('.todocard.done').then(() => true, () => false) && await A.waitForSelector(`${row('Review the contract')}.done`, { timeout: 20000 }).then(() => true, () => false));

  // A letter starred in Mail becomes a task; without the star it goes again. (Mail itself is tested in mail.mjs.)
  const letter = { box: '22222222-2222-4222-8222-222222222222', folder: 'INBOX', id: '41', from: 'Finance office' };
  await A.evaluate((l) => globalThis.capetown.tasksStore().then((t) => t.starredMail(l, 'Your tax assessment', true)), letter);
  check('a starred letter counts under Starred mail', await A.waitForFunction(() => document.querySelector('button[name=tk-mail] i')?.textContent === '1').then(() => true, () => false));
  await view(A, 'tk-mail'); check('with its subject and who wrote it', await has(A, 'Your tax assessment') && /Finance office/.test(await A.textContent(row('Your tax assessment'))));
  await view(A, 'tk-tasks'); check('and not among the plain tasks', (await A.locator(row('Your tax assessment')).count()) === 0);
  await A.evaluate((l) => globalThis.capetown.tasksStore().then((t) => t.starredMail(l, 'Your tax assessment', true)), letter); await A.evaluate((l) => globalThis.capetown.tasksStore().then((t) => t.starredMail({ ...l, id: '42' }, '', true)), letter);
  check('starred twice, it is one task; no subject is said so', (await count(A, 'tk-mail')) === '2' && await A.evaluate(() => globalThis.capetown.tasksStore().then((t) => t.taskEntries().some((e) => e.title === '(no subject)'))));
  await A.evaluate((l) => globalThis.capetown.tasksStore().then((t) => t.starredMail({ ...l, id: '42' }, '', false)), letter);
  check('the star taken away, the task goes', await A.waitForFunction(() => document.querySelector('button[name=tk-mail] i')?.textContent === '1').then(() => true, () => false));

  // Another device of the same person, a phone.
  const A2 = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await signIn(A2, `tina${s}@x.com`); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 40000 }); await A2.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  await open(A2, true); await view(A2, 'tk-tasks', true);
  check('a new device gets the tasks', await has(A2, 'Buy milk') && await has(A2, 'Send the tax form'));
  await A2.click('button[name=tk-lists]'); check('and the lists', await A2.waitForSelector('.tknav[data-list="Office"]').then(() => true, () => false)); await shot(A2, 'phone-lists');
  await A2.click('button[name=tk-tasks]'); await shot(A2, 'phone-list');
  await A2.click('button[name=tk-more]'); check('the chosen order came along', (await A2.getAttribute('button[name=tk-sort-name]', 'aria-checked')) === 'true'); await A2.keyboard.press('Escape');
  await view(A2, 'tk-mail', true); check('and the task from the letter', await has(A2, 'Your tax assessment')); await view(A2, 'tk-tasks', true);
  check('nothing runs over the edge of a phone', await A2.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.tasks button')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth + 1); })));
  await A2.click(`${row('Buy milk')} .tktick`);
  await view(A, 'tk-tasks'); check('a tick on the phone reaches the computer', await A.waitForFunction(() => !document.querySelector('.tkbody .tkitem:not(.done)[data-task="Buy milk"]') && /Completed\s*3/.test(document.querySelector('button[name=tk-completed]')?.textContent ?? ''), null, { timeout: 20000 }).then(() => true, () => false));
  await A2.click(`${row('Write the quantum book')} .tkname`); await A2.waitForSelector('.tkdetail'); check('the phone has the steps and the note', (await A2.locator('.tkdetail [data-step]').count()) === 3 && (await A2.inputValue('textarea[name=tk-note]')) === 'Start with\nlogical qubits'); await shot(A2, 'phone-task');
  await A2.click('button[name=tk-back]');
  await A.click(`${row('Call the plumber')} .tkname`); await A.click('button[name=tk-delete]');
  check('a deleted task goes from the other device', await has(A2, 'Call the plumber', 'detached'));
  await view(A, 'Office'); await A.click('button[name=tk-more]'); await A.click('button[name=tk-droplist]');
  check('a deleted list goes with its tasks', await A2.waitForFunction(() => !document.querySelector('.tknav[data-list="Office"]'), null, { timeout: 20000 }).then(() => true, () => false) && (await A.getAttribute('.modal.tasks', 'data-view')) === 'tasks');
  await A.reload(); await A.waitForSelector('.sidebar'); await open(A); await view(A, 'tk-tasks'); check('everything is there after a reload', await has(A, 'Write the quantum book') && await has(A, 'Send the tax form') && !(await A.$('.tknav[data-list="Office"]')));

  // The second device is removed, and somebody else signs in there: nothing of the tasks before is left.
  await A2.evaluate(() => { window.__samePage = true; });
  await A.evaluate((id) => globalThis.capetown.denyDevice(id), await A2.evaluate(() => globalThis.capetown.session.deviceId));
  await A2.waitForFunction(() => !window.__samePage && globalThis.capetown && !globalThis.capetown.session, null, { timeout: 15000 });
  check('no mark of tasks is left behind', await A2.evaluate(() => !Object.keys(localStorage).some((k) => /\.tasks(\.|$)/.test(k))));
  if (!(await A2.isVisible('input[type=email]'))) await A2.click('a:has-text("Sign in"), button:has-text("Sign in")');
  await A2.fill('input[type=email]', `uwe${s}@x.com`); await A2.click('.devlogin button:has-text("Sign in")'); await A2.click('.welcome button:has-text("Continue")'); await A2.waitForSelector('.tabbar button:has-text("Apps")');
  await open(A2, true); await view(A2, 'tk-tasks', true); await A2.waitForTimeout(500);
  check('the next person on that device finds no tasks', (await A2.locator('.tkbody [data-task]').count()) === 0);
  // Signing out oneself leaves nothing of the tasks either, for whoever signs in on that computer next.
  await A.evaluate(() => { globalThis.capetown.logout(); });
  await A.waitForFunction(() => !!document.querySelector('input[type=email], a[href*="app"], button') && (!globalThis.capetown || !globalThis.capetown.session), null, { timeout: 15000 });
  await A.waitForTimeout(1500);
  check('signed out: no mark of tasks is left behind', await A.evaluate(() => !Object.keys(localStorage).some((k) => /\.tasks(\.|$)/.test(k))));
  await A.goto(URL); if (!(await A.isVisible('input[type=email]'))) await A.click('a:has-text("Sign in"), button:has-text("Sign in")');
  await A.fill('input[type=email]', `vera${s}@x.com`); await A.click('.devlogin button:has-text("Sign in")'); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await open(A); await view(A, 'tk-tasks'); await A.waitForTimeout(500);
  check('signed out: the next person finds no tasks', (await A.locator('.tkbody [data-task]').count()) === 0 && !(await A.$('.tknav[data-list]')));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 6).join(' | ')); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/tasks-fail-${i}.png` }); }
// The sign-in page of the test setup has no Google script.
console.log('errors', errors.filter((e) => !/gis is not defined/.test(e)));
await b.close();
