// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Every tool can be tried on the information site with no account. The site is built and served here as the web
// server does it, with its Content-Security-Policy. Each tool opens under its address and works as far as the browser
// alone can take it; whatever would be kept in an account or done through our server asks for the sign-in instead, and
// nothing is asked of the server. The messenger's own program is not in these pages.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo } from './fixtures/info-build.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const APP = 'https://gatecape.app';
const SHOTS = process.env.TRY_SHOTS;
const root = fileURLToPath(new URL('..', import.meta.url));
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };

const dir = mkdtempSync(join(tmpdir(), 'tools-try-'));
buildInfo(dir);
const conf = readFileSync(join(root, 'deploy/apache/capetown-info.conf'), 'utf8');
const header = (name) => new RegExp(`Header always set ${name} "(.*)"`).exec(conf)[1];
const headers = { 'content-security-policy': header('Content-Security-Policy'), 'permissions-policy': header('Permissions-Policy') };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'text/xml', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  let file = join(dir, path);
  if (existsSync(file) && statSync(file).isDirectory()) { if (!path.endsWith('/')) { r.writeHead(301, { location: `${path}/` }); return r.end(); } file = join(file, 'index.html'); }
  if (!existsSync(file)) { r.writeHead(404, { 'content-type': 'text/html' }); return r.end('not found'); }
  r.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); r.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const SITE = `http://127.0.0.1:${server.address().port}`;

// The messenger's program names itself on the window; a build of the public pages must not hold that.
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const scripts = walk(dir).filter((f) => f.endsWith('.js'));
check('the messenger\u2019s own program is in no file of the public pages', !scripts.some((f) => /window\.capetown\s*=|capetown_mls/.test(readFileSync(f, 'utf8'))) && !walk(dir).some((f) => /capetown_mls.*\.wasm$/.test(f)));

