// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Mail, against mail servers that this test plays itself (e2e/fixtures/mail-servers.mjs). Adding a
// mailbox (wrong and right password, a certificate nobody vouches for, one for another name), the letters of a
// folder, a letter in HTML that tries to run a script and to fetch pictures, links, files, answering, a new letter
// with a file, deleting, moving, searching, STARTTLS, POP3, the password behind the device's check, a phone, and what
// the server's line refuses.
// The at sign of the made-up addresses is written \x40: the check of the public copy takes every address for a real one.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { readFileSync, writeFileSync } from 'node:fs';
import { certificates, imapd, mailbox, oauthd, pop3d, smtpd } from './fixtures/mail-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const req = createRequire(new globalThis.URL('../apps/web/package.json', import.meta.url));
const PostalMime = (await import(req.resolve('postal-mime'))).default;
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS;
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();

// Something that counts who fetches a picture from it.
const hits = [];
const tracker = await new Promise((r) => { const t = createServer((q, a) => { hits.push(q.url); a.end('x'); }); t.listen(0, '127.0.0.1', () => r(t)); });
const TRACK = `http://127.0.0.1:${tracker.address().port}`;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const LETTERS = [
  `From: =?UTF-8?B?${Buffer.from('Ben M\u00fcller').toString('base64')}?= <ben\x40example.org>\nTo: ann\x40example.org\nSubject: =?UTF-8?B?${Buffer.from('Gr\u00fc\u00dfe aus K\u00f6ln').toString('base64')}?=\nDate: Mon, 21 Dec 2026 09:30:00 +0000\nMessage-ID: <one\x40example.org>\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: 8bit\n\nHallo Ann,\nsch\u00f6ne Gr\u00fc\u00dfe! See https://example.org/photos?id=1 for the pictures.\n.a line that starts with a dot\nBen\n`,
  `From: "Your Bank" <service\x40bank.example>\nTo: ann\x40example.org, carl\x40example.org\nCc: dora\x40example.org\nReply-To: desk\x40elsewhere.example\nSubject: Please confirm your account\nDate: Tue, 22 Dec 2026 10:00:00 +0000\nMessage-ID: <two\x40bank.example>\nMIME-Version: 1.0\nContent-Type: multipart/related; boundary="rel"\n\n--rel\nContent-Type: multipart/alternative; boundary="alt"\n\n--alt\nContent-Type: text/html; charset=utf-8\n\n<html><head><style>body{background:url(${TRACK}/style.png)}</style><script>parent.__pwned=1;top.__pwned=1</script></head><body onload="parent.__pwned=2"><p id="hello">Dear customer, <b>please confirm</b>.</p><img src="${TRACK}/pixel.gif" width="1" height="1"><img src="x" onerror="parent.__pwned=3"><img id="logo" src="cid:logo@bank"><div style="background-image:url('${TRACK}/bg.png')">soon</div><a id="bad" href="http://evil.example/login?next=1">https://bank.example/login</a> <a href="javascript:parent.__pwned=4">click</a> <a href="mailto:help\x40bank.example">write us</a><form action="${TRACK}/form"><input name="password"><button>Send</button></form><iframe src="${TRACK}/frame"></iframe><svg><image href="${TRACK}/svg.png"/></svg><link rel="stylesheet" href="${TRACK}/sheet.css"><meta http-equiv="refresh" content="0;url=${TRACK}/refresh"></body></html>\n\n--alt--\n--rel\nContent-Type: image/png\nContent-ID: <logo@bank>\nContent-Disposition: inline; filename="logo.png"\nContent-Transfer-Encoding: base64\n\n${PNG}\n--rel--\n`,
  `From: Carl <carl\x40example.org>\nTo: Ann <ann\x40example.org>\nSubject: The notes\nDate: Wed, 23 Dec 2026 11:00:00 +0000\nMessage-ID: <three\x40example.org>\nMIME-Version: 1.0\nContent-Type: multipart/mixed; boundary="mix"\n\n--mix\nContent-Type: text/plain; charset=utf-8\n\nHere are the notes about the harbour.\n\n--mix\nContent-Type: text/plain; name="notes.txt"\nContent-Disposition: attachment; filename="notes.txt"\nContent-Transfer-Encoding: base64\n\n${Buffer.from('the notes of the meeting').toString('base64')}\n--mix\nContent-Type: application/octet-stream\nContent-Disposition: attachment; filename*=UTF-8''setup%E2%80%8B.exe%20\nContent-Transfer-Encoding: base64\n\nTVqQAAMAAAAE\n--mix\nContent-Type: text/calendar; method=REQUEST; charset=utf-8\n\nBEGIN:VCALENDAR\nVERSION:2.0\nMETHOD:REQUEST\nBEGIN:VEVENT\nUID:harbour-walk-1\nDTSTART:20270412T090000Z\nDTEND:20270412T100000Z\nSUMMARY:Harbour walk\nEND:VEVENT\nEND:VCALENDAR\n--mix--\n`,
];
const cert = certificates();
const box = mailbox(LETTERS), imap = await imapd(box, cert.good), smtp = await smtpd(box, cert.good);
const imapStart = await imapd(box, cert.good, true, { noMove: true }), smtpStart = await smtpd(box, cert.good, true);
const alone = await imapd(box, cert.alone), other = await imapd(box, cert.other);
for (const n of ['Trips', 'Trips/North', 'Trips/North/2025', 'Trips/Bike', 'Club/Bills']) box.folders.set(n, []);
const popBox = mailbox(LETTERS), pop = await pop3d(popBox, cert.good), popStart = await pop3d(popBox, cert.good, true), popSmtp = await smtpd(popBox, cert.good);
const port = (srv) => srv.address().port;

const b = await chromium.launch();
const mk = async (email, opts) => {
  const ctx = await b.newContext({ acceptDownloads: true, ...opts });
  // The authority of the played servers: only a development build reads it.
  await ctx.addInitScript((root) => localStorage.setItem('mail-test-root', root), cert.root);
  const p = await ctx.newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
// A device with a fingerprint or face check that gives a key (PRF).
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-office]'); await p.click('button[name=tool-mail]');
};
/** Fills the form of a mailbox. */
const setup = async (p, o) => {
  await p.waitForSelector('[data-mailsetup], [data-mailkinds]'); if (await p.$('[data-mailkinds]')) await p.click('button[name=mail-at-other]');
  await p.waitForSelector('[data-mailsetup]');
  await p.fill('input[name=mail-address]', o.address ?? 'ann\x40example.org');
  await p.fill('[data-mailsetup] input[name=mail-password]', o.password);
  if (!(await p.$('select[name=mail-kind]'))) await p.click('button[name=mail-details]');
  if (o.kind) await p.selectOption('select[name=mail-kind]', o.kind);
  await p.selectOption('select[name=mail-insecurity]', o.inStart ? 'starttls' : 'tls'); await p.selectOption('select[name=mail-outsecurity]', o.outStart ? 'starttls' : 'tls');
  await p.fill('input[name=mail-inhost]', '127.0.0.1'); await p.fill('input[name=mail-inport]', String(o.in));
  await p.fill('input[name=mail-outhost]', '127.0.0.1'); await p.fill('input[name=mail-outport]', String(o.out));
  await p.fill('input[name=mail-user]', 'ann\x40example.org');
  if (o.keep === false) await p.uncheck('input[name=mail-keep]');
  await p.click('button[name=mail-save]');
};
const bookOf = (p) => p.evaluate(async () => (await import('/src/lib/mail/store.ts')).loadBook());
const rows = (p) => p.$$eval('button[name=mail-row]', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const alert = (p) => p.$eval('[role=alert]', (e) => e.textContent).catch(() => '');
const MASTER = 'lamp otter cobalt ferry';
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) { if (true) { await p.click('.vaskbox button[name=vault-face]'); return; } await p.click('.vaskbox button[name=vault-use-password]'); } await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const reset = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });

// ---------- a mailbox with IMAP ----------
const ann = await mk(`mail-ann-${s}@example.com`, { viewport: { width: 1300, height: 860 } });
await guard(ann);
// The development server reloads the page once when it meets a new package; that must not fall into a step.
await ann.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await ann.waitForTimeout(2000); await ann.waitForSelector('.sidebar');
await ann.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
await tool(ann);
await ann.waitForSelector('[data-mailkinds]'); if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-kinds.png` });
await ann.click('button[name=mail-at-other]'); await ann.waitForSelector('[data-mailsetup]');
check('with no mailbox, Mail opens on the form for one', true);
// Mailboxes that cannot work are said so before a password is typed.
await ann.fill('input[name=mail-address]', 'someone\x40outlook.com'); await ann.press('input[name=mail-address]', 'Tab');
check('an Outlook address is sent to the sign-in at Microsoft, with no password field', /window of Microsoft opens/.test(await ann.textContent('[data-mailhint]')) && !(await ann.$('[data-mailno]')) && !(await ann.$('input[name=mail-password]')) && /Sign in with Microsoft/.test(await ann.textContent('button[name=mail-save]')));
await ann.fill('input[name=mail-address]', 'someone\x40gmail.com'); await ann.press('input[name=mail-address]', 'Tab');
check('Gmail gets the hint about an app password', /app password/.test(await ann.textContent('[data-mailhint]')));
check('with a link to the page that makes one, and the steps', (await ann.getAttribute('[data-mailhow] a', 'href')) === 'https://myaccount.google.com/apppasswords' && (await ann.getAttribute('[data-mailhow] a', 'target')) === '_blank' && /noopener/.test(await ann.getAttribute('[data-mailhow] a', 'rel')) && (await ann.locator('[data-mailhow] li').count()) === 3 && /2-Step Verification/.test(await ann.textContent('[data-mailhow]')));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-app-password.png` });

