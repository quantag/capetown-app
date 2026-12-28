// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The code editor and the Disk: "Open from the Disk" asks the Vault for the Disk's key and leads through the folders;
// a file opens, is changed on the Disk only by Save, and is read afresh the next time; a file that another device
// took away is not written by itself; "Save to the Disk" puts a file of the device there; no text reaches the server
// in the clear; after the editor was closed the key is asked for again.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173';
const errors = [], ours = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', SECRET = 'words-of-the-code-file-5512', MINE = 'typed-in-the-editor-8843', NEW = 'a-new-file-for-the-disk-2207';
mkdirSync('/tmp/e2e/code-disk', { recursive: true });
writeFileSync('/tmp/e2e/code-disk/hello.py', `# ${SECRET}\nprint("hello")\n`);

const b = await chromium.launch(), s = Date.now(), W = '.modal.disk';
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tools = async (p) => { if (await p.isVisible('button[name=folderback]')) await p.click('button[name=folderback]'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-development]'); };
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) { if (true) { await p.click('.vaskbox button[name=vault-face]'); return; } await p.click('.vaskbox button[name=vault-use-password]'); } await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const server = (p) => p.evaluate(async () => (await import('/src/lib/api.ts')).api('GET', '/disk'));
const text = (p) => p.$$eval('.cdhost .cm-line', (l) => l.map((x) => x.textContent).join('\n'));
const type = async (p, t) => { await p.click('.cdhost .cm-content'); await p.keyboard.press('Control+End'); await p.keyboard.type(t); await p.waitForSelector('[data-kept=yes]'); };
const state = (p, st) => p.waitForSelector(`.cdwin [data-server=${st}]`, { timeout: 20_000 });
const entries = (p) => p.$$eval('.dfwin [data-entry]', (l) => l.map((x) => x.dataset.entry));
const editor = async (p) => { if (!(await p.isVisible('button[name=tool-code]'))) await tools(p); await p.click('button[name=tool-code]'); await p.waitForSelector('.cdshelf'); };
try {
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1280, height: 800 }, locale: 'en-US' }), A = await ctx.newPage();
  A.setDefaultTimeout(10_000); A.on('pageerror', (e) => errors.push(e.message));
  A.on('request', (r) => ours.push(`${r.url()} ${r.postData() ?? ''}`));
  A.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await A.goto(URL_); await A.fill('input[type=email]', `cdk${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")');
  await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await guard(A);
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await A.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await A.waitForTimeout(2000); await A.waitForSelector('.sidebar');

  // Before there is a Disk: said in words, with no Vault asked.
  await tools(A); await editor(A);
  await A.click('button[name=code-disk]'); await A.waitForSelector('.dfwin .error');
  check('with no Disk yet it says where to make one', /You have no Disk yet/.test(await A.textContent('.dfwin .error')) && !(await A.$('.vaskbox')));
  await A.click('.dfwin button[aria-label=Close]'); await A.click('.cdshelf button[aria-label=Close]').catch(() => A.keyboard.press('Escape'));

  // A Vault and a Disk with a folder and a file, made in the Disk's own window.
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  // The Disk is in another folder than the editor.
  if (!(await A.isVisible('button[name=folderback]'))) await tools(A);
  await A.click('button[name=folderback]'); await A.click('button[name=folder-productivity]');
  await A.click('button[name=tool-disk]'); await A.waitForSelector(`${W}[data-disk=new]`);
  await A.click('button[name=disk-make]'); await unlock(A); await A.waitForSelector(`${W}[data-disk=code]`);
  const code = (await A.textContent(`${W} [data-code]`)).trim();
  await A.fill('input[name=disk-codeend]', code.slice(-5)); await A.click('button[name=disk-codedone]'); await A.waitForSelector(`${W}[data-disk=open]`);
  await A.click('button[name=disk-newfolder]'); await A.fill('input[name=disk-name]', 'src'); await A.click('button[name=disk-namego]'); await A.waitForSelector(`${W} .dkrow[data-name="src"]`);
  await A.setInputFiles('input[name=disk-files]', ['/tmp/e2e/code-disk/hello.py']); await A.waitForSelector(`${W} .dkrow[data-name="hello.py"]`);
  await A.click(`${W} button[aria-label=Close]`);
  await A.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock());
  const first = (await server(A)).items.find((x) => x.file);

  // Opening from the Disk.
  await editor(A);
  await A.click('button[name=code-disk]'); await A.waitForSelector('.vaskbox');
  check('the Vault says what it is opened for', /To open your Disk/.test(await A.textContent('.vaskbox')));
  await A.click('.vaskbox button[aria-label=Close]'); await A.waitForSelector('.dfwin', { state: 'detached' });
  check('with the Vault shut nothing opens, and nothing is complained of', !(await A.$('.cdshelf .error')));
  await A.click('button[name=code-disk]'); await unlock(A); await A.waitForSelector('.dfwin[data-diskdir="/"]');
  check('the Disk is shown: folders first, then files', (await entries(A)).join() === 'src,hello.py', (await entries(A)).join());
  await A.click('.dfwin [data-entry="src"]'); await A.waitForSelector('.dfwin[data-diskdir="/src"]');
  check('into a folder, which is empty', !!(await A.$('.dfwin [data-empty]')) && (await entries(A)).length === 0);
  await A.click('.dfwin button[name=diskfiles-up]'); await A.waitForSelector('.dfwin[data-diskdir="/"]');
  await A.click('.dfwin [data-entry="hello.py"]'); await A.waitForSelector('.cdwin[data-codeopen="hello.py"]');
  check('a file of the Disk opens with its colours', await text(A) === `# ${SECRET}\nprint("hello")\n` && await A.getAttribute('.cdwin', 'data-lang') === 'py', await text(A));
  check('the window says where it is', (await A.textContent('[data-where]')) === 'Disk: /hello.py' && await state(A, 'saved').then(() => true) && /As on the Disk/.test(await A.textContent('.shfoot')));

  // Typing stays on the device; Save writes the Disk, with no question.
  await type(A, `# ${MINE}\n`); await state(A, 'ahead');
  check('typing changes nothing on the Disk', (await server(A)).items.find((x) => x.file)?.file === first.file);
  await A.keyboard.press('Control+s'); await state(A, 'saved');
  const after = (await server(A)).items;
  check('Save puts the text on the Disk as one file, the old one is gone', after.length === 2 && after.filter((x) => x.file).length === 1 && after.find((x) => x.file).file !== first.file && !(await A.$('.cdask')), JSON.stringify(after.map((x) => x.id)));
  check('no text and no name went to the server in the clear', !ours.some((x) => x.includes(SECRET) || x.includes(MINE) || x.includes('hello.py')));
  await A.click('button[name=code-back]'); await A.waitForSelector('.cdshelf');
  check('the list says that it is a file of the Disk', /Disk: \/hello\.py/.test(await A.textContent('[data-code="hello.py"]')));
  await A.click('button[name=code-disk]'); await A.waitForSelector('.dfwin[data-diskdir="/"]');
  check('while the editor is open the key is not asked for again', !(await A.$('.vaskbox')));
  await A.click('.dfwin [data-entry="hello.py"]'); await A.waitForSelector('.cdwin[data-codeopen="hello.py"]');
  check('opened again it is read from the Disk, with what was saved, and stays one entry', (await text(A)).endsWith(`# ${MINE}\n`) && (await A.$$('.cdtab[data-tab="hello.py"]')).length === 1, await text(A));

  // Another device took the file away meanwhile.
  await A.evaluate(async (id) => (await import('/src/lib/api.ts')).api('POST', '/disk/delete', { ids: [id] }), after.find((x) => x.file).id);
  await type(A, '# more\n'); await A.keyboard.press('Control+s'); await A.waitForSelector('.cdask[data-ask=changed]');
  check('a file that changed on the Disk is not written by itself', (await server(A)).items.length === 1 && /changed or deleted on the Disk/.test(await A.textContent('.cdask')));
  await A.click('button[name=code-server-no]'); await state(A, 'ahead');
  await A.keyboard.press('Control+s'); await A.waitForSelector('.cdask[data-ask=changed]'); await A.click('button[name=code-server-yes]'); await state(A, 'saved');
  check('"Write over it" puts it back', (await server(A)).items.filter((x) => x.file).length === 1);

  // A file of the device goes onto the Disk.
  await A.click('button[name=code-newtab]'); await A.fill('input[name=code-newname]', 'hello.py'); await A.keyboard.press('Enter'); await A.waitForSelector('.cdtab.on[data-tab^="hello"]');
  await type(A, `// ${NEW}\n`);
  await A.click('button[name=code-more]'); await A.click('.cdmenu button:text-is("Save to the Disk…")'); await A.waitForSelector('.dfwin[data-diskdir="/"]');
  await A.click('button[name=diskfiles-save]'); await A.waitForSelector('[data-disksame]');
  check('a file of the same name is not replaced by itself', (await server(A)).items.filter((x) => x.file).length === 1);
  await A.click('button[name=diskfiles-both]'); await state(A, 'saved');
  const where = await A.textContent('[data-where]');
  check('"Keep both" puts it there under a free name', /^Disk: \/hello \(\d\)\.py$/.test(where) && (await server(A)).items.filter((x) => x.file).length === 2, where);
  check('and nothing of it went in the clear', !ours.some((x) => x.includes(NEW)));
  await type(A, '// again\n'); await A.keyboard.press('Control+s'); await state(A, 'saved');
  check('from then on Save writes the Disk', (await server(A)).items.filter((x) => x.file).length === 2);

  // Closed and opened again: the key was let go.
  await A.click('button[name=code-back]'); await A.waitForSelector('.cdshelf'); await A.click('.cdshelf button[aria-label=Close]'); await A.waitForSelector('.cdshelf', { state: 'detached' });
  await editor(A); await A.click('button[name=code-disk]'); await A.waitForSelector('.vaskbox');
  check('after the editor was closed the Vault is asked again', true);
  await unlock(A); await A.waitForSelector('.dfwin[data-diskdir="/"]');
  check('both files are there', (await entries(A)).filter((n) => n.startsWith('hello')).length === 2, (await entries(A)).join());
  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/code-disk.png` });
} catch (e) { ok = false; console.log('FAILED', e.message.split('\n').slice(0, 6).join('\n')); }
check('no errors in the page', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