const TOOLS = ['vr', 'tuner', 'dj', 'calendar', 'contacts', 'tasks', 'food', 'math', 'ebook', 'mail', 'cars', 'translate', 'money', 'disk', 'fm', 'vault', 'vpn', 'ssh', 'db', 'git', 'tester', 'projects', 'monitor', 'pdf', 'multiai', 'stickers'];
check('every tool has its picture for the list', TOOLS.every((t) => existsSync(join(dir, 'shots', `${t}.png`))), TOOLS.filter((t) => !existsSync(join(dir, 'shots', `${t}.png`))).join(' '));
const b = await chromium.launch();
const errors = [];
try {
  // Without scripts: each page says that the tool can be tried.
  const plain = await (await b.newContext({ javaScriptEnabled: false })).newPage();
  for (const t of TOOLS) {
    await plain.goto(`${SITE}/tools/${t}/`);
    const text = await plain.textContent('.gseo');
    if (!/Try it here/.test(text) || /Needs a free account/.test(text)) check(`the written page of ${t} says it can be tried`, false, text.slice(0, 200));
  }
  check('the written pages say that the tools can be tried', true);
  await plain.context().close();

  for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
    const ctx = await b.newContext({ ...opts, acceptDownloads: true }), p = await ctx.newPage(), asked = [], said = [], reqs = [];
    p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('request', (r) => { const u = r.url(); reqs.push(u); if (!u.startsWith(SITE) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.endsWith('/visit') && !u.endsWith('/favorites') && !(u.endsWith('/plays') && r.method() === 'GET')) asked.push(u); });
    p.on('console', (m) => { if (/Content Security Policy|Refused to/.test(m.text())) said.push(m.text().slice(0, 200)); });
    const at = () => new URL(p.url()).pathname;
    const open = async (t, sel) => { await p.goto('about:blank'); await p.goto(`${SITE}/tools/${t}/#try`); await p.waitForSelector(sel); await p.waitForSelector(`[data-trybar=${t}]`); };
    const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}-${name}.png` }).catch(() => {}); };
    // The question for the sign-in: there, with the way into the same tool of the messenger, and it can be turned down.
    const needs = async (t, what) => {
      const ok = await p.waitForSelector('[data-need-account]', { timeout: 8000 }).then(() => true, () => false);
      check(`${name}: ${what} asks for the sign-in`, ok && (await p.getAttribute('[data-account-link]', 'href')) === `${APP}/apps/tools/${t}/`);
      if (ok) { await shot(`${t}-ask`); await p.click('button[name=account-no]'); await p.waitForSelector('[data-need-account]', { state: 'detached' }); }
    };
    const quiet = async (t) => check(`${name}: opening ${t} asked for nothing`, !(await p.$('[data-need-account]')));

    await p.goto(`${SITE}/tools/`); await p.waitForSelector('a[data-tool=vault]');
    check(`${name}: every tool on the list has a page`, (await p.locator('a[data-tool] .gplaybtn').allTextContents()).every((x) => x === 'See more' || x === 'Visit'));

    // Tasks: kept in the browser as drafts.
    await open('tasks', 'input[name=tk-add]'); await quiet('tasks');
    await p.fill('input[name=tk-add]', 'Buy flour'); await p.keyboard.press('Enter'); await p.waitForSelector('text=Buy flour'); await shot('tasks');
    await p.reload(); await p.waitForSelector('text=Buy flour');
    check(`${name}: a task stays in this browser`, true);
    await p.click('text=Buy flour'); await p.click('button[name=tk-give]'); await needs('tasks', 'giving a task to a chat');

    // Convert: pictures and text are the browser's own work and need nothing; a video needs FFmpeg, which these pages may not run.
    await p.goto('about:blank'); await p.goto(`${SITE}/tools/convert/#try`); await p.waitForSelector('button[name=cv-pick]'); await quiet('convert');
    await p.setInputFiles('input[name=cv-files]', '/tmp/e2e/kb.png'); await p.click('button[name=cv-go]'); await p.waitForSelector('.cvrow[data-state=done]');
    const [cvFile] = await Promise.all([p.waitForEvent("download"), p.click("button[name=cv-save]")]);
    check(`${name}: a picture is converted right on the page`, cvFile.suggestedFilename() === "kb.jpg" && readFileSync(await cvFile.path())[0] === 0xff); await shot('convert');
    await p.click('button[name=cv-tab-text]'); await p.fill('textarea[name=cv-in]', 'Hello, world');
    check(`${name}: text is encoded right on the page`, (await p.inputValue('textarea[name=cv-out]')) === 'SGVsbG8sIHdvcmxk');
    await p.click('button[name=cv-tab-files]'); await p.click('button[name=cv-clear]');
    await p.setInputFiles('input[name=cv-files]', join(root, 'e2e/fixtures/convert-clip.mp4')); await p.click('button[name=cv-go]'); await needs('convert', 'converting a video');
    check(`${name}: the video waits, and the converter was not asked for`, /with a free account/.test(await p.textContent('.cvrow .error')) && !reqs.some((u) => /convert-0|ffmpeg/.test(u)));
    // Food: a day is reckoned in the page and stays in this browser; other days and photos are for an account.
    await open('food', '.modal.food[data-food=ready]'); await quiet('food');
    await p.fill('input[name=food-text]', '2 eggs, toast with butter, 0.5 l beer'); await p.click('button[name=food-add]'); await p.waitForSelector('.fdblood');
    check(`${name}: Food adds up a meal in the page, and tells not to drive`, +(await p.getAttribute('.modal.food [data-kcal]', 'data-kcal')) > 300 && /Do not drive anyway/.test(await p.textContent('.fdwarn'))); await shot('food');
    await p.reload(); await p.waitForSelector('.modal.food button[name=food-row]');
    check(`${name}: the day stays in this browser`, true);
    await p.click('button[name=food-prev]'); await needs('food', 'the diary of another day');
    await p.click('button[name=food-photo]'); await needs('food', 'recognising a photo');
    check(`${name}: the photo model was not asked for`, !reqs.some((u) => /tflite|mediapipe/.test(u)));
    // Math: worked out in the page; several worksheets are for an account.
    await open('math', '.mathlab[data-math=ready]'); await quiet('math');
    await p.fill('input[name=math-in]', 'x^2 - 5x + 6 = 0'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-out=roots]');
    await p.fill('input[name=math-in]', 'plot(sin(x))'); await p.keyboard.press('Enter'); await p.waitForSelector('.mgraph[data-graph=ready]'); await shot('math');
    check(`${name}: Math solves and draws in the page`, (await p.locator('[data-out=roots] [data-math]').evaluateAll((l) => l.map((x) => x.getAttribute('data-math')).join())) === '2,3');
    await p.reload(); await p.waitForSelector('[data-out=roots]');
    check(`${name}: its lines stay in this browser`, true);
    await p.click('button[name=math-sheets]'); await needs('math', 'keeping several worksheets');

    // eBook: the example book is read in the page, behind the page's own rules; keeping a book asks for the sign-in.
    // Tuner: the strings play their notes; the microphone is the messenger's (this site forbids it to every page).
    await open('tuner', '.modal.tuner[data-tuner=idle]'); await quiet('tuner');
    check(`${name}: the Tuner opens with a guitar and says what works here`, (await p.$$eval('.tnstrings button', (l) => l.map((x) => x.dataset.note).join(' '))) === 'E2 A2 D3 G3 B3 E4' && /Press a string/.test(await p.textContent('[data-tuner-say]')) && /microphone needs a free account/.test(await p.textContent('[data-trybar=tuner]')));
    await p.click('button[name=tuner-string-2]');
    check(`${name}: a string plays its note with no account`, (await p.textContent('.tnnote')) === 'A2' && (await p.getAttribute('button[name=tuner-string-2]', 'aria-pressed')) === 'true' && !(await p.$('[data-need-account]')));
    await p.selectOption('select[name=tuner-instrument]', 'ukulele');
    check(`${name}: the instrument can be chosen`, (await p.$$eval('.tnstrings button', (l) => l.map((x) => x.dataset.note).join(' '))) === 'G4 C4 E4 A4');
    await shot('tuner');
    await p.click('button[name=tuner-listen]'); await needs('tuner', 'listening through the microphone');
    check(`${name}: and the Tuner is not listening`, (await p.getAttribute('.modal.tuner', 'data-tuner')) === 'idle');

    // DJ: our own tracks play in the page; a recording is the messenger's.
    await open('dj', '.modal.dj[data-dj=ready]'); await p.waitForSelector('.djdeck.a[data-state=paused]', { state: 'attached', timeout: 30000 }); await quiet('dj');
    await p.click('button[name=dj-play-A]'); await p.waitForFunction(() => /^0:0[1-9]/.test(document.querySelector('.djdeck.a [data-time]').textContent));
    check(`${name}: DJ plays with no account, and offers no Disk`, !(await p.$('[data-need-account]')) && !(await p.$('button[name=dj-disk]')));
    await shot('dj'); await p.click('button[name=dj-record]'); await needs('dj', 'recording a mix');

    await open('videoedit', '[data-videoedit=start]'); await quiet('videoedit');
    await p.click('button[name=ve-example]'); await p.waitForSelector('[data-videoedit=open] canvas[data-painted]');
    await p.click('button[name=ve-play]'); await p.waitForFunction(() => Number(document.querySelector('[data-videoedit=open]').dataset.time) > 0.6);
    check(`${name}: VideoEdit plays its example film on the page`, !(await p.$('[data-need-account]')) && (await p.getAttribute('[data-videoedit=open]', 'data-clips')) === '3 1 0 3'); await shot('videoedit');
    await p.click('button[name=ve-play]'); await p.click('button[name=ve-export]'); await needs('videoedit', 'making the finished video');

    await p.goto('about:blank'); await p.goto(`${SITE}/tools/boomedit/#try`); await p.waitForSelector('.beshelf'); await quiet('boomedit');
    await p.click('button[name=boomedit-level-1]'); await p.waitForSelector('.beedit[data-boomedit=ready]'); await shot('boomedit');
    await p.click('button[name=boomedit-play]'); /* Built with NODE_ENV=test, as run-all.sh has it, there is no scroll. */ if (await p.waitForSelector('button[name=rules-ok], [data-cellars] canvas').then((x) => x.evaluate((e) => e.name === 'rules-ok'))) await p.click('button[name=rules-ok]'); check(`${name}: a map of BoomEditor is played on the page`, await p.waitForSelector('[data-cellars] canvas').then(() => true, () => false));
    await p.locator('[data-cellars] button[aria-label=Close]').click(); await p.click('button[name=boomedit-save]'); await p.waitForSelector('a[data-keep-link][href]');
    check(`${name}: and Save leads into the messenger`, (await p.getAttribute('a[data-keep-link]', 'href')).startsWith(`${APP}/apps/tools/#keep=boomedit.`));

    await open('ebook', '.ebshelf'); await quiet('ebook');
    await p.click('button[name=ebook-example]'); await p.waitForSelector('.ebwin[data-ready=yes]');
    await p.click('button[name=ebook-next]'); await p.click('button[name=ebook-next]'); await p.waitForFunction(() => Number(document.querySelector('.ebwin').dataset.s) >= 2);
    await p.waitForTimeout(400); await shot('ebook');
    check(`${name}: a book is read right on the page, with its cover`, await p.frameLocator('iframe[name=ebook-frame]').locator('p').first().isVisible() && said.length === 0, said.join(' | '));
    await p.click('button[name=ebook-mark]'); await needs('ebook', 'keeping a bookmark');
    await p.click('button[name=ebook-back]'); await p.waitForSelector('.ebshelf');
    await p.click('button[name=ebook-keep]'); await needs('ebook', 'keeping a book on the shelf');

    // Calendar: an event of one's own, and no call without chats.
    await open('calendar', '.calendar[data-ready=true]'); await quiet('calendar');
    await p.click('button[name=cal-new]'); await p.click('button[name=cal-call]'); await needs('calendar', 'scheduling a call');
    await p.click('button[name=cal-event]'); await p.fill('input[name=ev-title]', 'Market day'); await p.click('button[name=ev-save]');
    await p.click('button[name=cal-list]'); await p.waitForSelector('text=Market day'); await shot('calendar');
    check(`${name}: an event of one's own is kept in this browser`, true);

    // Contacts.
    await open('contacts', 'button[name=ct-new]'); await quiet('contacts');
    await p.click('button[name=ct-new]'); await p.fill('input[name=ct-first]', 'Nomvula'); await p.fill('input[name=ct-last]', 'Dlamini'); await p.click('button[name=ct-save]');
    await p.waitForSelector('text=Nomvula Dlamini'); await shot('contacts');
    check(`${name}: a contact is kept in this browser`, true);

    // MultiAI: a talk written by hand; asking needs the Vault, so an account.
    await open('multiai', '.multiai[data-multiai=topic] [data-said=turn]'); await quiet('multiai'); await shot('multiai');
    check(`${name}: the example of MultiAI is whole, and says that it is one`, (await p.$$('[data-said=turn]')).length >= 3 && !!(await p.$('[data-said] math')) && /written by hand/.test(await p.textContent('[data-goes]')));
    await p.fill('textarea[name=ma-text]', 'And frogs?'); await p.click('button[name=ma-send]'); await needs('multiai', 'asking the AIs');
    await p.click('button[name=ma-back]'); await p.waitForSelector('.multiai[data-multiai=room]'); await p.click('button[name=ma-newtopic]'); await needs('multiai', 'a new topic');

    // Tester: a suite is written here; running it goes through our server.
    await open('tester', '[data-tester=list]'); await quiet('tester');
    await p.click('button[name=tester-new]'); await p.click('button[name=tester-add]'); await p.waitForSelector('[data-tester=step]');
    await p.fill('input[name=tester-url]', 'https://example.org/health'); await shot('tester');
    await p.click('button[name=tester-send]'); await needs('tester', 'sending a request');

    // Projects: an example to look around in and change; opening its parts and running need the account.
    await open('projects', '[data-project="Web shop"]'); await quiet('projects');
    await p.click('button[name=proj-open]'); await p.click('button[name=proj-env]:has-text("Prod")'); await p.waitForSelector('[data-part=Prod] [data-item=db]'); await shot('projects');
    await p.click('[data-part=Prod] button[name=proj-add]'); await p.click('button[name=proj-kind-link]'); await p.fill('input[name=proj-url]', 'status.example.com'); await p.click('button[name=proj-savelink]');
    check(`${name}: the example of Projects can be changed here`, !!(await p.waitForSelector('[data-name="status.example.com"]')));
    await p.click('[data-item=ssh] button[name=proj-item]'); await needs('projects', 'opening a terminal from it');
    await p.click('[data-command="Unit tests"] button[name=proj-runcommand]'); await needs('projects', 'running a command from it');

    // SSH client: a server is written down; connecting goes through our server.
    await open('ssh', 'button[name=ssh-new]'); await quiet('ssh');
    await p.click('button[name=ssh-new]'); await p.fill('input[name=ssh-host]', 'ann\x40example.org'); await p.click('button[name=ssh-bypassword]').catch(() => {}); await p.click('button[name=ssh-save]');
    await p.waitForSelector('button[name=ssh-connect]'); await shot('ssh');
    await p.click('button[name=ssh-connect]'); await needs('ssh', 'connecting to a server');

    // VPN.
    await open('vpn', 'button[name=vpn-new]'); await quiet('vpn');

    // Mail.
    await open('mail', '[data-mailkinds]'); await quiet('mail'); await p.click('button[name=mail-at-other]');
    await p.fill('input[name=mail-address]', 'ann\x40example.org'); await p.fill('[data-mailsetup] input[name=mail-password]', 'not a real one'); await shot('mail');
    await p.click('[data-mailsetup] button[name=mail-save]'); await needs('mail', 'signing in to a mailbox');

    // Monitor: the list is made here; a check is our server asking.
    await open('monitor', 'button[name=mon-add-web]'); await quiet('monitor');
    await p.click('button[name=mon-add-web]'); await p.fill('input[name=mon-url]', 'https://example.org/'); await p.click('button[name=mon-save]');
    await p.waitForSelector('button[name=mon-all]'); await shot('monitor'); await quiet('monitor, with a site written down,');
    await p.click('button[name=mon-all]'); await needs('monitor', 'checking a site');
    await p.reload(); await p.waitForSelector('button[name=mon-all], button[name=mon-row]');
    check(`${name}: the Monitor's list stays, and opening it again checks nothing`, !(await p.$('[data-need-account]')));

    // Sticker maker: the example is cut out and dressed in the browser; the model for one's own photo, and keeping, need the account.
    await open('stickers', 'button[name=st-example]'); await quiet('stickers');
    await p.click('button[name=st-example]'); await p.waitForSelector('[data-stickers=cut][data-busy=""]'); await p.click('button[name=st-next]'); await p.waitForSelector('[data-stickers=dress]');
    await p.fill('input[name=st-text]', 'Coffee?'); await p.click('button[name=st-add]'); await p.waitForSelector('[data-part=words]'); await shot('stickers'); await quiet('stickers, with a sticker made,');
    await p.click('button[name=st-done]'); await needs('stickers', 'keeping a sticker');
    check(`${name}: the model that cuts out was not asked for`, !reqs.some((u) => /onnx|depth-/.test(u)));

    // PhotoEdit: a photo is changed in the browser; saving it and 3D need the account.
    await open('photo', 'button[name=pe-example]'); await quiet('photo');
    await p.click('button[name=pe-example]'); await p.waitForSelector('[data-photoedit=open] canvas[data-painted]'); await p.click('button[name=pe-improve]');
    await p.click('button[name=pe-tab-filters]'); await p.click('button[name=pe-filter-film]'); await shot('photo'); await quiet('photo, with a photo changed,');
    await p.click('button[name=pe-save]'); await needs('photo', 'saving a photo');
    await p.click('button[name=pe-tab-3d]'); await needs('photo', 'making 3D from a photo');
    check(`${name}: nothing of the 3D part is on this site`, !existsSync(join(dir, 'assets')) || !readdirSync(join(dir, 'assets')).some((f) => /^depth-|\.onnx$/.test(f)));

    // Translator.
    await open('translate', 'button[name=tr-load]'); await quiet('translate');
    check(`${name}: no microphone on this site`, !(await p.$('button[name=tr-mic]')));
    await p.click('button[name=tr-load]'); await needs('translate', 'downloading a language');

    // VR chat: the room alone; meeting people needs the account. Whether this machine can draw in 3D or not, nothing is asked.
    await open('vr', '.vrchat[data-vr=start]'); await quiet('vr');
    check(`${name}: VR chat says how to start, with both Kinects and their drivers`, await p.$$eval('[data-vr-guide] details', (d) => d.map((x) => x.dataset.guide).join()) === 'screen,depth,headset,kinect2,kinect1' && await p.$('[data-guide=kinect1] a[href$="id=40278"]') !== null && await p.$('[data-guide=kinect2] a[href$="id=44559"]') !== null && (await p.$$('[data-guide] a[href$="GateCape-Kinect.zip"]')).length === 2);
    await p.click('button[name=vr-alone]');
    await p.waitForFunction(() => { const d = document.querySelector('.vrchat')?.dataset.vr; return d === 'alone' || !!document.querySelector('.vrchat .error'); });
    await quiet('vr, with the room open,'); await p.waitForTimeout(400); await shot('vr');
    if (await p.$('button[name=vr-leave]')) { check(`${name}: alone in the room there is no microphone and no camera`, !(await p.$('button[name=vr-mic]')) && !(await p.$('button[name=vr-figure]'))); await p.click('button[name=vr-leave]'); }
    await p.click('button[name=vr-meet]'); await needs('vr', 'meeting somebody');

    // Cars: the library is all there; a list of one's own and naming a car by its photo ask.
    await open('cars', 'button[name=cr-photo]'); await quiet('cars'); await shot('cars');
    await p.click('button[name=cr-make][data-make=Toyota]'); await p.click('.crlist button[name=cr-car]'); await p.waitForSelector('[data-car-name]'); await quiet('cars, with a car open,');
    await p.click('button[name=cr-mark]'); await needs('cars', 'marking a car');
    await p.click('button[name=cr-back]'); await p.click('button[name=cr-back]'); await p.click('button[name=cr-photo]'); await p.click('button[name=cr-load]'); await needs('cars', 'naming a car by its photo');

    // Money, the Disk and the Vault show examples.
    await open('money', '[data-money=open]'); await quiet('money'); await shot('money');
    check(`${name}: Money shows example cards`, /Black card/.test(await p.textContent('.money')));
    await p.click('button[name=money-again]'); await needs('money', 'asking the bank');
    await open('disk', 'button[name=disk-item]'); await quiet('disk'); await shot('disk');
    check(`${name}: the Disk shows example folders`, /Bakery/.test(await p.textContent('.modal.disk, [data-disk]')));
    await p.click('button[name=disk-newfolder]'); await p.fill('input[name=disk-name]', 'Mine').catch(() => {}); await p.click('button[name=disk-namego]').catch(() => {}); await needs('disk', 'making a folder');
    await open('fm', '[data-panel="0"] [data-name=Bakery]'); await quiet('fm'); await shot('fm');
    await p.keyboard.press('F5'); await p.click('button[name=fm-go]'); await needs('fm', 'copying in FM');
    await p.click('button[name=fm-f7]'); await p.fill('input[name=fm-line]', 'Mine'); await p.click('button[name=fm-go]'); await needs('fm', 'making a folder in FM');
    check(`${name}: and FM complains of nothing else`, !(await p.$('[data-fm-note]')) && (await p.locator('[data-panel="0"] .fmrow').count()) === 5);
    await open('vault', '[data-vault-try]'); await quiet('vault'); await shot('vault');
    await p.click('[data-entry="Old forum"] button[name=vault-item]'); await p.click('button[name=vault-show]');
    check(`${name}: an example entry opens`, (await p.textContent('[data-secret]')) === 'summer2019');
    await p.click('button[name=vault-edit]'); await needs('vault', 'changing an entry');
    await p.click('button[name=vault-back]'); await p.click('button[name=vault-maker]');
    const made = await p.textContent('[data-made]'); await p.click('button[name=vault-again]');
    check(`${name}: the password maker works`, made.length === 20 && (await p.textContent('[data-made]')) !== made);
    await p.click('button[name=vault-keep]'); await needs('vault', 'keeping a password');
    await p.click('.vault button[aria-label=Close]'); await p.waitForSelector('[data-vault-try]', { state: 'detached' });
    // DB shows an example database held in the page: it can be read, everything else asks for the sign-in.
    await open('db', '[data-db-try]'); await quiet('db'); await shot('db');
    await p.click('button[name=db-run]'); await p.waitForSelector('[data-result="0"] [data-grid]');
    check(`${name}: DB answers a statement from its example`, /SELECT 8/.test(await p.textContent("[data-tag]")) && /Rusks/.test(await p.textContent('[data-grid] tbody tr:first-child')));
    await p.fill('textarea[name=db-sql]', "SELECT count(*) FROM shop.orders WHERE note IS NOT NULL AND pieces >= 2"); await p.click('button[name=db-run]');
    check(`${name}: with a condition and a count`, await p.waitForSelector('[data-grid] tbody td:nth-child(2)').then(async (c) => /^\d+$/.test(await c.textContent())));
    await p.fill('textarea[name=db-sql]', 'SELECT * FROM pg_class'); await p.click('button[name=db-run]');
    check(`${name}: what the example has not is said plainly, with no sign-in question`, /has no table/.test(await p.textContent('[data-nothere]')) && !(await p.$('[data-need-account]')));
    await p.fill('textarea[name=db-sql]', 'DELETE FROM shop.orders'); await p.click('button[name=db-run]'); await needs('db', 'a statement that changes something');
    if (name === 'phone') await p.click('button[name=db-tree]');
    await p.click('button[name=db-rel][data-rel=products]'); await p.waitForSelector('[data-table=products] [data-grid]');
    await p.click('button[name=db-order][data-column=price]'); await p.click('button[name=db-order][data-column=price]');
    check(`${name}: a table of the example shows its rows, sorted by a press`, /Rusks/.test(await p.textContent('[data-table=products] tbody tr:first-child')) && /10 in all/.test(await p.textContent('[data-count]')));
    await p.fill('input[name=db-where]', "price < 30 AND in_stock = true"); await p.click('button[name=db-refresh]');
    check(`${name}: and narrows them with a condition`, /4 in all/.test(await p.textContent('[data-count]')), await p.textContent('[data-count]'));
    for (let i = 0; i < 2; i++) await p.click('[data-table=products] tbody tr:first-child td:nth-child(3)');
    await p.fill('input[name=db-in]', 'My own bun'); await p.keyboard.press('Enter');
    check(`${name}: the example can be edited in its grid`, /1 row changed/.test(await p.textContent('[data-draft]')) && !!(await p.$('td.chg')));
    await shot('db-edit'); await p.click('button[name=db-save]'); await needs('db', 'saving a change'); await p.click('button[name=db-drop]');
    await p.fill('textarea[name=db-tsql]', 'SELECT name FROM shop.customers LIMIT 3'); await p.click('button[name=db-trun]');
    check(`${name}: SQL written in the open table is answered there`, /SELECT 3/.test(await p.textContent('[data-tout] [data-tag]')));
    await p.click('button[name=db-trows]'); await p.waitForSelector('[data-tout]', { state: 'detached' });
    await p.click('button[name=db-tabstructure]');
    check(`${name}: the structure of a table`, /numeric\(10,2\)/.test(await p.textContent('[data-table=products]')));
    await p.click('button[name=db-own]'); await needs('db', 'adding a database of one\u2019s own');
    await p.click('.dbwin button[aria-label=Close]'); await p.waitForSelector('[data-db-try]', { state: 'detached' });
    // Git shows an example repository held in the page: changes, files and history can be read, everything else asks for the sign-in.
    const list = async () => { if (name === 'phone') await p.click('.gtpaneback'); };
    await open('git', '[data-git-try]'); await quiet('git'); await shot('git');
    check(`${name}: Git shows what changed in its example`, (await p.locator('button[name=git-change]').count()) > 0 && !(await p.$('[data-git-try] input[type=password], [data-git-try] input')));
    await p.click('button[name=git-change]'); await p.waitForSelector('[data-diff]'); await list();
    await p.fill('textarea[name=git-message]', 'Try'); await p.click('button[name=git-docommit]'); await needs('git', 'a commit');
    await p.click('button[name=git-tab-files]'); await p.click('button[name=git-file]'); await p.waitForSelector('.gtpane .gtsay'); await list();
    await p.click('button[name=git-tab-history]'); await p.click('[data-commit]'); await p.waitForSelector('[data-diff]'); await shot('git-history'); await list();
    await p.click('button[name=git-own]'); await needs('git', 'a repository of one\u2019s own');
    await p.click('.gtwin button[aria-label=Close]'); await p.waitForSelector('[data-git-try]', { state: 'detached' });
    // PDFs: an agreement written in the page is read and signed there; nothing of it is kept, and saving asks for the sign-in.
    await open('pdf', '[data-pdf=list]'); await quiet('pdf');
    await p.click('button[name=pdf-example]'); await p.waitForSelector('[data-pdf=open]');
    await p.waitForFunction(() => document.querySelector('.pfscroll [data-page]')?.dataset.drawn === 'ok');
    check(`${name}: PDFs draws the example's first page, ink on paper`, await p.evaluate(() => { const c = document.querySelector('.pfscroll [data-page] canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, Math.floor(c.height / 3)).data; let dark = 0, light = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 90) dark++; else if (d[i] > 240) light++; } return dark > 300 && light > dark * 5; }));
    await p.click('button[name=pdf-sign]');
    { const q = await p.locator('[data-pad]').boundingBox(); await p.mouse.move(q.x + q.width * 0.2, q.y + q.height * 0.7); await p.mouse.down(); for (const [x, y] of [[0.3, 0.3], [0.4, 0.7], [0.55, 0.35], [0.8, 0.6]]) await p.mouse.move(q.x + q.width * x, q.y + q.height * y, { steps: 5 }); await p.mouse.up(); }
    await p.click('button[name=pdf-sign-use]'); await p.waitForSelector('.pfmark.on[data-mark=ink]'); await shot('pdf');
    await p.click('button[name=pdf-text]'); await p.fill('textarea[name=pdf-text]', 'Thandi Mokoena'); await p.click('button[name=pdf-text-ok]'); await p.waitForSelector('.pfmark.on[data-mark=text]');
    check(`${name}: a signature and a name go on the page`, (await p.getAttribute('[data-pdf=open]', 'data-marks')) === '2');
    check(`${name}: nothing of the PDF or the signature is written into this browser`, await p.evaluate(async () => { for (const { name: n } of await indexedDB.databases()) { const db = await new Promise((ok) => { const r = indexedDB.open(n); r.onsuccess = () => ok(r.result); }); for (const st of db.objectStoreNames) { const keys = await new Promise((ok) => { const r = db.transaction(st).objectStore(st).getAllKeys(); r.onsuccess = () => ok(r.result); }); if (keys.some((k) => /^pdf/.test(String(k)))) return false; } db.close(); } return !Object.keys(localStorage).some((k) => /pdf/i.test(k)); }));
    await p.click('button[name=pdf-save]'); await needs('pdf', 'saving a PDF');
    await p.click('.pdfwin button[aria-label=Close]'); await p.waitForSelector('[data-pdf]', { state: 'detached' });
    check(`${name}: closing a tool leads to its page`, at() === '/apps/tools/pdfs/' && await p.isVisible('[data-app-page=pdf]'));

    check(`${name}: nothing outside this site was asked for`, asked.length === 0, asked.slice(0, 5).join(' '));
    check(`${name}: the site's Content-Security-Policy refused nothing`, said.length === 0, said.slice(0, 3).join(' | '));
    check(`${name}: nothing sideways`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await ctx.close();
  }
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) { console.log('FAIL', e.stack ?? e); failed = true; }
await b.close(); server.close(); rmSync(dir, { recursive: true, force: true });
console.log(failed ? 'TOOLS-TRY FAILED' : 'TOOLS-TRY PASSED');
process.exit(failed ? 1 : 0);