// A certificate that nobody vouches for, and one for another name: nothing is sent.
await setup(ann, { password: box.password, in: port(alone), out: port(smtp) });
check('a certificate signed by nobody known is refused', await until(async () => /certificate.*signed by nobody/i.test(await alert(ann))));
await setup(ann, { password: box.password, in: port(other), out: port(smtp) });
check('a certificate for another name is refused', await until(async () => /certificate.*another name/i.test(await alert(ann))));
check('and no password went to those servers', box.seen.logins.length === 0);
await setup(ann, { password: 'wrong', in: port(imap), out: port(smtp) });
check('a wrong password is said, with the words of the mail server', await until(async () => /did not accept.*wrong name or password/i.test(await alert(ann))));
check('with a Vault the password is kept there unless one says no', await ann.isChecked('input[name=mail-keep]'));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-keep-vault.png` });
await setup(ann, { password: box.password, in: port(imap), out: port(smtp) });
await unlock(ann);
await ann.waitForSelector('button[name=mail-row]');
const bookAnn = () => ann.evaluate(async () => (await import('/src/lib/mail/store.ts')).loadBook());
{ const a = (await bookAnn()).accounts[0]; check('the password is in the Vault, and here is only the name of its entry', !!a.vault && !a.sealed && !(await bookAnn()).safe); }
check('the password arrived as it was typed, encrypted', box.seen.logins.filter((l) => l.password === box.password).length >= 2 && box.seen.logins.every((l) => l.secure));
let r = await rows(ann);
check('the newest letter is on top, names and subjects are readable', r.length === 3 && /^Carl .*The notes/.test(r[0]) && /^Your Bank/.test(r[1]) && /^Ben M\u00fcller .*Gr\u00fc\u00dfe aus K\u00f6ln/.test(r[2]));
check('all are new', (await ann.$$('button[name=mail-row].new')).length === 3);
check('the folders are there, with the one in other letters', (await ann.$$eval('button[name=mail-folder]', (f) => f.map((x) => x.innerText.trim()))).join() === 'Inbox,Sent,Trash,B\u00fcro,Club,Trips');
// Folders in folders: one closed row that opens, at any depth; what is open is kept.
{
  const tree = () => ann.$$eval('.mlbranch', (l) => l.map((x) => '-'.repeat(Number(x.dataset.deep)) + x.innerText.trim()).slice(3).join());
  const fold = (name, what) => ann.click(`button[name=mail-fold][aria-label="${what} the folder ${name}"]`);
  await ann.click('button[name=mail-folder]:has-text("Club")');
  check('a folder without letters opens at a press, and the inbox stays', (await tree()) === 'B\u00fcro,Club,-Bills,Trips' && /^Inbox/.test(await ann.textContent('.mlwin > header b')));
  await fold('Trips', 'Open'); await fold('North', 'Open');
  check('the arrow opens, at any depth', (await tree()) === 'B\u00fcro,Club,-Bills,Trips,-Bike,-North,--2025', await tree());
  if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-tree.png` });
  await ann.click('button[name=mail-folder]:has-text("2025")'); await ann.waitForSelector('[data-nomail]');
  check('a folder deep inside shows its letters, with its whole path above', /^Trips \/ North \/ 2025/.test(await ann.textContent('.mlwin > header b')) && box.seen.commands.some((c) => /SELECT.*Trips\/North\/2025/.test(c)));
  await fold('Trips', 'Close');
  check('closed again it is one row, marked as the one that holds the open folder', (await tree()) === 'B\u00fcro,Club,-Bills,Trips' && !!(await ann.$('.mlbranch.in:has-text("Trips")')));
  check('what is open is kept, encrypted and not in the open', await until(async () => (await ann.evaluate(async () => Object.values(await (await import('/src/lib/storage.ts')).secureGet('mailtree')).flat().length)) === 2) && !(await ann.evaluate(() => JSON.stringify(localStorage))).includes('Trips'));
  await ann.click('button[name=mail-folder][data-role=inbox]'); await ann.waitForSelector('button[name=mail-row]');
}
// The borders of the columns.
{
  const widths = () => ann.$eval('.mlbody', (x) => [...x.children].slice(0, 3).map((c) => Math.round(c.getBoundingClientRect().width)));
  const drag = async (n, by) => { const g = await (await ann.$(`[data-grip="${n}"]`)).boundingBox(); await ann.mouse.move(g.x + 5, g.y + 300); await ann.mouse.down(); await ann.mouse.move(g.x + 5 + by / 2, g.y + 310); await ann.mouse.move(g.x + 5 + by, g.y + 300); await ann.mouse.up(); };
  const first = await widths(); await drag(0, 60); await drag(1, -100); const then = await widths();
  check('a border that is dragged makes its column wider or narrower', then[0] === first[0] + 60 && then[1] === first[1] - 100 && then.reduce((a, b) => a + b) === first.reduce((a, b) => a + b), `${first} ${then}`);
  await drag(0, 2000); const most = await widths(); await drag(1, -2000); const least = await widths();
  check('no column goes away', most[0] < 400 && least[1] === 200 && least[2] > 300, `${most} ${least}`);
  if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-columns.png` });
  check('the widths are kept', (await ann.evaluate(() => localStorage.getItem('capetown.mailcols'))) === `${least[0]} 200`);
  await ann.dblclick('[data-grip="0"]'); await ann.dblclick('[data-grip="1"]');
  check('a double click brings the usual width back', (await widths()).join() === first.join() && (await ann.evaluate(() => localStorage.getItem('capetown.mailcols'))) === null, (await widths()).join());
}
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-list.png` });
check('a wide window keeps its list as it was', (await ann.$$eval('.mlface, .mlpre, .mlmark, .mlbar, button[name=mail-select]', (l) => l.filter((e) => e.getBoundingClientRect().width > 0).length)) === 0 && await ann.isVisible('button[name=mail-refresh]'));

// ---------- a letter that tries everything ----------
await ann.click('button[name=mail-row][data-id="2"]');
await ann.waitForSelector('iframe[name=mail-frame]');
const frame = ann.frame({ name: 'mail-frame' });
await frame.waitForSelector('p');
check('the text of the letter is shown', /Dear customer/.test(await frame.textContent('body')));
await ann.waitForTimeout(600);
check('no script of the letter ran', await ann.evaluate(() => window.__pwned === undefined));
check('nothing in it can run or load', await frame.evaluate(() => !document.querySelector('script,form,input,iframe,svg,link,style:not(head > style),[onload],[onerror]') && ![...document.querySelectorAll('*')].some((e) => /url\(/.test(e.getAttribute('style') ?? ''))));
check('the picture inside the letter is shown', await frame.$eval('img[src^="data:image/png"]', (i) => i.complete && i.naturalWidth === 1));
check('nothing was fetched from the sender', hits.length === 0);
check('the person is told about the pictures', /pictures from other sites were not loaded/.test(await ann.textContent('[data-blocked]')));
await frame.click('a:has-text("bank.example/login")');
check('a link says where it really leads before it opens', (await ann.getAttribute('[data-linkhost]', 'data-linkhost')) === 'evil.example' && /Open evil\.example/.test(await ann.textContent('button[name=mail-linkyes]')));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-link.png` });
await ann.click('.mlask button.secondary');
check('a link that would run something is no link', await frame.$eval('a:has-text("click")', (a) => !a.hasAttribute('href')));
check('opening the letter marked it as read on the server', await until(() => box.folders.get('INBOX')[1].flags.has('\\Seen')) && (await ann.$$('button[name=mail-row].new')).length === 2);
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-letter.png` });

