// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Contacts, the address book. A card with all its fields; a person of the messenger in the same list;
// import from vCard and from a table, with doubles joined; export; a card as a QR code and read back from one; doubles;
// a card sent to a chat; a second device that is linked gets every card, and later changes and deletions follow.
// And that nothing of a card reaches the server in the clear, and nobody in a file is looked up.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.CONTACTS_SHOTS;
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), s = Date.now(), errors = [], sent = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };
const AT = '\x40', mail = (n) => `${n}${AT}example.org`;
const page = async (opts) => { const p = await (await b.newContext({ acceptDownloads: true, serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1, ...opts })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const open = async (p, phone) => {
  if (!(await p.isVisible('button[name=tool-contacts]'))) {
    if (phone) await p.click('.tabbar button:has-text("Apps")'); else { if (!(await p.isVisible('button[title="Menu"]'))) await p.click('button[aria-label="Back to chats"]'); await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
    await p.click('button[name=folder-productivity]');
  }
  await p.click('button[name=tool-contacts]'); await p.waitForSelector('.ctbox');
};
const shot = async (p, n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const menu = async (p, item) => { await p.click('button[name=ct-menu]'); await p.click(`.ctmenu button[name=${item}]`); };
const names = (p) => p.$$eval('.ctrow', (l) => l.map((x) => x.dataset.card));
const cards = (p) => p.evaluate(async () => (await import('/src/lib/contacts/store.ts')).loadCards());
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.ctbox'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });
const download = async (p, click) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') }; };
const TINY = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDJooorxD7oKKKKACiiigAooooAi87/AGf1o87/AGf1qKivuv7IwX8n4v8AzPz/APtnHfz/AIL/ACJfO/2f1o87/Z/WoqKP7IwX8n4v/MP7Zx38/wCC/wAiXzv9n9aPO/2f1qKij+yMF/J+L/zD+2cd/P8Agv8AIl87/Z/Wjzv9n9aioo/sjBfyfi/8w/tnHfz/AIL/ACCipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yKipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yKipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yKipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yWiiivhT9ACiiigAooooAKKKKAP/9k=';
// What no request may hold in the clear: a phone number, a name and a mail address that exist only on cards.
const SECRET = ['555 0147', '5550147', 'Nomvula', 'zanele.k', 'Kruger-Sithole', '0823334455', 'Shoe size'];

try {
  const A = await page({ viewport: { width: 1200, height: 900 } });
  A.on('request', (r) => { if (!r.url().startsWith(URL)) sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`); });
  await signIn(A, `ct${s}${AT}x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await open(A);
  check('it opens empty, with the way to import', await A.isVisible('[data-empty]') && await A.isVisible('button[name=ct-import-first]'));
  await shot(A, 'empty');

  // ---------- a card by hand ----------
  await A.click('button[name=ct-new]');
  await A.fill('input[name=ct-first]', 'Nomvula'); await A.fill('input[name=ct-last]', 'Dlamini'); await A.fill('input[name=ct-org]', 'Harbour Bakery'); await A.fill('input[name=ct-title]', 'Baker');
  await A.click('button[name=ct-add-phones]'); await A.fill('input[name=ct-phones-value]', '+27 21 555 0147');
  await A.click('button[name=ct-add-phones]'); await A.locator('select[name=ct-phones-type]').nth(1).selectOption('+'); await A.fill('input[name=ct-phones-type-own]', 'Shop'); await A.locator('input[name=ct-phones-value]').nth(1).fill('+27 21 555 0148');
  await A.click('button[name=ct-add-emails]'); await A.selectOption('select[name=ct-emails-type]', 'work'); await A.fill('input[name=ct-emails-value]', mail('nomvula'));
  await A.click('button[name=ct-add-socials]'); await A.fill('input[name=ct-socials-value]', 'https://www.instagram.com/harbour.bakery/'); await A.locator('input[name=ct-socials-value]').blur();
  check('a pasted address finds its network', (await A.inputValue('select[name=ct-socials-kind]')) === 'instagram' && (await A.inputValue('input[name=ct-socials-value]')) === 'harbour.bakery');
  await A.click('button[name=ct-add-socials]'); await A.locator('select[name=ct-socials-kind]').nth(1).selectOption('telegram'); await A.locator('input[name=ct-socials-value]').nth(1).fill('nomvula_d');
  await A.click('button[name=ct-add-addresses]'); await A.fill('input[name=ct-street]', '4 Quay Road'); await A.fill('input[name=ct-city]', 'Cape Town'); await A.fill('input[name=ct-zip]', '8001'); await A.fill('input[name=ct-country]', 'South Africa');
  const soon = new Date(Date.now() + 3 * 86_400_000);
  await A.fill('input[name=ct-bday-day]', String(soon.getDate())); await A.selectOption('select[name=ct-bday-month]', String(soon.getMonth() + 1)); await A.fill('input[name=ct-bday-year]', '1988');
  await A.click('button[name=ct-add-extras]'); await A.fill('input[name=ct-extras-label]', 'Shoe size'); await A.fill('input[name=ct-extras-value]', '39');
  await A.fill('input[name=ct-group-new]', 'Family, Bakers'); await A.fill('textarea[name=ct-note]', 'Bread on Fridays\nClosed on Mondays');
  await shot(A, 'edit');
  await A.click('button[name=ct-save]'); await A.waitForSelector('.cthead [data-name]');
  const fields = await A.$$eval('.ctfield', (l) => l.map((x) => `${x.dataset.field}=${x.querySelector('.grow > :nth-child(2)').textContent}`));
  check('the card shows what was written', (await A.textContent('[data-name]')) === 'Nomvula Dlamini' && ['Mobile=+27 21 555 0147', 'Shop=+27 21 555 0148', `Work mail=${mail('nomvula')}`, 'Instagram=harbour.bakery', 'Telegram=nomvula_d', 'Home address=4 Quay Road, 8001 Cape Town, South Africa', 'Shoe size=39', 'Groups=FamilyBakers', 'Note=Bread on Fridays\nClosed on Mondays'].every((x) => fields.includes(x)), fields.join(' | '));
  check('with the birthday, how far it is and the age', /in 3 days, turns \d+/.test(fields.find((x) => x.startsWith('Birthday')) ?? ''), fields.find((x) => x.startsWith('Birthday')));
  const links = await A.$$eval('.ctfield a', (l) => l.map((a) => `${a.getAttribute('href')} ${a.target} ${a.rel}`));
  check('links open outside, phones and mail by their own kind of address', links.includes('https://www.instagram.com/harbour.bakery _blank noopener noreferrer') && links.includes('https://t.me/nomvula_d _blank noopener noreferrer') && links.includes('tel:+27215550147  ') && links.includes(`mailto:${mail('nomvula')}  `), links.join(' | '));
  await shot(A, 'card');
  await A.click('button[name=ct-fav]'); await A.waitForSelector('button[name=ct-fav][aria-pressed=true]');
  await A.click('button[name=ct-back]');
  check('the list has it, with a birthday line and the groups', (await names(A)).join() === 'Nomvula Dlamini' && /Nomvula Dlamini: birthday in 3 days/.test(await A.textContent('[data-birthdays]')) && (await A.$$eval('.ctchips [data-group]', (l) => l.map((x) => x.dataset.group))).join() === 'All,Favourites,Bakers,Family');

  // ---------- from files ----------
  const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'N:Dlamini;Nomvula;;;', 'FN:Nomvula Dlamini', 'TEL;TYPE=CELL:021 555 0147', 'TEL;TYPE=HOME:+27 21 555 0199', `EMAIL;TYPE=HOME:${mail('nomvula.home')}`, 'NOTE:From the old phone', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Khumalo;Zanele;;;', 'FN:Zanele Khumalo', 'TEL;TYPE=CELL:0823334455', `EMAIL:${mail('zanele.k')}`, 'BDAY:1992-11-03', 'CATEGORIES:Friends', `PHOTO;ENCODING=b;TYPE=JPEG:${TINY}`, 'X-SOCIALPROFILE;TYPE=twitter:https://twitter.com/zanele_k', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:2.1', 'N:Kruger-Sithole;Pieter', 'TEL;WORK:+27 11 555 0170', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Khumalo;Zanele;;;', 'TEL;TYPE=CELL:+27 82 333 4455', 'ORG:Signal Hill Studio', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'NOTE:nobody', 'END:VCARD'].join('\r\n');
  await menu(A, 'ct-import');
  await A.setInputFiles('input[name=ct-file]', { name: 'phone.vcf', mimeType: 'text/vcard', buffer: Buffer.from(vcf) });
  await A.waitForSelector('[data-plan]');
  const plan = await A.textContent('[data-plan]');
  check('the file is weighed before anything is kept: two new, one adds to a card here, doubles inside it joined', (await A.getAttribute('[data-new]', 'data-new')) === '2' && (await A.getAttribute('[data-grown]', 'data-grown')) === '1' && /4 contacts in "phone\.vcf"/.test(plan) && /1 left out/.test(plan), plan);
  await shot(A, 'import');
  await A.fill('input[name=ct-import-group]', 'Old phone'); await A.click('button[name=ct-import-run]'); await A.waitForSelector('.ctnote');
  check('and then imported', /2 cards added, 1 that you had got what was new/.test(await A.textContent('.ctnote')) && (await names(A)).join() === 'Nomvula Dlamini,Zanele Khumalo,Pieter Kruger-Sithole', (await names(A)).join());
  let all = await cards(A);
  const nom = all.find((c) => c.first === 'Nomvula'), zan = all.find((c) => c.first === 'Zanele');
  check('the card that was here kept everything and got what the file adds', nom.phones.length === 3 && nom.phones[0].value === '+27 21 555 0147' && nom.emails.length === 2 && nom.org === 'Harbour Bakery' && nom.note === 'Bread on Fridays\nClosed on Mondays\nFrom the old phone' && nom.groups.join() === 'Family,Bakers,Old phone' && nom.fav === true, JSON.stringify(nom));
  check('two entries of one person in the file became one card, with its picture made small', zan.org === 'Signal Hill Studio' && zan.phones.length === 1 && zan.bday === '1992-11-03' && zan.socials[0].kind === 'x' && /^data:image\/jpeg;base64,/.test(zan.photo ?? '') && zan.photo.length < 48000 && zan.groups.join() === 'Friends,Old phone', JSON.stringify({ ...zan, photo: zan.photo?.length }));
  const table = `First Name,Last Name,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Organization Name,Labels\r\nZanele,Khumalo,Work,${mail('zanele.k')},Mobile,082 333 4455,,* myContacts\r\nSipho,Ndlovu,Home,${mail('sipho')},Mobile,+27 83 555 0111,Ndlovu Tours,* myContacts ::: Travel\r\n`;
  await menu(A, 'ct-import'); await A.setInputFiles('input[name=ct-file]', { name: 'google.csv', mimeType: 'text/csv', buffer: Buffer.from(table) }); await A.waitForSelector('[data-plan]');
  check('a table of Google: one new, the other is here already with nothing new', (await A.getAttribute('[data-new]', 'data-new')) === '1' && (await A.getAttribute('[data-same]', 'data-same')) === '1' && !(await A.$('[data-grown]')), await A.textContent('[data-plan]'));
  await A.click('button[name=ct-import-run]'); await A.waitForSelector('.ctnote');
  await menu(A, 'ct-import'); await A.setInputFiles('input[name=ct-file]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('just, some\ntext, here\n') });
  check('a file that is no address book is refused with words', await until(async () => /neither a vCard file/.test((await A.textContent('.ctbox .error').catch(() => '')) ?? '')));
  await A.click('button[name=ct-back]');
  check('four cards now', (await names(A)).join() === 'Nomvula Dlamini,Zanele Khumalo,Pieter Kruger-Sithole,Sipho Ndlovu', (await names(A)).join());
  await shot(A, 'list');

  // ---------- finding ----------
  await A.fill('input[name=ct-search]', '333 44'); check('found by a piece of the number', (await names(A)).join() === 'Zanele Khumalo');
  await A.fill('input[name=ct-search]', 'ndlovu tours'); check('by the company', (await names(A)).join() === 'Sipho Ndlovu');
  await A.fill('input[name=ct-search]', 'zzz'); check('and nobody', await A.isVisible('[data-nothing]')); await A.fill('input[name=ct-search]', '');
  await A.click('.ctchips [data-group="Old phone"]'); check('a group shows its people', (await names(A)).join() === 'Nomvula Dlamini,Zanele Khumalo,Pieter Kruger-Sithole');
  await A.click('.ctchips [data-group="Favourites"]'); check('favourites', (await names(A)).join() === 'Nomvula Dlamini'); await A.click('.ctchips [data-group="All"]');

  // ---------- to files ----------
  await menu(A, 'ct-export');
  check('the export says that its file is not encrypted', await A.isVisible('[data-plainwarn]'));
  await shot(A, 'export');
  const v = await download(A, () => A.click('button[name=ct-export-run]'));
  check('vCard: all four, with the picture', v.name === 'GateCape contacts.vcf' && (v.text.match(/BEGIN:VCARD/g) ?? []).length === 4 && /N:Dlamini;Nomvula;;;/.test(v.text) && /PHOTO;ENCODING=b;TYPE=JPEG:/.test(v.text) && /X-SOCIALPROFILE;TYPE=instagram/.test(v.text) && /CATEGORIES:Family,Bakers,Old phone/.test(v.text), v.name);
  await menu(A, 'ct-export'); await A.selectOption('select[name=ct-export-which]', 'Old phone'); await A.click('button[name=ct-format-google]');
  const g = await download(A, () => A.click('button[name=ct-export-run]'));
  check('a table for Google, of one group', g.name === 'GateCape contacts Old phone.csv' && g.text.split('\r\n').filter(Boolean).length === 4 && /^\ufeffFirst Name,Middle Name,Last Name/.test(g.text) && /Phone 3 - Value/.test(g.text) && !/Sipho/.test(g.text), g.text.slice(0, 200));
  await menu(A, 'ct-export'); await A.click('button[name=ct-format-outlook]');
  const o = await download(A, () => A.click('button[name=ct-export-run]'));
  check('a table for Outlook', /Mobile Phone/.test(o.text) && /Harbour Bakery/.test(o.text) && /Instagram: https:\/\/www\.instagram\.com\/harbour\.bakery/.test(o.text));

  // ---------- a code ----------
  await A.click('.ctrow[data-card="Zanele Khumalo"]'); await A.click('button[name=ct-share]'); await A.waitForSelector('img.ctcode');
  const code = await A.getAttribute('img.ctcode', 'data-code'), png = Buffer.from((await A.getAttribute('img.ctcode', 'src')).split(',')[1], 'base64');
  check('a card as a code: a vCard without the picture', /^BEGIN:VCARD/.test(code) && /FN:Zanele Khumalo/.test(code) && !/PHOTO/.test(code) && png.length > 1000);
  await shot(A, 'code');
  const one = await download(A, () => A.click('button[name=ct-share-file]'));
  check('and as a file of its own, with the picture', one.name === 'Zanele Khumalo.vcf' && /PHOTO/.test(one.text) && (one.text.match(/BEGIN:VCARD/g) ?? []).length === 1);
  await A.click('.ctshare button:has-text("Close")'); await A.click('button[name=ct-back]');
  await menu(A, 'ct-scan'); await A.setInputFiles('input[name=ct-code-picture]', { name: 'code.png', mimeType: 'image/png', buffer: png });
  await A.waitForSelector('[data-from]');
  check('a code is read from a picture into a card to look at, and the same person is noticed', (await A.inputValue('input[name=ct-first]')) === 'Zanele' && (await A.inputValue('input[name=ct-phones-value]')) === '0823334455' && /card for Zanele Khumalo/.test(await A.textContent('[data-twin]')));
  check('nothing is kept before Save', (await cards(A)).length === 4);
  await A.click('button[name=ct-save]'); await A.waitForSelector('.cthead'); await A.click('button[name=ct-back]');
  check('kept as a new card when asked so: a double', (await names(A)).filter((n) => n === 'Zanele Khumalo').length === 2);

  // ---------- the same person twice ----------
  await menu(A, 'ct-doubles'); await A.waitForSelector('[data-double]');
  check('the double is found', (await A.$$('[data-double]')).length === 1 && /2 cards, same mail address/.test(await A.textContent('[data-double]')), await A.textContent('.ctbox .body'));
  await shot(A, 'doubles');
  await A.click('button[name=ct-join-one]'); await A.waitForSelector('[data-nodoubles]'); await A.click('button[name=ct-back]');
  all = await cards(A);
  check('and joined into one card that keeps the picture', all.length === 4 && all.filter((c) => c.first === 'Zanele').length === 1 && !!all.find((c) => c.first === 'Zanele').photo && all.find((c) => c.first === 'Zanele').org === 'Signal Hill Studio');

  // ---------- a person of the messenger ----------
  const P = await page({ viewport: { width: 1000, height: 800 } });
  await signIn(P, `ctp${s}${AT}x.com`); await P.click('.welcome button:has-text("Continue")'); await P.waitForSelector('.sidebar');
  await A.click('.ctbox button[aria-label="Close"]');
  await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]');
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("Contacts")'); await A.fill('input[name=who]', `ctp${s}${AT}x.com`); await A.click('form.row button:has-text("Add")'); await A.waitForSelector('.contacts .contact');
  await open(A); await A.waitForSelector('.ctrow .ctin');
  const pname = await A.getAttribute('.ctrow:has(.ctin)', 'data-card');
  check('somebody of the messenger is in the list by themselves', (await names(A)).length === 5 && !!pname && (await A.$$eval('.ctchips [data-group]', (l) => l.map((x) => x.dataset.group))).includes('GateCape'), pname);
  await A.click('.ctrow:has(.ctin)');
  check('their card: message, call, profile, and a word that details stay with me', await A.isVisible('button[name=ct-message]') && await A.isVisible('button[name=ct-call]') && await A.isVisible('button[name=ct-video]') && await A.isVisible('button[name=ct-profile]') && await A.isVisible('[data-nocard]') && await A.isVisible('[data-ingatecape]'));
  await A.click('button[name=ct-edit]'); await A.click('button[name=ct-add-phones]'); await A.fill('input[name=ct-phones-value]', '+27 72 555 0160'); await A.fill('textarea[name=ct-note]', 'Met at the market'); await A.click('button[name=ct-save]'); await A.waitForSelector('.cthead');
  check('details added to them', (await A.$$eval('.ctfield', (l) => l.map((x) => x.dataset.field))).join() === 'Mobile,Note' && !(await A.$('[data-nocard]')));
  await shot(A, 'person');
  await A.click('button[name=ct-back]');
  check('still one line for them', (await names(A)).length === 5 && (await names(A)).filter((n) => n === pname).length === 1);
  await A.click('.ctrow:has(.ctin)'); await A.click('button[name=ct-message]');
  await A.waitForSelector('.ctbox', { state: 'detached' });
  check('Message leads to the chat with them', await until(async () => (await A.textContent('.chathead').catch(() => '')).includes(pname)), await A.textContent('.chathead').catch(() => 'no chat'));
  // A card to a chat: as a file that other programs open.
  await open(A); await A.click('.ctrow[data-card="Sipho Ndlovu"]'); await A.click('button[name=ct-share]'); await A.click('button[name=ct-share-chat]');
  await A.click(`.forwardpick li[data-chat="${pname}"]`); await A.click('button[name=ct-send]');
  check('a card is sent to a chat', await until(async () => /Sent to /.test((await A.textContent('.ctshare').catch(() => '')) ?? '')));
  await A.click('.ctshare button:has-text("Close")'); await A.click('.ctbox button[name=ct-back]'); await A.click('.ctbox button[aria-label="Close"]');
  check('where it lies as a file', await until(async () => /Sipho Ndlovu\.vcf/.test(await A.textContent('.chat').catch(() => ''))), (await A.textContent('.chat').catch(() => 'no chat'))?.slice(0, 300));
  // ---------- a contact file that lies in a chat ----------
  await A.click('button[name=vcf-open]'); await A.waitForSelector('[data-fileplan]');
  check('my own file in the chat: Add to Contacts says that I have this card already, and offers nothing to add', /Sipho Ndlovu/.test(await A.textContent('.ctfilelist')) && /1 that you have already, with nothing new/.test(await A.textContent('[data-fileplan]')) && !(await A.$('button[name=vcf-add]')));
  await A.click('button[name=vcf-close]');
  await P.click('.convlist li:not(.savedrow)'); await P.click('button:has-text("Accept")', { timeout: 3000 }).catch(() => {});
  await P.click('button[name=vcf-open]'); await P.waitForSelector('[data-fileplan]');
  check('the other person sees who is in the file, and nothing is kept before they say so', /Sipho Ndlovu/.test(await P.textContent('.ctfilelist')) && /1 new card/.test(await P.textContent('[data-fileplan]')) && (await cards(P)).length === 0);
  await shot(P, 'file-in-chat');
  await P.click('button[name=vcf-add]'); await P.waitForSelector('[data-filedone]');
  const taken = await cards(P);
  check('Add to Contacts keeps the card, tied to nobody', taken.length === 1 && taken[0].first === 'Sipho' && !('user' in taken[0]) && !('me' in taken[0]), JSON.stringify(taken).slice(0, 300));
  await P.click('button[name=vcf-show]');
  check('and Show in Contacts opens it', await until(async () => (await P.textContent('.ctbox .cthead [data-name]').catch(() => '')) === 'Sipho Ndlovu'));
  await P.click('.ctbox button[name=ct-back]'); await P.click('.ctbox button[aria-label="Close"]');
  await P.click('.convlist li:not(.savedrow)').catch(() => {}); await P.click('button[name=vcf-open]'); await P.waitForSelector('[data-fileplan]');
  check('opened again, there is nothing more to add', /nothing new/.test(await P.textContent('[data-fileplan]')) && !(await P.$('button[name=vcf-add]')) && (await cards(P)).length === 1);
  await P.click('button[name=vcf-close]');
  // A later file that would add to a card that is here: named line by line, and taken only when ticked.
  await open(A); await A.click('.ctrow[data-card="Sipho Ndlovu"]'); await A.click('button[name=ct-edit]'); await A.click('button[name=ct-add-phones]'); await A.locator('input[name=ct-phones-value]').last().fill('+27 71 555 0177'); await A.click('button[name=ct-save]'); await A.waitForSelector('.cthead');
  await A.click('button[name=ct-share]'); await A.click('button[name=ct-share-chat]'); await A.click('.forwardpick li[data-chat]:not([data-chat="Saved Messages"])'); await A.click('button[name=ct-send]');
  await until(async () => /Sent to /.test((await A.textContent('.ctshare').catch(() => '')) ?? ''));
  await A.click('.ctshare button:has-text("Close")'); await A.click('.ctbox button[name=ct-back]'); await A.click('.ctbox button[aria-label="Close"]');
  await until(async () => (await P.locator('button[name=vcf-open]').count()) === 2);
  await P.locator('button[name=vcf-open]').last().click(); await P.waitForSelector('[data-fileplan]');
  check('a file that would add to a card of mine names the card and the addition, unticked, and offers nothing to add yet', /Sipho Ndlovu would get.*Phone: \+27 71 555 0177/s.test(await P.textContent('[data-grows]')) && !(await P.isChecked('input[name=vcf-grow]')) && !(await P.$('button[name=vcf-add]')), await P.textContent('[data-contactfile]'));
  await shot(P, 'file-adds');
  await P.check('input[name=vcf-grow]'); await P.click('button[name=vcf-add]'); await P.waitForSelector('[data-filedone]');
  check('ticked, the card gets it', (await cards(P)).length === 1 && (await cards(P))[0].phones.some((x) => x.value === '+27 71 555 0177'));
  await P.click('button[name=vcf-close]');
  await P.close();

  // ---------- birthdays in the Calendar ----------
  await A.click('button[title="Menu"]').catch(() => {}); 
  if (!(await A.isVisible('button[name=tool-calendar]'))) { if (!(await A.isVisible('button[title="Menu"]')) && !(await A.isVisible('.menu button[name=menuapps]'))) await A.click('button[aria-label="Back to chats"]'); if (!(await A.isVisible('.menu button[name=menuapps]'))) await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); if (!(await A.isVisible('button[name=tool-calendar]'))) await A.click('button[name=folder-productivity]'); }
  await A.click('button[name=tool-calendar]'); await A.waitForSelector('.modal.calendar[data-ready=true]'); await A.click('button[name=cal-list]');
  const bd = `Nomvula Dlamini: birthday (${soon.getFullYear() - 1988})`;
  check('a birthday of a card is in the Calendar, with the age', await until(async () => await A.isVisible(`[data-item="${bd}"]`), 8000) && /All day/.test(await A.textContent(`[data-item="${bd}"]`)), (await A.$$eval('[data-item]', (l) => l.map((x) => x.dataset.item))).join(' | '));
  await shot(A, 'birthday');
  await A.click(`[data-item="${bd}"]`);
  check('and leads to the card', await until(async () => (await A.textContent('.ctbox .cthead [data-name]').catch(() => '')) === 'Nomvula Dlamini') && !(await A.$('.modal.calendar')));
  await A.click('.ctbox button[name=ct-back]'); await A.click('.ctbox button[aria-label="Close"]');

  // ---------- my own card ----------
  await open(A); await menu(A, 'ct-mine');
  check('my card begins with my name and says that nothing is shared by itself', (await A.inputValue('input[name=ct-first]')).length > 0 && /Nothing is shared before you do that/.test(await A.textContent('[data-from]')));
  await A.click('button[name=ct-add-phones]'); await A.fill('input[name=ct-phones-value]', '+27 60 555 0100'); await A.click('button[name=ct-save]'); await A.waitForSelector('.cthead');
  await A.click('button[name=ct-share]'); await A.waitForSelector('img.ctcode');
  check('and has its code', /TEL;TYPE=CELL:\+27 60 555 0100/.test(await A.getAttribute('img.ctcode', 'data-code')));
  await shot(A, 'my-card');
  await A.click('.ctshare button:has-text("Close")'); await A.click('button[name=ct-back]');
  check('my card is not a line of the list', (await names(A)).length === 5);

  // ---------- another device of mine ----------
  const B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await signIn(B, `ct${s}${AT}x.com`); await B.click('text=Link to my other device');
  const link = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', link); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  check('a device that is linked gets every card', await until(async () => (await cards(B)).length === 6, 40000), String((await cards(B)).length));
  const bz = (await cards(B)).find((c) => c.first === 'Zanele'), az = (await cards(A)).find((c) => c.first === 'Zanele');
  check('as it is, with the picture and my own card', JSON.stringify(bz) === JSON.stringify(az) && !!bz.photo && (await cards(B)).some((c) => c.me) && (await cards(B)).some((c) => c.user && c.note === 'Met at the market'));
  await open(B, true);
  check('on a phone the list fits', (await names(B)).length === 5 && await fits(B)); await shot(B, 'phone-list');
  await B.click('.ctrow[data-card="Nomvula Dlamini"]'); await B.waitForSelector('.cthead'); check('and a card', await fits(B)); await shot(B, 'phone-card');
  await B.click('button[name=ct-edit]'); check('and its form', await fits(B)); await shot(B, 'phone-edit');
  await B.fill('input[name=ct-title]', 'Master baker'); await B.click('button[name=ct-save]'); await B.waitForSelector('.cthead');
  check('a change on one device reaches the other', await until(async () => (await cards(A)).find((c) => c.first === 'Nomvula')?.title === 'Master baker', 30000));
  check('and the open window shows it', await until(async () => (await A.textContent('.ctrow[data-card="Nomvula Dlamini"] .ctline')) === 'Harbour Bakery, Master baker'));
  await A.click('.ctrow[data-card="Pieter Kruger-Sithole"]'); await A.click('button[name=ct-delete]'); await A.click('button[name=ct-delete-yes]'); await A.waitForSelector('.ctnote');
  check('a deletion too', await until(async () => !(await cards(B)).some((c) => c.first === 'Pieter'), 30000) && (await cards(B)).length === 5);
  check('and a card that came from another device is not sent back as a change', await until(async () => (await B.evaluate(async () => (await (await import('/src/lib/contacts/store.ts')).contactDocs.owed()).items.length)) === 0, 20000));

  // ---------- what the server saw ----------
  const leaks = sent.filter((r) => SECRET.some((x) => r.includes(x)));
  check('nothing of a card went anywhere in the clear', leaks.length === 0, leaks.map((l) => l.slice(0, 200)).join('\n'));
  check('nobody of a file was looked up', !sent.some((r) => /\/(directory|users\/(find|search|lookup)|contacts\/match)/.test(r) && /zanele|sipho|nomvula/i.test(r)));
} catch (e) { console.log('FAIL', e.stack ?? e); ok = false; if (process.env.CONTACTS_DEBUG) for (const [i, c] of b.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${process.env.CONTACTS_DEBUG}/fail-${i}.png` }).catch(() => {}); }
console.log('errors', errors);
await b.close();
if (!ok || errors.length) { console.log('FAIL contacts'); process.exit(1); }
console.log(`contacts: all good (${Math.round((Date.now() - s) / 1000)} s)`);