// ---------- files ----------
await ann.click('button[name=mail-row][data-id="3"]');
await ann.waitForSelector('button[name=mail-file]');
check('the files of a letter are listed', (await ann.$$eval('button[name=mail-file]', (f) => f.map((x) => x.innerText.replace(/\s+/g, ' ')))).join('|').startsWith('notes.txt 24 B|setup.exe 9 B|file 3 '));
const [dl] = await Promise.all([ann.waitForEvent('download'), ann.click('button[name=mail-file]:has-text("notes.txt")')]);
check('a file is saved as it was sent', dl.suggestedFilename() === 'notes.txt' && (await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8')) === 'the notes of the meeting');
// An invitation in the letter: what it holds is shown first, and it comes into the calendar only when asked.
await ann.click('button[name=mail-ics]'); await ann.waitForSelector('.calfile[data-ready=true]');
check('an invitation in a letter offers Add to Calendar and shows what it holds', /Harbour walk/.test(await ann.textContent('.icslist')) && (await ann.getAttribute('.icssum', 'data-new')) === '1');
await ann.click('button[name=ics-add]'); await ann.waitForSelector('.icsdone'); await ann.click('button[name=ics-close]');
await ann.click('button[name=mail-ics]'); await ann.waitForSelector('.calfile[data-ready=true]');
check('opened again, it is in the calendar already', (await ann.getAttribute('.icssum', 'data-same')) === '1' && !(await ann.$('button[name=ics-add]')));
await ann.click('button[name=ics-close]');
await ann.click('button[name=mail-file]:has-text("setup.exe")');
check('a program is saved only after a warning', /can run a program/.test(await ann.textContent('.mlask')));
await ann.click('.mlask button.secondary');
// The Disk: a file of a letter goes there, and from there into a letter.
const making = ann.evaluate(async () => { const d = await import('/src/lib/disk/disk.ts'); return !!(await d.makeDisk()).open; }); await unlock(ann);
check('a Disk is made', await making);
await ann.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock());
await ann.click('button[name=mail-file-disk][aria-label="Save notes.txt to the Disk"]'); await unlock(ann); await ann.waitForSelector('.dfwin[data-diskdir="/"]');
await ann.click('button[name=diskfiles-save]');
check('a file of a letter is saved to the Disk', (await (await ann.waitForSelector('[data-mailondisk]')).textContent()) === 'Saved on the Disk: /notes.txt');
await ann.click('button[name=mail-file-disk][aria-label="Save setup.exe to the Disk"]');
check('a program goes to the Disk only after the same warning', /can run a program/.test(await ann.textContent('.mlask')) && !(await ann.$('.dfwin')));
await ann.click('button[name=mail-fileyes]'); await ann.waitForSelector('.dfwin[data-diskdir="/"]'); await ann.click('button[name=diskfiles-save]'); await ann.waitForSelector('[data-mailondisk]:has-text("/setup.exe")');
// The Vault answers for its key by itself only for some seconds after it was opened; on a slow machine it asks again.
const reading = ann.evaluate(async () => (await (await import('/src/lib/disk/files.ts')).diskNow()).items.map((i) => `${i.name} ${i.mime}`).sort().join('|'));
if (await Promise.race([reading.then(() => false), ann.waitForSelector('.vaskbox', { timeout: 60_000 }).then(() => true, () => false)])) await unlock(ann);
const kinds = await reading;
check('the kind that the sender named is not kept', kinds === 'notes.txt application/octet-stream|setup.exe application/octet-stream', kinds);

// ---------- answering ----------
await ann.click('button[name=mail-reply]');
await ann.waitForSelector('[data-mailwrite]');
check('the answer goes to the sender, with the subject and the quoted text', !(await ann.$('[data-mailaway]')) && (await ann.inputValue('input[name=mail-to]')) === 'Carl <carl\x40example.org>' && (await ann.inputValue('input[name=mail-subject]')) === 'Re: The notes' && /wrote:\n> Here are the notes about the harbour\./.test(await ann.inputValue('textarea[name=mail-text]')));
await ann.fill('textarea[name=mail-text]', `Thank you, Carl.\n.one dot\n..two dots\n${await ann.inputValue('textarea[name=mail-text]')}`);
await ann.click('button[name=mail-send]');
check('the answer is sent', await until(() => smtp.got.length === 1) && await until(async () => /The letter is sent\./.test(await ann.textContent('.mlnote').catch(() => ''))));
let m = await PostalMime.parse(smtp.got[0].raw);
check('it arrives whole: sender, receiver, thread and text', smtp.got[0].from === 'ann\x40example.org' && smtp.got[0].to.join() === 'carl\x40example.org' && m.inReplyTo === '<three\x40example.org>' && m.subject === 'Re: The notes' && m.text.startsWith('Thank you, Carl.\n.one dot\n..two dots\n') && m.text.includes('> Here are the notes'));
check('it names neither the program nor the time zone', !/user-agent|x-mailer|gatecape|capetown/i.test(smtp.got[0].raw.toString()) && /^Date: .* \+0000$/m.test(smtp.got[0].raw.toString()));
check('a copy lies in Sent, and the letter is marked as answered', await until(() => box.folders.get('Sent').length === 1 && box.folders.get('INBOX')[2].flags.has('\\Answered')) && box.folders.get('Sent')[0].raw.equals(smtp.got[0].raw));

// Reply to all: everybody but oneself.
await ann.click('button[name=mail-row][data-id="2"]'); await ann.waitForSelector('iframe[name=mail-frame]');
await ann.click('button[name=mail-replyall]');
check('an answer that the letter sends elsewhere than to its sender says so', /goes to desk\x40elsewhere\.example, not to the sender\u2019s address service\x40bank\.example/.test(await ann.textContent('[data-mailaway]').catch(() => '')));
check('an answer to all leaves oneself out', (await ann.inputValue('input[name=mail-to]')) === 'desk\x40elsewhere.example' && (await ann.inputValue('input[name=mail-cc]')) === 'carl\x40example.org, dora\x40example.org');
check('a letter that came in HTML only is quoted by its words', /wrote:\n> Dear customer, please confirm\./.test(await ann.inputValue('textarea[name=mail-text]')) && !/pwned|<p|url\(/.test(await ann.inputValue('textarea[name=mail-text]')));
await ann.click('button[name=mail-attach-disk]'); await ann.waitForSelector('.dfwin[data-diskdir="/"]'); await ann.click('.dfwin [data-entry="notes.txt"]'); await ann.click('button[name=diskfiles-open]');
check('a file of the Disk is put into a letter, and the key is not asked for again', /notes\.txt.*24 B/.test((await (await ann.waitForSelector('[data-mailattached]')).innerText()).replace(/\s+/g, ' ')) && !(await ann.$('.vaskbox')));
await ann.click('button[name=mail-writeclose]'); await ann.click('button[name=mail-leave]');

// ---------- a new letter with a file ----------
await ann.click('button[name=mail-write]');
await ann.fill('input[name=mail-to]', 'Dora K\u00f6nig <dora\x40example.org>, nobody\x40example.org');
await ann.fill('input[name=mail-subject]', 'Fr\u00fchst\u00fcck am Hafen \u2013 morgen?');
await ann.fill('textarea[name=mail-text]', 'Liebe Dora,\nkommst du morgen zum Fr\u00fchst\u00fcck?\n\nAnn');
writeFileSync('/tmp/e2e-mail-plan.bin', Buffer.from(Array.from({ length: 5000 }, (_x, i) => i % 256)));
await ann.setInputFiles('input[name=mail-files]', [{ name: 'Pl\u00e4ne f\u00fcr morgen.bin', mimeType: 'application/octet-stream', buffer: Buffer.from(Array.from({ length: 5000 }, (_x, i) => i % 256)) }]);
await ann.waitForSelector('[data-mailattached]');
await ann.click('button[name=mail-send]');
check('an address the mail server does not take is said, and nothing is sent', await until(async () => /does not send to nobody@example\.org.*no such mailbox/i.test(await alert(ann))) && smtp.got.length === 1);
await ann.fill('input[name=mail-to]', 'Dora K\u00f6nig <dora\x40example.org>');
await ann.click('button[name=mail-copies]'); await ann.fill('input[name=mail-bcc]', 'secret\x40example.org');
await ann.click('button[name=mail-send]');
check('the letter with the file is sent', await until(() => smtp.got.length === 2));
m = await PostalMime.parse(smtp.got[1].raw);
check('other letters and the file arrive as they were', m.subject === 'Fr\u00fchst\u00fcck am Hafen \u2013 morgen?' && m.to[0].name === 'Dora K\u00f6nig' && m.text.includes('zum Fr\u00fchst\u00fcck?') && m.attachments.length === 1 && m.attachments[0].filename === 'Pl\u00e4ne f\u00fcr morgen.bin' && Buffer.from(m.attachments[0].content).equals(Buffer.from(Array.from({ length: 5000 }, (_x, i) => i % 256))));
check('the hidden copy goes to the server and is not written in the letter', smtp.got[1].to.join() === 'dora\x40example.org,secret\x40example.org' && !/secret@example\.org/.test(smtp.got[1].raw.toString()));
check('no line of a letter is longer than mail servers take', smtp.got.every((g) => g.raw.toString('latin1').split('\r\n').every((l) => l.length <= 998)));

// ---------- folders, moving, deleting, searching ----------
await ann.click('button[name=mail-folder][data-role=sent]');
check('Sent shows whom the letters went to', await until(async () => { const x = await rows(ann); return x.length === 2 && /^To: Dora K\u00f6nig/.test(x[0]) && /^To: Carl/.test(x[1]); }));
await ann.click('button[name=mail-folder][data-role=inbox]'); await ann.waitForSelector('button[name=mail-row][data-id="1"]');
await ann.click('button[name=mail-row][data-id="1"]'); await ann.waitForSelector('.mltext');
check('a letter of plain text keeps its lines, also one that starts with a dot', /sch\u00f6ne Gr\u00fc\u00dfe!/.test(await ann.textContent('.mltext')) && /\n\.a line that starts with a dot\n/.test(await ann.textContent('.mltext')));
await ann.click('.mltext button.link');
check('a web address in plain text asks first too', (await ann.getAttribute('[data-linkhost]', 'data-linkhost')) === 'example.org');
await ann.click('.mlask button.secondary');
await ann.selectOption('select[name=mail-move]', { label: 'B\u00fcro' });
check('a letter is moved to another folder', await until(() => box.folders.get('B\u00fcro').length === 1 && box.folders.get('INBOX').length === 2) && await until(async () => (await rows(ann)).length === 2));
await ann.click('button[name=mail-row][data-id="2"]'); await ann.waitForSelector('iframe[name=mail-frame]');
await ann.click('button[name=mail-flag]');
check('a star is set on the server', await until(() => box.folders.get('INBOX')[0].flags.has('\\Flagged')));
await ann.click('button[name=mail-delete]');
check('Delete moves a letter to the trash', await until(() => box.folders.get('Trash').length === 1 && box.folders.get('INBOX').length === 1));
await ann.click('button[name=mail-folder][data-role=trash]'); await ann.waitForSelector('button[name=mail-row]');
await ann.click('button[name=mail-row]'); await ann.waitForSelector('iframe[name=mail-frame]');
await ann.click('button[name=mail-delete]');
check('in the trash it asks, because it is for good', /for good/.test(await ann.textContent('.mlask')));
await ann.click('button[name=mail-yes]');
check('and then the letter is gone', await until(() => box.folders.get('Trash').length === 0) && await until(async () => !!(await ann.$('[data-nomail]'))));
await ann.click('button[name=mail-folder][data-role=sent]'); await ann.waitForSelector('button[name=mail-row]');
await ann.fill('input[name=mail-find]', 'Fr\u00fchst\u00fcck'); await ann.press('input[name=mail-find]', 'Enter');
check('searching asks the mail server, also in other letters', await until(async () => { const x = await rows(ann); return x.length === 1 && /Dora/.test(x[0]); }));
await ann.fill('input[name=mail-find]', 'nothing like this'); await ann.press('input[name=mail-find]', 'Enter');
check('and says when nothing is found', await until(async () => /No letter with these words/.test(await ann.textContent('[data-nomail]').catch(() => ''))));

// A letter that arrives while Mail is open.
await ann.click('button[name=mail-folder][data-role=inbox]'); await ann.waitForSelector('button[name=mail-row]');
box.folders.get('INBOX').push(box.put('From: eva\x40example.org\nTo: ann\x40example.org\nSubject: Just arrived\nDate: Thu, 24 Dec 2026 12:00:00 +0000\n\nHello.\n'));
await ann.click('button[name=mail-refresh]');
check('a new letter shows after a look', await until(async () => /Just arrived/.test((await rows(ann))[0] ?? '')));

// ---------- the password in the Vault ----------
await ann.click('button[name=mail-close]');
const kept = await ann.evaluate(() => new Promise((res) => { const q = indexedDB.databases().then(async (dbs) => { let all = ''; for (const d of dbs) { const db = await new Promise((r) => { const o = indexedDB.open(d.name); o.onsuccess = () => r(o.result); }); for (const st of db.objectStoreNames) { const vals = await new Promise((r) => { const g = db.transaction(st).objectStore(st).getAll(); g.onsuccess = () => r(g.result); }); all += JSON.stringify(vals, (_k, v) => (v instanceof Uint8Array ? Array.from(v).map((c) => String.fromCharCode(c)).join('') : v instanceof ArrayBuffer ? Array.from(new Uint8Array(v)).map((c) => String.fromCharCode(c)).join('') : v)); } } res(all + JSON.stringify({ ...localStorage, 'mail-test-root': '' })); }); void q; }));
check('the password is nowhere on the device in the clear', !kept.includes('right p') && !kept.includes(box.password));
const before = box.seen.logins.length;
await ann.click('button[name=tool-mail]');
await ann.waitForSelector('[data-mailchoose], button[name=mail-account]');
await ann.waitForTimeout(500);
check('opening Mail connects to nothing and asks for nothing', box.seen.logins.length === before && !(await ann.$('[data-mailcheck], [data-mailpass]')));
await ann.click('button[name=mail-account]'); await ann.waitForSelector('.vaskbox');
check('a press on the mailbox asks for the Vault, and nothing goes out before', box.seen.logins.length === before);
await unlock(ann);
check('and opens it with the password from there', await until(async () => (await rows(ann)).length === 2) && box.seen.logins.length > before && box.seen.logins.at(-1).password === box.password);
// A letter from a card of Contacts: Mail opens, and once a mailbox is chosen, a new letter to that address.
{
  await ann.click('button[name=mail-close]'); await ann.click('button[name=folderback]'); await ann.click('button[name=folder-productivity]'); await ann.click('button[name=tool-contacts]'); await ann.waitForSelector('.ctbox');
  await ann.click('button[name=ct-new]'); await ann.fill('input[name=ct-first]', 'Carl'); await ann.click('button[name=ct-add-emails]'); await ann.fill('input[name=ct-emails-value]', 'carl\x40example.org'); await ann.click('button[name=ct-save]'); await ann.waitForSelector('.cthead [data-name]');
  const logins = box.seen.logins.length;
  await ann.click('button[name=ct-mail]'); await ann.waitForSelector('[data-mailchoose]');
  check('Mail on a card opens Mail, which still connects to nothing by itself', /write to carl.example\.org from/.test(await ann.textContent('[data-mailchoose]')) && !(await ann.$('.ctbox')) && box.seen.logins.length === logins);
  await ann.click('button[name=mail-account]'); await ann.waitForSelector('.vaskbox, input[name=mail-to]'); if (await ann.$('.vaskbox')) await unlock(ann);
  await ann.waitForSelector('input[name=mail-to]');
  check('and with the mailbox chosen, a new letter to that address', (await ann.inputValue('input[name=mail-to]')) === 'carl\x40example.org');
  await ann.click('button[name=mail-writeclose]');
}
await ann.click('button[name=mail-close]');
// An entry of the Vault goes only to the user and the servers that it was kept for, whatever the list of mailboxes says.
await reset();
const outPort = (await bookAnn()).accounts[0].out.port, tried = box.seen.logins.length;
await ann.evaluate(async () => { const st = await import('/src/lib/mail/store.ts'); await st.change((b) => { b.accounts[0].out.port = 2; }); });
await ann.click('button[name=tool-mail]'); await ann.click('button[name=mail-account]'); await unlock(ann); await ann.waitForSelector('[data-mailpass]');
check('a password kept for other servers is not sent', /kept for other servers/.test(await ann.textContent('[data-mailpass] [role=alert]')) && box.seen.logins.length === tried);
await ann.click('button[name=mail-boxclose]'); await ann.click('button[name=mail-close]');
// A password that is in the Vault already is chosen there: its entry becomes the one of this mailbox, and nothing is asked twice.
const own = await ann.evaluate(async ([port, password, m]) => {
  const st = await import('/src/lib/mail/store.ts'), v = await import('/src/lib/vault/vault.ts');
  await v.checkHere(); await v.openByPassword(m);
  for (const i of v.list()) if (i.kind === 'password') await v.remove(i.id);
  const id = await v.save({ kind: 'password', name: 'My own note of the mailbox', user: (await st.loadBook()).accounts[0].user, secret: password }); v.lock();
  await st.change((b) => { b.accounts[0].out.port = port; delete b.accounts[0].vault; });
  return id;
}, [outPort, box.password, MASTER]);
await ann.click('button[name=tool-mail]').catch(() => {}); await ann.click('button[name=mail-account]'); await ann.waitForSelector('[data-mailpass]');
await ann.click('button[name=mail-pickvault]'); await unlock(ann); await ann.waitForSelector('.vpick');
check('the list to choose from shows no password', !(await ann.textContent('.vpick')).includes(box.password) && /Fits/.test(await ann.textContent('[data-pick="My own note of the mailbox"]')));
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-choose-vault.png` });
await ann.click('[data-pick="My own note of the mailbox"]'); await ann.click('button[name=mail-go]');
check('the chosen password opens the mailbox', await until(async () => (await rows(ann)).length === 2));
check('and its entry is remembered for the mailbox, with no second question', await until(async () => (await bookAnn()).accounts[0].vault === own) && !(await ann.$('.vaskbox')));
// One that is not in the Vault yet is typed right there: it is kept, and used at once.
await ann.evaluate(async (m) => {
  const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); for (const i of v.list()) if (i.kind === 'password') await v.remove(i.id); v.lock();
  await (await import('/src/lib/mail/store.ts')).change((b) => { delete b.accounts[0].vault; });
}, MASTER);
await ann.click('button[name=mail-close]'); await ann.click('button[name=tool-mail]'); await ann.click('button[name=mail-account]'); await ann.waitForSelector('[data-mailpass]');
await ann.click('button[name=mail-pickvault]'); await unlock(ann); await ann.click('button[name=vault-pickadd]');
check('a new entry knows the name and the user already', (await ann.inputValue('input[name=vault-newname]')) === 'Mail ann\x40example.org' && (await ann.inputValue('input[name=vault-newuser]')) === 'ann\x40example.org' && await ann.isDisabled('button[name=vault-newsave]'));
await ann.fill('input[name=vault-newname]', 'Made on the way'); await ann.fill('input[name=vault-newsecret]', box.password);
if (SHOTS) await ann.screenshot({ path: `${SHOTS}/mail-new-vault.png` });
// The Vault shut itself meanwhile: it asks again, and what was typed is still there.
await ann.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock());
await ann.click('button[name=vault-newsave]'); await ann.click('.vaskbox button[name=vault-face]');
await ann.waitForSelector('[data-picknew]', { state: 'detached' }); await ann.click('button[name=mail-go]');
check('the new password opens the mailbox', await until(async () => (await rows(ann)).length === 2));
const made = await ann.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const l = v.list().filter((i) => i.name === 'Made on the way').map((i) => ({ id: i.id, site: i.site, user: i.user })); v.lock(); return l; }, MASTER);
check('there is one entry for it, for this place, and the mailbox names it', made.length === 1 && !!made[0].site && made[0].user === 'ann\x40example.org' && (await bookAnn()).accounts[0].vault === made[0].id, JSON.stringify(made));
await ann.click('button[name=mail-close]');
// A password that was kept behind the check of the device, from before: it opens with that check, and then moves to the Vault.
await ann.evaluate(async ([port, password]) => {
  const st = await import('/src/lib/mail/store.ts'), safe = await import('/src/lib/mail/safe.ts');
  const a = (await st.loadBook()).accounts[0]; a.out.port = port;
  const made = await safe.startSafe('me'), sealed = await safe.sealPassword(made.key, a, password);
  await st.change((b) => { b.safe = made.safe; b.accounts[0].out.port = port; b.accounts[0].sealed = sealed; delete b.accounts[0].vault; });
}, [outPort, box.password]);
await ann.click('button[name=tool-mail]').catch(() => {}); await ann.click('button[name=mail-account]'); await unlock(ann);
check('a password kept on the device opens the mailbox and moves to the Vault', await until(async () => (await rows(ann)).length === 2) && await until(async () => { const a = (await bookAnn()).accounts[0]; return !!a.vault && !a.sealed; }));
await ann.click('button[name=mail-close]');

// ---------- STARTTLS, and a server without MOVE ----------
const bob = await mk(`mail-bob-${s}@example.com`, { viewport: { width: 1300, height: 860 } });
await tool(bob);
const was = box.seen.logins.length;
await setup(bob, { password: box.password, in: port(imapStart), out: port(smtpStart), inStart: true, outStart: true });
await bob.waitForSelector('button[name=mail-row]');
check('with STARTTLS the password goes out only after the encryption began', box.seen.logins.length > was && box.seen.logins.slice(was).every((l) => l.secure && l.password === box.password));
check('with no Vault the password is not kept', !(await bookOf(bob)).accounts[0].vault && !(await bookOf(bob)).accounts[0].sealed && !(await bookOf(bob)).safe);
await bob.click('button[name=mail-row]:has-text("Just arrived")'); await bob.waitForSelector('.mltext');
await bob.click('button[name=mail-delete]');
check('a server that cannot move letters gets a copy and a delete', await until(() => box.folders.get('Trash').length === 1 && !box.folders.get('INBOX').some((x) => /Just arrived/.test(x.raw.toString()))));
await bob.click('button[name=mail-write]'); await bob.fill('input[name=mail-to]', 'carl\x40example.org'); await bob.fill('input[name=mail-subject]', 'By STARTTLS'); await bob.fill('textarea[name=mail-text]', 'Hello Carl.');
await bob.click('button[name=mail-send]');
check('a letter is sent through STARTTLS, encrypted', await until(() => smtpStart.got.length === 1) && smtpStart.got[0].secure);
// Closed and opened again: the password was not kept, so it is asked.
await bob.click('button[name=mail-close]'); await bob.click('button[name=tool-mail]'); await bob.click('button[name=mail-account]');
await bob.waitForSelector('[data-mailpass]');
check('and Mail says where to make a Vault', await bob.isVisible('[data-mailnovault]') && await bob.isDisabled('input[name=mail-keep]'));
await bob.fill('[data-mailpass] input[name=mail-password]', 'not it'); await bob.click('button[name=mail-go]');
check('a wrong password at opening is said and asked again', await until(async () => /did not accept/.test(await bob.textContent('[data-mailpass] [role=alert]').catch(() => ''))));
await bob.fill('[data-mailpass] input[name=mail-password]', box.password); await bob.click('button[name=mail-go]');
check('the right one opens the mailbox', await until(async () => (await rows(bob)).length > 0));

// ---------- POP3, on a phone ----------
await reset();
const phone = await mk(`mail-pop-${s}@example.com`, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
await tool(phone, true);
await setup(phone, { password: popBox.password, kind: 'pop3', in: port(pop), out: port(popSmtp) });
await phone.waitForSelector('button[name=mail-row]');
r = await rows(phone);
check('POP3 lists the letters, newest first', r.length === 3 && /The notes/.test(r[0]) && /Gr\u00fc\u00dfe aus K\u00f6ln/.test(r[2]));
check('POP3 shows the first words of a letter too', /^Hallo Ann, sch\u00f6ne Gr\u00fc\u00dfe! See https/.test(await phone.textContent('button[name=mail-row]:has-text("Gr\u00fc\u00dfe") .mlpre')) && popBox.seen.commands.some((c) => /^TOP \d+ 40$/.test(c)));
check('on a phone the list fills the screen', await phone.$eval('.mllist', (e) => e.getBoundingClientRect().width >= 380) && !(await phone.isVisible('.mlside')));
if (SHOTS) await phone.screenshot({ path: `${SHOTS}/mail-phone.png` });
await phone.click('button[name=mail-row]:has-text("Gr\u00fc\u00dfe")'); await phone.waitForSelector('.mltext');
check('a letter is fetched, its dots and its other letters are right', /\n\.a line that starts with a dot\n/.test(await phone.textContent('.mltext')) && /sch\u00f6ne Gr\u00fc\u00dfe!/.test(await phone.textContent('.mltext')) && await phone.isVisible('.mlread') && !(await phone.isVisible('.mllist')));
if (SHOTS) await phone.screenshot({ path: `${SHOTS}/mail-phone-letter.png` });
await phone.click('button[name=mail-menu]');
check('back shows the list, and the letter is read (remembered on the device)', await until(async () => (await phone.$$('button[name=mail-row].new')).length === 2));
await phone.click('button[name=mail-row]:has-text("Please confirm")'); await phone.waitForSelector('iframe[name=mail-frame]');
await phone.click('button[name=mail-delete]');
check('deleting with POP3 asks first', /cannot be brought back/.test(await phone.textContent('.mlask')));
await phone.click('button[name=mail-yes]');
check('and deletes on the server', await until(() => popBox.folders.get('INBOX').length === 2) && await until(async () => (await rows(phone)).length === 2));
await phone.click('button[name=mail-write]'); await phone.fill('input[name=mail-to]', 'carl\x40example.org'); await phone.fill('textarea[name=mail-text]', 'From the phone.'); await phone.click('button[name=mail-send]');
check('a POP3 mailbox sends too', await until(() => popSmtp.got.length === 1));
check('nothing the letters tried reached the sender, all through', hits.length === 0);

// ---------- a finger moves a letter aside (IMAP on a phone) ----------
{
  const swBox = mailbox(LETTERS); for (const n of ['Trips', 'Trips/North']) swBox.folders.set(n, []);
  const swImap = await imapd(swBox, cert.good), at = () => swBox.folders.get('INBOX').length;
  const eve = await mk(`mail-eve-${s}@example.com`, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await tool(eve, true); await setup(eve, { password: swBox.password, in: port(swImap), out: port(popSmtp) }); await eve.waitForSelector('button[name=mail-row]');
  const cdp = await eve.context().newCDPSession(eve);
  const swipe = async (text) => {
    // Where the letter lies once the list stands still: the server may be done with the one before it sooner than the list.
    const row = eve.locator(`button[name=mail-row]:has-text("${text}")`); let r = await row.boundingBox();
    for (let still = 0; still < 3;) { await eve.waitForTimeout(100); const n = await row.boundingBox(); still = r && n && n.y === r.y ? still + 1 : 0; r = n; }
    const y = r.y + r.height / 2, t = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
    await t('touchStart', 370); for (const x of [350, 300, 240, 160, 60, 20]) await t('touchMove', x); await t('touchEnd');
    await eve.waitForSelector('.swiperow.swiped .swipeacts button.delete'); await eve.waitForTimeout(250);
  };
  const press = (name) => eve.click(`.swiperow.swiped button[name=mail-swipe${name}]`);
  await swipe('The notes');
  check('swiped to the left a letter shows what can be done, and does not open', (await eve.$$eval('.swiperow.swiped .swipeacts button', (l) => l.map((x) => x.textContent).join())) === 'Read,Star,Move,Delete' && await eve.isVisible('.mllist'));
  if (SHOTS) await eve.screenshot({ path: `${SHOTS}/mail-swipe.png` });
  await press('seen'); check('Read marks it on the server', await until(() => swBox.folders.get('INBOX')[2].flags.has('\\Seen')) && (await eve.$$('button[name=mail-row].new')).length === 2);
  await swipe('The notes'); await press('star'); check('Star too', await until(() => swBox.folders.get('INBOX')[2].flags.has('\\Flagged')));
  await swipe('The notes'); await press('delete');
  check('Delete hides it at once and offers to take it back', (await rows(eve)).length === 2 && /Moved to Trash/.test(await eve.textContent('.mlundo')) && at() === 3);
  if (SHOTS) await eve.screenshot({ path: `${SHOTS}/mail-swipe-undo.png` });
  await eve.click('button[name=mail-undo]'); await eve.waitForTimeout(5500);
  check('taken back it is there again, and nothing happened on the server', (await rows(eve)).length === 3 && at() === 3);
  await swipe('The notes'); await press('delete');
  check('left alone it goes to the trash after a few seconds', await until(() => at() === 2 && swBox.folders.get('Trash').length === 1) && !(await eve.$('.mlundo')) && (await rows(eve)).length === 2);
  await swipe('Please confirm'); await press('move'); await eve.click('.mlpick button[name=mail-folder]:has-text("Trips")');
  check('Move: a closed folder opens first', at() === 2 && !!(await eve.$('.mlpick button[name=mail-folder]:has-text("North")')));
  if (SHOTS) await eve.screenshot({ path: `${SHOTS}/mail-swipe-move.png` });
  await eve.click('.mlpick button[name=mail-folder]:has-text("North")');
  check('and the letter goes where it was sent', await until(() => swBox.folders.get('Trips/North').length === 1 && at() === 1) && await until(async () => (await rows(eve)).length === 1));
  await swipe('Gr\u00fc\u00dfe'); await press('delete'); await eve.click('button[name=mail-close]');
  check('a letter deleted just before Mail is closed is moved all the same', await until(() => swBox.folders.get('Trash').length === 2 && at() === 0));
}

// ---------- the pictures of a letter, when the person asks ----------
{
  const asked = [], PIC = readFileSync(new globalThis.URL('../apps/web/public/icon-192.png', import.meta.url));
  let lost = true;
  const site = await new Promise((r) => { const t = httpsServer(cert.good, (q, a) => {
    asked.push({ url: q.url, head: q.headers });
    if (q.url === '/moved') { a.writeHead(302, { location: '/two.png', 'set-cookie': 'who=ann' }); return a.end(); }
    if (q.url === '/lost.png' && lost) { a.writeHead(404); return a.end('no'); }
    if (q.url === '/svg.png') { a.writeHead(200, { 'content-type': 'image/png' }); return a.end('<svg xmlns="http://www.w3.org/2000/svg"><script>top.__pwned=9</script></svg>'); }
    a.writeHead(200, { 'content-type': 'image/png', 'content-length': PIC.length }); a.end(PIC);
  }); t.listen(0, '127.0.0.1', () => r(t)); });
  const AT = `https://127.0.0.1:${port(site)}`;
  const look = mailbox([`From: The garden <news\x40garden.example>\nTo: ann\x40example.org\nSubject: Bulbs for spring\nDate: Wed, 23 Dec 2026 11:00:00 +0000\nMessage-ID: <four\x40garden.example>\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\n\n<html><body><h2>Plant them before the frost</h2><p>Three kinds that come back every year.</p><img src="${AT}/one.png?reader=ann" width="120" alt="Tulips"> <img src="${AT}/moved" width="120" alt="Crocus"> <img src="${AT}/lost.png" width="120" alt="Snowdrops"> <img src="${AT}/svg.png" width="120" alt="Drawing"><img src="${AT}/count.gif" width="1" height="1"></body></html>\n`, LETTERS[0]]);
  const lookImap = await imapd(look, cert.good);
  const fay = await mk(`mail-fay-${s}@example.com`, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await tool(fay, true); await setup(fay, { password: look.password, in: port(lookImap), out: port(popSmtp) });
  const show = async () => { await fay.click('button[name=mail-row]:has-text("Bulbs")'); await fay.waitForSelector('iframe[name=mail-frame]'); await fay.waitForSelector('button[name=mail-pictures]'); };
  const drawn = () => fay.frameLocator('iframe[name=mail-frame]').locator('img').evaluateAll((l) => l.filter((i) => i.complete && i.naturalWidth === 192).map((i) => i.alt).join()).catch(() => '');
  await show(); await fay.waitForTimeout(500);
  check('a letter with pictures asks its site for nothing by itself', asked.length === 0 && /5 pictures from other sites were not loaded/.test(await fay.textContent('.mlblocked')));
  if (SHOTS) await fay.screenshot({ path: `${SHOTS}/mail-pictures-before.png` });
  await fay.click('button[name=mail-pictures]');
  check('asked for, its pictures come, also from where one has moved to', await until(async () => (await drawn()) === 'Tulips,Crocus'));
  check('what is missing or no picture is named', /^2 pictures could not be loaded/.test((await fay.textContent('.mlblocked')).trim()));
  check('a counter of one pixel is never asked for', !asked.some((q) => q.url.includes('count')));
  check('the site hears nothing of the person or the page', asked.length === 5 && asked.every((q) => !q.head.cookie && !q.head.referer && !q.head.origin && !/Chrome|HeadlessChrome|Linux/.test(q.head['user-agent'])));
  check('they are in the letter as data, and nothing ran', (await fay.frameLocator('iframe[name=mail-frame]').locator('img[src]').evaluateAll((l) => l.every((i) => i.src.startsWith('data:image/png;base64,')))) && await fay.evaluate(() => window.__pwned === undefined));
  lost = false; await fay.click('button[name=mail-pictures]');
  check('Try again brings the one that was missing', await until(async () => (await drawn()) === 'Tulips,Crocus,Snowdrops') && /^A picture could not be loaded/.test((await fay.textContent('.mlblocked')).trim()));
  if (SHOTS) await fay.screenshot({ path: `${SHOTS}/mail-pictures-after.png` });
  const n = asked.length;
  await fay.click('button[name=mail-menu]'); await show(); await fay.waitForTimeout(500);
  check('opened again, the letter asks again', asked.length === n && (await drawn()) === '');
  site.close();
}

// ---------- the list of a phone ----------
{
  const b64 = (t) => Buffer.from(t).toString('base64').replace(/(.{76})/g, '$1\n');
  const one = (from, subject, date, rest) => `From: ${from}\nTo: ann\x40example.org\nSubject: ${subject}\nDate: ${date} +0000\nMessage-ID: <${subject.replace(/\W/g, '')}\x40list.example>\nMIME-Version: 1.0\n${rest}\n`;
  const LIST = [
    one('Lena Brandt <lena\x40example.org>', 'Saturday at the lake', 'Fri, 18 Dec 2026 08:10:00', 'Content-Type: text/plain; charset=utf-8\n\nWe meet at ten by the boat house. Bring warm socks, the hut has no heating, and I will bring soup for everybody who comes along this time.'),
    one('"Night Train Tickets" <tickets\x40rail.example>', 'Your seats to Vienna', 'Sat, 19 Dec 2026 17:45:00', `Content-Type: multipart/mixed; boundary="mx"\n\n--mx\nContent-Type: text/html; charset=utf-8\n\n<html><head><style>p{color:#222}</style></head><body><div style="display:none">\u200c\u200c\u200c</div><p>Coach 12, seats 31 and 32.</p><p>The train leaves at 21:04 from platform 7.</p></body></html>\n--mx\nContent-Type: application/pdf; name="tickets.pdf"\nContent-Disposition: attachment; filename="tickets.pdf"\nContent-Transfer-Encoding: base64\n\n${b64('%PDF-1.4 test')}\n--mx--`),
    one(`=?UTF-8?B?${Buffer.from('B\u00fccherei am Markt').toString('base64')}?= <books\x40library.example>`, `=?UTF-8?B?${Buffer.from('Zwei B\u00fccher liegen bereit').toString('base64')}?=`, 'Mon, 21 Dec 2026 09:00:00', `Content-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${b64('Guten Tag, Ihre vorgemerkten B\u00fccher k\u00f6nnen bis Samstag abgeholt werden. \u00d6ffnungszeiten wie immer.')}`),
    one('Garden Club <club\x40garden.example>', 'Seeds for spring', 'Tue, 22 Dec 2026 12:30:00', `Content-Type: text/html; charset=utf-8\n\n<html><head><style>${'.x{margin:0;padding:0;color:#123456}'.repeat(200)}</style></head><body><p>Order until January.</p></body></html>`),
    one('Omar Haddad <omar\x40example.org>', 'Photos from the hike', 'Wed, 23 Dec 2026 19:20:00', 'Content-Type: text/plain; charset=utf-8\n\nHere they are at last. The one from the summit is my favourite.'),
  ];
  const lBox = mailbox(LIST); for (const n of ['Trips']) lBox.folders.set(n, []);
  const lImap = await imapd(lBox, cert.good), inbox = () => lBox.folders.get('INBOX'), of = (subject) => inbox().find((m) => m.raw.includes(subject));
  const hal = await mk(`mail-hal-${s}@example.com`, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await tool(hal, true); await setup(hal, { password: lBox.password, in: port(lImap), out: port(popSmtp) }); await hal.waitForSelector('button[name=mail-row]');
  const row = (t) => hal.locator(`button[name=mail-row]:has-text("${t}")`);
  const pre = async (t) => (await row(t).locator('.mlpre').count()) ? row(t).locator('.mlpre').textContent() : '';
  check('a letter in the list shows its first words', /^We meet at ten by the boat house\. Bring warm socks/.test(await pre('Saturday at the lake')) && (await row('Saturday').locator('.mlpre').evaluate((e) => e.getBoundingClientRect().height)) < 45);
  check('also one that came as a page, without the signs a sender hides there', (await pre('Your seats to Vienna')) === 'Coach 12, seats 31 and 32. The train leaves at 21:04 from platform 7.');
  check('and one whose text came packed', /^Guten Tag, Ihre vorgemerkten B\u00fccher k\u00f6nnen/.test(await pre('Zwei B')));
  check('a letter that begins with nothing readable has none', (await pre('Seeds for spring')) === '' && await row('Seeds for spring').isVisible());
  check('asking for the first words marks nothing as read', inbox().every((m) => !m.flags.has('\\Seen')) && lBox.seen.commands.some((c) => /BODY\.PEEK\[TEXT\]<0\.4096>/.test(c)) && (await hal.$$('button[name=mail-row].new')).length === 5);
  check('every sender has a sign, and an unread letter its dot', (await row('Photos from the hike').locator('.mlface').textContent()) === 'O' && (await row('Zwei B').locator('.mlface').textContent()) === 'B' && await row('Photos').locator('.mlmark').evaluate((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'));
  check('the folder stands above, the mailbox beneath it', (await hal.textContent('.mlwin > header b')) === 'Inbox' && /ann.example\.org/.test(await hal.textContent('[data-mailsub]')));
  if (SHOTS) await hal.screenshot({ path: `${SHOTS}/mail-phone-list.png` });
  // The menu.
  const before = lBox.seen.commands.length;
  await hal.click('button[name=mail-dots]'); if (SHOTS) await hal.screenshot({ path: `${SHOTS}/mail-phone-menu.png` });
  await hal.click('.mlpop button[name=mail-refresh]');
  check('the menu looks for new letters', await until(() => lBox.seen.commands.length > before) && !(await hal.$('.mlpop')));
  await hal.click('button[name=mail-dots]'); await hal.click('.mlpop button[name=mail-folders]');
  check('and leads to the mailboxes and folders', await hal.isVisible('.mlside button[name=mail-folder]:has-text("Trips")'));
  await hal.click('button[name=mail-menu]'); await hal.waitForSelector('button[name=mail-row]');
  // Only unread ones.
  await row('Photos from the hike').click(); await hal.waitForSelector('.mltext'); await hal.click('button[name=mail-menu]');
  await hal.click('button[name=mail-filter]');
  check('the filter leaves only unread letters', await until(async () => (await rows(hal)).length === 4) && !(await row('Photos').count()) && /^Unread/.test(await hal.textContent('[data-mailsub]')));
  await hal.click('button[name=mail-filter]'); check('and gives all back', (await rows(hal)).length === 5);
  // The search at the bottom.
  await hal.fill('.mlbar input[name=mail-find]', 'Vienna'); await hal.press('.mlbar input[name=mail-find]', 'Enter');
  check('the search at the bottom finds a letter', await until(async () => (await rows(hal)).length === 1) && await row('Your seats').isVisible());
  await hal.fill('.mlbar input[name=mail-find]', ''); await until(async () => (await rows(hal)).length === 5);
  // Several letters at once.
  await hal.click('button[name=mail-select]');
  check('Select puts a ring before every letter, and nothing can be done yet', (await hal.$$('.mlcheck')).length === 5 && (await hal.textContent('.mlwin > header b')) === 'Select letters' && await hal.isDisabled('button[name=mail-manydelete]'));
  await row('Saturday').click(); await row('Zwei B').click();
  check('pressed letters are chosen, not opened', (await hal.textContent('.mlwin > header b')) === '2 selected' && (await hal.$$('button[name=mail-row].picked')).length === 2 && !(await hal.isVisible('.mlletter')));
  if (SHOTS) await hal.screenshot({ path: `${SHOTS}/mail-phone-select.png` });
  await hal.click('button[name=mail-manyseen]');
  check('Read marks them all on the server', await until(() => of('Saturday at the lake').flags.has('\\Seen') && of('library.example').flags.has('\\Seen') && !of('Seeds').flags.has('\\Seen')) && !(await hal.$('.mlcheck')) && (await hal.$$('button[name=mail-row].new')).length === 2);
  await hal.click('button[name=mail-select]'); await row('Seeds').click(); await row('Zwei B').click(); await hal.click('button[name=mail-manymove]');
  await hal.click('.mlpick button[name=mail-folder]:has-text("Trips")');
  check('Move takes them to a folder', await until(() => lBox.folders.get('Trips').length === 2 && inbox().length === 3) && await until(async () => (await rows(hal)).length === 3));
  await hal.click('button[name=mail-select]'); await hal.click('button[name=mail-selectall]');
  check('All chooses every letter', (await hal.textContent('.mlwin > header b')) === '3 selected');
  await row('Photos').click(); await hal.click('button[name=mail-manydelete]');
  check('Delete asks first, with their number', /Move these 2 letters to Trash\?/.test(await hal.textContent('.mlask')) && inbox().length === 3);
  await hal.click('button[name=mail-yes]');
  check('and then moves them to the trash', await until(() => lBox.folders.get('Trash').length === 2 && inbox().length === 1) && await until(async () => (await rows(hal)).length === 1));
  await hal.click('button[name=mail-select]'); await hal.click('button[name=mail-selectdone]');
  check('Cancel leaves everything as it was', !(await hal.$('.mlcheck')) && inbox().length === 1 && await hal.isVisible('button[name=mail-filter]'));
  await hal.click('.mlbar button[name=mail-write]'); await hal.waitForSelector('[data-mailwrite]');
  check('a new letter starts at the bottom', await hal.isVisible('input[name=mail-to]'));
  await hal.click('button[name=mail-writeclose]');
}

// ---------- two fingers on a letter ----------
{
  const zBox = mailbox(LETTERS), zImap = await imapd(zBox, cert.good);
  const gus = await mk(`mail-gus-${s}@example.com`, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await tool(gus, true); await setup(gus, { password: zBox.password, in: port(zImap), out: port(popSmtp) }); await gus.waitForSelector('button[name=mail-row]');
  const cdp = await gus.context().newCDPSession(gus);
  /** Two fingers around a point, from `a` apart to `b` apart. */
  const fingers = async (x, y, a, b) => {
    const t = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d === undefined ? [] : [{ x: x - d / 2, y, id: 1 }, { x: x + d / 2, y, id: 2 }] });
    await t('touchStart', a); for (let i = 1; i <= 8; i++) await t('touchMove', a + ((b - a) * i) / 8); await t('touchEnd'); await gus.waitForTimeout(150);
  };
  const zoomOf = async () => Number(await gus.getAttribute('.mlzoomer', 'data-zoom'));
  const link = gus.frameLocator('iframe[name=mail-frame]').locator('a:has-text("bank.example/login")');
  const open = async () => { await gus.click('button[name=mail-row]:has-text("Please confirm")'); await gus.waitForSelector('iframe[name=mail-frame]'); await link.waitFor(); await gus.waitForTimeout(300); };
  /** A finger on the link, where it is drawn now. */
  const tapLink = async () => { const r = await link.boundingBox(); await gus.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); };
  const asks = async () => { const ok = await gus.waitForSelector('[data-linkhost="evil.example"]', { timeout: 4000 }).then(() => true, () => false); if (ok) await gus.click('.mlask button:has-text("Cancel")'); return ok; };
  await open();
  const box0 = await gus.locator('.mlsized').boundingBox(), l0 = await link.boundingBox(), list0 = await gus.locator('.mlacts').boundingBox();
  await fingers(l0.x + 40, l0.y, 80, 200);
  const box1 = await gus.locator('.mlsized').boundingBox(), l1 = await link.boundingBox();
  check('two fingers apart make the letter larger', Math.abs((await zoomOf()) - 2.5) < 0.15 && Math.abs(box1.width / box0.width - 2.5) < 0.15 && Math.abs(l1.height / l0.height - 2.5) < 0.2);
  // Up and down the place is kept by scrolling the letter's pane, as far as there is something to scroll.
  const up = await gus.$eval('.mlread', (e) => e.scrollTop);
  check('what was between the fingers stays there', Math.abs(l1.x + 40 * 2.5 - (l0.x + 40)) < 12 && Math.abs(l1.y - l0.y - ((l0.y - box0.y) * 1.5 - up)) < 12);
  check('only the letter grew, and it can be moved sideways', Math.abs((await gus.locator('.mlacts').boundingBox()).width - list0.width) < 1 && await gus.$eval('.mlzoomer', (e) => e.scrollWidth > e.clientWidth + 100 && e.scrollLeft > 0) && await gus.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (SHOTS) await gus.screenshot({ path: `${SHOTS}/mail-zoom.png` });
  await tapLink(); check('a link in the larger letter still asks first', await asks());
  await fingers(195, (await gus.locator('.mlsized').boundingBox()).y + 60, 300, 20);
  check('two fingers together bring it back, and no smaller than it fits', (await zoomOf()) === 1 && Math.abs((await gus.locator('.mlsized').boundingBox()).width - box0.width) < 1);
  check('nothing the letter tried ran or was fetched', hits.length === 0 && await gus.evaluate(() => window.__pwned === undefined));
  // A browser that does not let this window hear the fingers in the frame: a pane over the letter takes them.
  await gus.click('button[name=mail-menu]'); await gus.evaluate(() => localStorage.setItem('mail-test-cover', '1')); await open();
  check('where the frame cannot be heard, a pane lies over the letter', await gus.isVisible('.mlcover'));
  await tapLink(); check('a press on the pane finds the link beneath it', await asks());
  const l2 = await link.boundingBox(); await fingers(l2.x + 40, l2.y, 80, 160);
  check('and two fingers on it make the letter larger', Math.abs((await zoomOf()) - 2) < 0.15);
  await tapLink(); check('the link is found in the larger letter too', await asks());
  await gus.evaluate(() => localStorage.removeItem('mail-test-cover'));
  // A letter of plain text.
  await gus.click('button[name=mail-menu]'); await gus.click('button[name=mail-row]:has-text("Gr\u00fc\u00dfe")'); await gus.waitForSelector('.mltext');
  const t0 = await gus.locator('.mltext').boundingBox(); await fingers(195, t0.y + 30, 80, 160);
  check('a letter of plain text gets larger letters, and stays as wide as the screen', (await gus.$eval('.mltext', (e) => getComputedStyle(e).fontSize)) === '30px' && Math.abs((await gus.locator('.mltext').boundingBox()).width - t0.width) < 1);
}

// POP3 with STLS.
await phone.click('button[name=mail-menu]'); await phone.click('button[name=mail-add]');
const popLogins = popBox.seen.logins.length;
await setup(phone, { address: 'ann2\x40example.org', password: popBox.password, kind: 'pop3', in: port(popStart), out: port(popSmtp), inStart: true });
check('POP3 with STLS signs in encrypted', await until(() => popBox.seen.logins.length > popLogins) && popBox.seen.logins.slice(popLogins).every((l) => l.secure) && await until(async () => (await rows(phone)).length === 2));

// ---------- a mailbox that signs in at Microsoft ----------
{
  const msBox = mailbox(LETTERS); msBox.user = 'dora\x40outlook.com'; msBox.password = 'never typed';
  const msImap = await imapd(msBox, cert.good), msSmtp = await smtpd(msBox, cert.good), ms = await oauthd(msBox, { life: 200 });
  const at = `http://127.0.0.1:${ms.address().port}`;
  const dora = await mk(`mail-dora-${s}@example.com`, { viewport: { width: 1300, height: 860 } });
  await guard(dora);
  await dora.evaluate((o) => localStorage.setItem('mail-test-oauth', JSON.stringify(o)), { authorize: `${at}/authorize`, token: `${at}/token`, hosts: ['127.0.0.1'] });
  await tool(dora);
  await dora.click('button[name=mail-at-microsoft]');
  await dora.waitForSelector('[data-mailsetup]');
  // The person says at whom the mailbox is; the form then asks for as little as there is to ask.
  check('at Microsoft only the address is asked for, no password, no servers', (await dora.$$('[data-mailsetup] input')).length === 1 && !(await dora.$('[data-mailsetup] select')) && (await dora.textContent('button[name=mail-save]')) === 'Sign in with Microsoft');
  if (SHOTS) await dora.screenshot({ path: `${SHOTS}/mail-microsoft.png` });
  await dora.fill('input[name=mail-address]', 'dora\x40firm.example'); await dora.press('input[name=mail-address]', 'Tab'); await dora.click('button[name=mail-details]');
  check('a domain of its own is on Microsoft\u2019s servers too', (await dora.inputValue('input[name=mail-inhost]')) === 'outlook.office365.com' && (await dora.inputValue('input[name=mail-outhost]')) === 'smtp.office365.com');
  await dora.click('button[name=mail-boxback]'); await dora.click('button[name=mail-at-google]');
  await dora.fill('input[name=mail-address]', 'dora\x40firm.example'); await dora.press('input[name=mail-address]', 'Tab');
  check('at Google the way to an app password is shown', !!(await dora.$('[data-mailhow]')) && !!(await dora.$('input[name=mail-password]')));
  if (SHOTS) await dora.screenshot({ path: `${SHOTS}/mail-google.png` });
  await dora.click('button[name=mail-details]'); check('and its servers are filled in', (await dora.inputValue('input[name=mail-inhost]')) === 'imap.gmail.com');
  await dora.click('button[name=mail-boxback]'); await dora.click('button[name=mail-at-other]');
  await dora.fill('input[name=mail-address]', 'dora\x40firm.example'); await dora.press('input[name=mail-address]', 'Tab');
  check('elsewhere the usual names are offered', (await dora.inputValue('input[name=mail-inhost]')) === 'imap.firm.example' && !!(await dora.$('input[name=mail-password]')));
  await dora.fill('input[name=mail-inhost]', 'outlook.office365.com');
  check('Microsoft\u2019s server written by hand leads to its sign-in too', !(await dora.$('input[name=mail-password]')) && (await dora.inputValue('select[name=mail-via]')) === 'microsoft');
  await dora.click('button[name=mail-boxback]'); await dora.click('button[name=mail-at-microsoft]');
  await dora.fill('input[name=mail-address]', 'dora\x40outlook.com'); await dora.press('input[name=mail-address]', 'Tab');
  await dora.click('button[name=mail-details]');
  check('the form knows Microsoft\u2019s servers', (await dora.inputValue('input[name=mail-inhost]')) === 'outlook.office365.com' && (await dora.inputValue('input[name=mail-outhost]')) === 'smtp.office365.com' && (await dora.inputValue('select[name=mail-via]')) === 'microsoft');
  await dora.selectOption('select[name=mail-outsecurity]', 'tls');
  // A token is a mailbox given away for an hour: it goes only to the provider's own servers.
  await dora.fill('input[name=mail-inhost]', 'localhost'); await dora.fill('input[name=mail-inport]', String(port(msImap)));
  await dora.fill('input[name=mail-outhost]', '127.0.0.1'); await dora.fill('input[name=mail-outport]', String(port(msSmtp)));
  await dora.click('button[name=mail-save]');
  check('a mailbox with another server gets no sign-in at Microsoft', await until(async () => /only with Microsoft\u2019s own mail servers/.test(await alert(dora))) && ms.seen.authorize.length === 0 && msBox.seen.logins.length === 0);
  await dora.fill('input[name=mail-inhost]', '127.0.0.1');
  await dora.click('button[name=mail-save]');
  check('after the sign-in at Microsoft the mailbox opens', await dora.waitForSelector('button[name=mail-row]', { timeout: 20000 }).then(() => true, () => false) && (await rows(dora)).length === 3);
  const q = ms.seen.authorize[0] ?? {}, t = ms.seen.token[0] ?? {};
  check('Microsoft was asked for mail only, with PKCE, the address as a hint, and back to this site', /IMAP\.AccessAsUser\.All/.test(q.scope) && /SMTP\.Send/.test(q.scope) && /offline_access/.test(q.scope) && !/Mail\.|User\.Read|openid/.test(q.scope) && q.response_type === 'code' && q.code_challenge_method === 'S256' && q.code_challenge?.length === 43 && q.state?.length >= 32 && q.login_hint === 'dora\x40outlook.com' && q.redirect_uri === `${URL}/mail-signin.html` && q.client_id === '00000000-0000-4000-8000-00000000e2e0');
  check('the code was exchanged by the page itself, with the verifier and no secret', t.grant_type === 'authorization_code' && t.code_verifier?.length >= 43 && !('client_secret' in t));
  check('the mail servers got the token, never a password', msBox.seen.logins.length >= 2 && msBox.seen.logins.every((l) => l.user === 'dora\x40outlook.com' && /^access-/.test(l.token ?? '') && l.password === undefined && l.secure));
  const kept = JSON.stringify(await bookOf(dora));
  check('nothing of the sign-in is kept: the mailbox is marked, no token', /"oauth":"microsoft"/.test(kept) && !/access-|refresh-/.test(kept) && !(await dora.evaluate(() => Object.keys(localStorage).some((k) => /access-|refresh-/.test(localStorage.getItem(k) ?? '')))));
  // A token that ends soon is renewed for the next connection: sending opens one.
  await dora.click('button[name=mail-write]'); await dora.waitForSelector('[data-mailwrite]');
  await dora.fill('input[name=mail-to]', 'carl\x40example.org'); await dora.fill('input[name=mail-subject]', 'From Outlook'); await dora.fill('textarea[name=mail-text]', 'Hello.');
  await dora.click('button[name=mail-send]');
  check('a letter is sent with a renewed token', await until(() => msSmtp.got.length === 1) && ms.seen.token.some((x) => x.grant_type === 'refresh_token' && /^refresh-/.test(x.refresh_token)) && /^access-[2-9]/.test(msBox.seen.logins.at(-1).token ?? '') || (console.log(ms.seen.token.map((x) => x.grant_type), msBox.seen.logins.slice(-2)), false));
  // Opened again, Mail asks for nothing by itself; a press leads to Microsoft, and a refusal there is said.
  await dora.reload(); await dora.waitForSelector('.sidebar'); await tool(dora);
  await dora.click('button[name=mail-account]'); await dora.waitForSelector('[data-mailprovider]');
  const asked = ms.seen.authorize.length;
  check('opened again, the mailbox waits for a press before Microsoft is asked', asked === 1);
  ms.deny = true;
  await dora.click('button[name=mail-provider]');
  check('a refusal at Microsoft is said', await until(async () => /not allowed/.test(await alert(dora))));
  ms.deny = false;
  await dora.click('button[name=mail-provider]');
  check('and the next sign-in opens the mailbox', await dora.waitForSelector('button[name=mail-row]', { timeout: 20000 }).then(() => true, () => false));
  // The servers changed afterwards, here or by another device: the token in memory is not handed out, and none is asked for.
  const before = { asked: ms.seen.authorize.length, renewed: ms.seen.token.length, logins: msBox.seen.logins.length };
  await dora.evaluate(async () => { const m = await import('/src/lib/mail/store.ts'); await m.change((b) => { b.accounts[0].out = { ...b.accounts[0].out, host: 'localhost' }; }); });
  await dora.reload(); await dora.waitForSelector('.sidebar'); await tool(dora);
  await dora.click('button[name=mail-account]'); await dora.waitForSelector('[data-mailprovider]');
  await dora.click('button[name=mail-provider]');
  check('a mailbox whose server was changed later gets no token either', await until(async () => /only with Microsoft\u2019s own mail servers/.test(await alert(dora))) && ms.seen.authorize.length === before.asked && ms.seen.token.length === before.renewed && msBox.seen.logins.length === before.logins);
  for (const srv of [msImap, msSmtp, ms]) srv.close();
}

// ---------- what the line of the server refuses ----------
await reset();
const token = await ann.evaluate(async () => (await import('/src/lib/api.ts')).getToken());
const line = (first, then = []) => ann.evaluate(({ api, first, then }) => new Promise((res) => {
  const ws = new WebSocket(`${api.replace(/^http/, 'ws')}/mail`); ws.binaryType = 'arraybuffer';
  let got = '';
  ws.onopen = () => ws.send(JSON.stringify(first));
  ws.onmessage = (e) => { if (typeof e.data === 'string') { for (const t of then) ws.send(new TextEncoder().encode(t)); } else got += new TextDecoder().decode(e.data); };
  ws.onclose = (e) => res({ why: e.reason, got });
  setTimeout(() => { ws.close(); res({ why: 'open', got }); }, 6000);
}), { api: API, first, then });
check('the test found the token of the account', !!token);
check('without an account there is no line', (await line({ token: 'x'.repeat(40), host: '127.0.0.1', port: port(imapStart) })).why === 'unauthorized');
check('port 25 is never connected to', (await line({ token, host: '127.0.0.1', port: 25 })).why === 'port');
check('nor a port of something else', (await line({ token, host: '127.0.0.1', port: 22 })).why === 'port' && (await line({ token, host: '127.0.0.1', port: 443 })).why === 'port');
const cmds = box.seen.commands.length;
let x = await line({ token, host: '127.0.0.1', port: port(imapStart) }, ['a1 LOGIN ann\x40example.org secret\r\n']);
check('a sign-in before the encryption does not pass', x.why === 'protocol' && box.seen.commands.length === cmds); // The server's greeting may come after the refusal.
x = await line({ token, host: '127.0.0.1', port: port(smtpStart) }, ['EHLO test.example\r\n', 'MAIL FROM:<a\x40b.example>\r\n']);
check('nor a letter: only the words that ask for TLS', x.why === 'protocol' && !box.seen.commands.some((c) => /^MAIL FROM:<a@b/.test(c)));
x = await line({ token, host: '127.0.0.1', port: port(imapStart) }, ['a1 CAPABILITY\r\n']);
check('asking what the server can do passes', x.why === 'open' && /CAPABILITY IMAP4rev1 STARTTLS/.test(x.got));

console.log('errors:', errors);
await b.close();
for (const srv of [tracker, imap, smtp, imapStart, smtpStart, alone, other, pop, popStart, popSmtp]) srv.close();
console.log(ok && !errors.length ? 'PASS' : 'FAIL');
process.exit(ok && !errors.length ? 0 : 1);
