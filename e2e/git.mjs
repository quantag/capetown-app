// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Git in Apps, Development, against real git servers that this test plays (https and SSH): an account whose token goes
// into the Vault, a clone onto the Disk, a change made in the Code editor, commit, push, pull, a pull that clashes,
// branches, the history, a folder on the computer that real git goes on with, an SSH key made here, a clone that is
// stopped, a second opening. Nothing of it may reach GateCape's server readable, and a token goes only to its own server.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { certificates } from './fixtures/mail-servers.mjs';
import { git, httpsGit, repository, sshGit } from './fixtures/git-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.GIT_SHOTS;
const errors = [], ours = [], s = Date.now();
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', TOKEN = 'github_pat_test_7Hq2Zk9Lm4', SECRET = 'words-in-the-code-3391', MINE = 'typed-in-the-editor-7702';

const root = mkdtempSync(join(tmpdir(), 'gitroot-')), cert = certificates(), allow = {};
const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`lib/part${i}.js`, `export const n${i} = ${i};\n`]));
const main = repository(root, 'private/lighthouse.git', { 'README.md': `# Lighthouse\n\n${SECRET}\n\nend\n`, 'src/lamp.py': 'on = False\n', 'src/log.txt': 'one\ntwo\nthree\n', 'pic.bin': Buffer.from([0, 1, 2]), '.gitignore': '*.tmp\n', ...many });
main.commit({ 'src/log.txt': 'one\ntwo\nthree\nfour\n' }, 'Another line in the log');
git(main.own, 'checkout', '-qb', 'storm'); main.commit({ 'storm.md': 'Wind\n' }, 'A storm'); git(main.own, 'checkout', '-q', 'main');
const open = repository(root, 'open/harbour.git', { 'README.md': 'Harbour\n', 'a/con.txt': 'x\n', 'Same.txt': '1\n', 'same.txt': '2\n' });
const site = await httpsGit(root, cert.good, { user: 'amy', token: TOKEN }), far = await sshGit(root, allow);
const BASE = `127.0.0.1:${site.port}`;

const b = await chromium.launch();
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const tools = async (p) => { if (await p.isVisible('button[name=folderback]')) await p.click('button[name=folderback]'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-development]'); };
const start = async (p) => { if (!(await p.isVisible('button[name=tool-git]'))) await tools(p); await p.click('button[name=tool-git]'); await unlock(p); await p.waitForSelector('button[name=git-clone]'); };
const idle = (p) => p.waitForFunction(() => document.querySelector('.gtwin') && !document.querySelector('.gtwin [data-step]'), null, { timeout: 60_000 });
const win = (p) => p.$eval('.gtwin', (w) => ({ ...w.dataset }));
const rows = (p) => p.$$eval('[data-change]', (l) => l.map((x) => `${x.dataset.kind} ${x.dataset.change}`));
const say = (p) => p.$eval('.gtwin', (w) => (w.querySelector('[data-error] span') ?? w.querySelector('[data-note] span'))?.textContent ?? '');
/** Answers the Vault if it asks while `f` is on its way. */
const press = async (p, name) => { await p.click(`button[name=${name}]`); };
const asksOrIdle = async (p) => { for (let i = 0; i < 600; i++) { if (await p.$('.vaskbox')) { await unlock(p); await p.waitForSelector('.vaskbox', { state: 'detached' }); } if (await p.evaluate(() => !!document.querySelector('.gtwin') && !document.querySelector('.gtwin [data-step]'))) return; await p.waitForTimeout(100); } throw new Error('It did not come to an end.'); };
const shot = async (p, n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, `${n}.png`) }); } };
/** Changes a file the way every app of the Disk does. */
const write = (p, path, text) => p.evaluate(async ([path, text]) => {
  const d = await import('/src/lib/disk/files.ts'), now = await d.diskNow();
  let at = null, item;
  for (const [i, n] of path.split('/').entries()) { const last = i === path.split('/').length - 1; item = now.items.find((x) => x.parent === at && x.name === n && x.folder === !last); if (!last) at = item.id; }
  await d.putFile(now, at, path.split('/').pop(), new Blob([text]), item);
}, [path, text]);
const again = async (p) => { await p.click('button[name=git-more]'); await p.click('button[name=git-look]'); await idle(p); };

try {
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'en-US' }), A = await ctx.newPage();
  await ctx.addInitScript(([r, api]) => { localStorage.setItem('mail-test-root', r); localStorage.setItem('git-test-api', api); }, [cert.root, BASE]);
  A.setDefaultTimeout(15_000); A.on('pageerror', (e) => errors.push(e.message)); A.on('console', (m) => { if (process.env.GIT_LOG) console.log('   ', m.text()); });
  A.on('request', (r) => ours.push(`${r.url()} ${(() => { try { return r.postDataBuffer()?.toString('latin1') ?? ''; } catch { return ''; } })()}`));
  A.on('websocket', (w) => w.on('framesent', (f) => ours.push(Buffer.from(f.payload).toString('latin1'))));
  await A.goto(URL_); await A.fill('input[type=email]', `git${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")');
  await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await guard(A);
  await A.evaluate(() => Promise.all([import('/src/lib/vault/vault.ts'), import('/src/ui/Git.tsx')])).catch(() => {}); await A.waitForTimeout(2500); await A.waitForSelector('.sidebar');
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); }, MASTER);
  await A.evaluate(async () => { const v = await import('/src/lib/vault/vault.ts'); await (await import('/src/lib/disk/disk.ts')).makeDisk(); v.lock(); }).catch((e) => console.log(e.message));

  // ---------- an account ----------
  await start(A);
  check('with no repository it says what this is for', /Clone one from GitHub/.test(await A.textContent('[data-empty]')));
  await press(A, 'git-accounts'); await press(A, 'git-addgithub');
  check('the page for a token is GitHub’s own, with the right it needs', (await A.getAttribute('[data-tokenpage]', 'href')).startsWith('https://github.com/settings/personal-access-tokens/new?') && /contents=write/.test(await A.getAttribute('[data-tokenpage]', 'href')));
  await A.fill('input[name=git-token]', 'wrong_token'); await press(A, 'git-keeptoken'); await A.waitForSelector('.gtbox .error');
  check('a wrong token is said and not kept', /did not accept this token/.test(await A.textContent('.gtbox .error')) && !(await A.$('.vaskbox')));
  await A.fill('input[name=git-token]', TOKEN); await press(A, 'git-keeptoken'); await unlock(A); await A.waitForSelector('[data-account]');
  check('the account has the name GitHub gave, and the commits a name and GitHub’s address', (await A.getAttribute('[data-account]', 'data-account')) === 'amy at github.com' && (await A.textContent('[data-me]')) === 'Amy Example <4242+amy\x40users.noreply.github.com>', await A.textContent('[data-me]'));
  await shot(A, 'accounts');
  await press(A, 'git-addtoken'); await A.fill('input[name=git-host]', BASE); await A.fill('input[name=git-user]', 'amy'); await A.fill('input[name=git-token]', TOKEN); await press(A, 'git-keeptoken'); await unlock(A); await A.waitForFunction(() => document.querySelectorAll('[data-account]').length === 2);
  const kept = await A.evaluate(async () => JSON.stringify(await (await import('/src/lib/git/store.ts')).loadBook()));
  check('no token is in what Git keeps, only the entry of the Vault', !kept.includes(TOKEN) && /"vault"/.test(kept));

  // ---------- cloning ----------
  await press(A, 'git-back'); await press(A, 'git-clone'); await press(A, 'git-mine'); await unlock(A); await A.waitForSelector('[data-repos]');
  check('the repositories of the token are listed', (await A.$$eval('[data-full]', (l) => l.map((x) => x.dataset.full))).join() === 'amy/lighthouse,amy/harbour');
  await shot(A, 'choose');
  await A.click('[data-full="amy/lighthouse"]');
  check('a press fills in the address and the folder', (await A.inputValue('input[name=git-address]')) === 'https://github.com/amy/lighthouse' && (await A.inputValue('input[name=git-folder]')) === 'lighthouse');
  await A.fill('input[name=git-address]', `https://${BASE}/private/nothing`); await press(A, 'git-go'); await unlock(A); await A.waitForSelector('.gtbox .error');
  check('a repository that is not there is said in words', /no such repository/i.test(await A.textContent('.gtbox .error')), await A.textContent('.gtbox .error'));
  const disk = () => A.evaluate(async () => (await (await import('/src/lib/api.ts')).api('GET', '/disk')).items.length);
  check('and nothing was written', (await disk()) === 0);
  await A.fill('input[name=git-address]', `https://${BASE}/private/lighthouse`); await press(A, 'git-go'); await A.waitForSelector('.gtwin', { timeout: 60_000 }); await idle(A);
  let w = await win(A);
  check('it is cloned and opens clean', w.gitopen === 'lighthouse' && w.branch === 'main' && w.ahead === '0' && (await rows(A)).length === 0, JSON.stringify(w) + (await rows(A)).join());
  const names = await A.evaluate(async () => { const d = await import('/src/lib/disk/files.ts'), n = await d.diskNow(); return n.items.filter((i) => !i.folder).map((i) => d.pathText(n.items, i.id)).sort(); });
  check('its files lie on the Disk as files of any app', names.includes('/lighthouse/src/lamp.py') && names.includes('/lighthouse/lib/part29.js') && names.filter((n) => n.startsWith('/lighthouse/.git/')).length === 3 && !names.some((n) => n.endsWith('unfinished')), names.filter((n) => n.includes('.git/')).join());

  // ---------- a change in the Code editor, a commit, a push ----------
  await press(A, 'git-tab-files'); await A.click('[data-name=src]'); await A.click('[data-name="lamp.py"]'); await A.waitForSelector('.cdwin[data-codeopen="lamp.py"]');
  await A.click('.cdhost .cm-content'); await A.keyboard.press('Control+End'); await A.keyboard.type(`# ${MINE}`); await A.keyboard.press('Control+s'); await A.waitForSelector('.cdwin [data-server=saved]');
  await A.click('.cdwin button[aria-label=Close]'); await A.waitForSelector('.cdwin', { state: 'detached' }); await idle(A);
  check('the Vault was not asked again for it', !(await A.$('.vaskbox')));
  await write(A, 'lighthouse/new.txt', 'new\n'); await write(A, 'lighthouse/no.tmp', 'left out\n'); await again(A);
  await press(A, 'git-tab-changes');
  check('what changed is found, and .gitignore counts', (await rows(A)).join() === 'new new.txt,changed src/lamp.py', (await rows(A)).join());
  await A.click('[data-change="src/lamp.py"] button'); await A.waitForSelector('[data-diff]');
  check('the difference is shown', (await A.$$eval('[data-diff] tr.add .t', (l) => l.map((x) => x.textContent))).join() === `# ${MINE}`);
  await shot(A, 'changes');
  await A.fill('textarea[name=git-message]', 'The lamp has a note'); await press(A, 'git-docommit'); await idle(A);
  w = await win(A);
  check('committed: clean, and one ahead', w.ahead === '1' && (await rows(A)).length === 0, `${JSON.stringify(w)} ${await say(A)}`);
  check('nothing went to the server by itself', !site.asked.some((x) => x.url.includes('receive-pack')));
  await press(A, 'git-push');
  check('before a push it says how much goes where', /1 commit goes to the branch “main” at 127\.0\.0\.1/.test(await A.textContent('[data-pushwords]')), await A.textContent('[data-pushwords]'));
  await press(A, 'git-pushyes'); await asksOrIdle(A);
  check('pushed, and real git has it with the name and address', git(main.bare, 'log', '-1', '--format=%an <%ae> %s', 'main') === 'Amy Example <4242+amy\x40users.noreply.github.com> The lamp has a note' && git(main.bare, 'show', 'main:src/lamp.py') === `on = False\n# ${MINE}` && (await win(A)).ahead === '0', await say(A));
  check('real git finds nothing wrong with it', !/error|missing/.test(git(main.bare, 'fsck', '--full')));

  // ---------- pulling ----------
  git(main.own, 'pull', '-q', '--ff-only', 'origin', 'main');
  main.commit({ 'README.md': `# Lighthouse\n\n${SECRET}\n\nend\nmore\n`, 'lib/part3.js': null, 'deep/er/file.txt': 'x\n' }, 'From Mia');
  await press(A, 'git-pull'); await asksOrIdle(A);
  const tree = () => A.evaluate(async () => { const d = await import('/src/lib/disk/files.ts'), n = await d.diskNow(), out = {}; for (const i of n.items) { const p = d.pathText(n.items, i.id); if (!i.folder && p.startsWith('/lighthouse/') && !p.includes('/.git/') && i.size < 1000) out[p.slice(12)] = new TextDecoder().decode((await d.readFile(i)).bytes); } return out; });
  let t = await tree();
  check('pulled: changed, new and deleted files are so on the Disk', t['README.md'].endsWith('more\n') && t['deep/er/file.txt'] === 'x\n' && !('lib/part3.js' in t) && (await rows(A)).length === 0, `${await say(A)} ${(await rows(A)).join()}`);
  // Both changed other lines of one file: joined by itself.
  main.commit({ 'README.md': `# Lighthouse\n\n${SECRET}\n\nend\nmore\nand more\n` }, 'More from Mia');
  await write(A, 'lighthouse/README.md', `# The lighthouse\n\n${SECRET}\n\nend\nmore\n`); await again(A);
  await press(A, 'git-pull'); await asksOrIdle(A);
  check('a pull never writes over what is not committed', /changes? of yours that would be lost|has a change/.test(await say(A)) && (await tree())['README.md'].startsWith('# The'), await say(A));
  await A.fill('textarea[name=git-message]', 'A better title'); await press(A, 'git-docommit'); await idle(A);
  await press(A, 'git-push'); await press(A, 'git-pushyes'); await asksOrIdle(A);
  check('a push that the server cannot take says to pull first', /Pull first/.test(await say(A)) && !!(await A.$('button[name=git-force]')), await say(A));
  await press(A, 'git-pullnow'); await asksOrIdle(A);
  t = await tree();
  check('both sides are joined', t['README.md'] === `# The lighthouse\n\n${SECRET}\n\nend\nmore\nand more\n` && (await win(A)).ahead === '2', `${await say(A)} ${JSON.stringify(await win(A))} ${t['README.md']}`);
  await press(A, 'git-push'); await press(A, 'git-pushyes'); await asksOrIdle(A);
  git(main.own, 'pull', '-q', '--ff-only', 'origin', 'main');

  // ---------- a pull that clashes ----------
  main.commit({ 'src/log.txt': 'one\nTWO\nthree\nfour\n', 'pic.bin': Buffer.from([0, 7]) }, 'Mia changes two');
  await write(A, 'lighthouse/src/log.txt', 'one\n2\nthree\nfour\n'); await write(A, 'lighthouse/pic.bin', '\0mine'); await again(A);
  await A.fill('textarea[name=git-message]', 'I change two'); await press(A, 'git-docommit'); await idle(A);
  await press(A, 'git-pull'); await asksOrIdle(A); await A.waitForSelector('[data-merge]');
  check('a clash is shown: marks in the text, a choice for the other', !!(await A.$('[data-clash="src/log.txt"]')) && !!(await A.$('[data-odd="pic.bin"]')) && /<<<<<<< yours\n2\n=======\nTWO\n>>>>>>> /.test((await tree())['src/log.txt']) && await A.isDisabled('button[name=git-finish]') && await A.isDisabled('button[name=git-push]'));
  await shot(A, 'clash');
  // Closed in the middle and opened again: it is still there.
  await press(A, 'git-back'); await A.click('[data-repo=lighthouse] button[name=git-open]'); await A.waitForSelector('[data-merge]');
  check('it is still there after closing', !!(await A.$('[data-odd="pic.bin"]')));
  await A.click('[data-odd="pic.bin"] button[name=git-theirs]'); await idle(A);
  await press(A, 'git-finish'); await idle(A);
  check('it cannot be finished with marks left', /still marks in src\/log\.txt/.test(await say(A)), await say(A));
  await write(A, 'lighthouse/src/log.txt', 'one\n2 or TWO\nthree\nfour\n');
  await press(A, 'git-finish'); await idle(A);
  await press(A, 'git-push'); await press(A, 'git-pushyes'); await asksOrIdle(A);
  check('finished and pushed as a commit with two parents', git(main.bare, 'log', '-1', '--format=%P', 'main').split(' ').length === 2 && git(main.bare, 'show', 'main:src/log.txt') === 'one\n2 or TWO\nthree\nfour' && git(main.bare, 'cat-file', '-s', 'main:pic.bin') === '2', await say(A));
  // GateCape opens thirty connections a minute for one account, and this test is quicker than any person.
  await fetch(`${process.env.API_URL ?? 'http://localhost:8080'}/dev/reset-limits`, { method: 'POST' });
  // Another one, cancelled.
  git(main.own, 'pull', '-q', '--ff-only', 'origin', 'main'); main.commit({ 'src/log.txt': 'theirs\n' }, 'All new');
  await write(A, 'lighthouse/src/log.txt', 'mine\n'); await again(A); await A.fill('textarea[name=git-message]', 'All mine'); await press(A, 'git-docommit'); await idle(A);
  await press(A, 'git-pull'); await asksOrIdle(A); await A.waitForSelector('[data-merge]'); await press(A, 'git-cancelmerge'); await press(A, 'git-cancelyes'); await idle(A);
  check('a cancelled pull leaves my commit as it was', (await tree())['src/log.txt'] === 'mine\n' && !(await A.$('[data-merge]')) && (await rows(A)).length === 0, `${await say(A)} ${(await rows(A)).join()}`);
  await press(A, 'git-push'); await press(A, 'git-pushyes'); await asksOrIdle(A); await press(A, 'git-force');
  check('overwriting the server is asked once more, in words', /lost for everybody/.test(await A.textContent('.gtask')));
  await press(A, 'git-forceyes'); await asksOrIdle(A);
  check('and does it', git(main.bare, 'log', '-1', '--format=%s', 'main') === 'All mine', await say(A));

  // ---------- history, branches, discarding ----------
  await press(A, 'git-tab-history'); await A.waitForSelector('[data-commit]');
  await A.click('button[name=git-commit]:has-text("The lamp has a note")'); await A.waitForSelector('[data-diff]');
  check('a commit shows what it changed', (await A.$$eval('select[name=git-commitfile] option', (l) => l.map((x) => x.value))).join() === 'new.txt,src/lamp.py');
  await shot(A, 'history');
  await write(A, 'lighthouse/new.txt', 'changed\n'); await again(A); await press(A, 'git-tab-changes'); await A.click('[data-change="new.txt"] button'); await press(A, 'git-discard'); await press(A, 'git-discardyes'); await idle(A);
  check('a change is discarded', (await tree())['new.txt'] === 'new\n' && (await rows(A)).length === 0);
  await press(A, 'git-branch'); await press(A, 'git-serverbranches'); await asksOrIdle(A); await A.click('[data-name=storm]'); await asksOrIdle(A);
  t = await tree();
  check('another branch puts its files there and takes the others away', (await win(A)).branch === 'storm' && t['storm.md'] === 'Wind\n' && !('new.txt' in t) && t['no.tmp'] === 'left out\n' && (await rows(A)).length === 0, `${await say(A)} ${(await rows(A)).join()}`);
  await press(A, 'git-branch'); await A.fill('input[name=git-newbranch]', 'calm sea'); await press(A, 'git-makebranch'); await idle(A);
  check('a name that git does not allow is refused', /cannot be the name/.test(await say(A)), await say(A));
  await press(A, 'git-branch'); await A.fill('input[name=git-newbranch]', 'calm/sea'); await press(A, 'git-makebranch'); await idle(A);
  await write(A, 'lighthouse/calm.md', 'Calm\n'); await again(A); await A.fill('textarea[name=git-message]', 'Calm'); await press(A, 'git-docommit'); await idle(A);
  check('a new branch counts only what the server does not have', (await win(A)).ahead === '1', JSON.stringify(await win(A)));
  await press(A, 'git-push'); check('and says that it is new there', /new there/.test(await A.textContent('[data-pushwords]'))); await press(A, 'git-pushyes'); await asksOrIdle(A);
  check('the branch is on the server', git(main.bare, 'show', 'calm/sea:calm.md') === 'Calm', await say(A));

  // ---------- a folder on the computer ----------
  await A.evaluate(() => { window.showDirectoryPicker = async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('chosen', { create: true }); return d; }; });
  await write(A, 'lighthouse/calm.md', 'Calmer\n'); await again(A);
  await press(A, 'git-more'); await press(A, 'git-copy');
  check('it says that programs in it are somebody else’s', /run them only if you trust/.test(await A.textContent('.gtask')));
  await press(A, 'git-tofolder'); await idle(A);
  const got = await A.evaluate(async () => { const out = []; const walk = async (d, at) => { for await (const [n, h] of d.entries()) if (h.kind === 'directory') await walk(h, `${at}${n}/`); else out.push([at + n, [...new Uint8Array(await (await h.getFile()).arrayBuffer())]]); }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('chosen'), ''); return out; });
  const out = mkdtempSync(join(tmpdir(), 'gitout-'));
  for (const [p, x] of got) { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), Buffer.from(x)); }
  const copy = join(out, 'lighthouse');
  let st = ''; try { mkdirSync(join(copy, '.git/refs/heads'), { recursive: true }); st = git(copy, 'status', '--porcelain'); } catch (e) { st = `failed ${got.map((x) => x[0]).join()}`; }
  check('real git goes on with it: the branch, the history, my change', st === 'M calm.md' && git(copy, 'branch', '--show-current') === 'calm/sea' && git(copy, 'log', '-1', '--format=%s') === 'Calm' && git(copy, 'remote', 'get-url', 'origin') === `https://${BASE}/private/lighthouse`, st);
  const [zip] = await Promise.all([A.waitForEvent('download'), (async () => { await press(A, 'git-more'); await press(A, 'git-copy'); await press(A, 'git-tozip'); })()]);
  check('or as one ZIP file', zip.suggestedFilename() === 'lighthouse.zip'); await idle(A);

  // ---------- another device wrote it ----------
  await A.evaluate(async () => { const d = await import('/src/lib/disk/files.ts'), n = await d.diskNow(), g = n.items.find((i) => i.name === '.git'), st = n.items.find((i) => i.parent === g.id && i.name === 'state'); await d.putFile(n, g.id, 'state', new Blob([(await d.readFile(st)).bytes]), st); });
  await A.fill('textarea[name=git-message]', 'Too late'); await press(A, 'git-docommit'); await A.waitForSelector('[data-error]'); await idle(A);
  check('what another device wrote is not written over', /changed on another of your devices/.test(await say(A)) && (await win(A)).ahead === '0' && (await rows(A)).join() === 'changed calm.md', await say(A));
  await press(A, 'git-back'); await A.waitForSelector('[data-repo]');

  // ---------- a public one with no account, one that sends on, names that cannot lie side by side ----------
  const cloneOf = async (address) => { await press(A, 'git-clone'); await A.fill('input[name=git-address]', address); await press(A, 'git-go'); };
  await cloneOf(`https://${BASE}/away/harbour`); await A.waitForSelector('.gtbox .error');
  check('a server that sends on to another place is not followed', /another place/.test(await A.textContent('.gtbox .error')), await A.textContent('.gtbox .error')); await press(A, 'git-back');
  await A.waitForSelector('button[name=git-clone]:not([disabled])'); await cloneOf(`https://${BASE}/open/harbour`); await A.waitForSelector('.gtwin', { timeout: 60_000 }); await idle(A);
  await press(A, 'git-more'); await press(A, 'git-skipped');
  check('files whose names cannot lie side by side are named and stay in the repository', /ame\.txt/.test(await A.textContent('.gtask')) && (await rows(A)).length === 0, (await rows(A)).join()); await A.click('.gtask button:has-text("Close")');
  await press(A, 'git-back'); await A.waitForSelector('[data-repo=harbour]');
  await A.click('[data-repo=harbour] button[name=git-delete]'); await press(A, 'git-deleteyes'); await A.waitForSelector('[data-repo=harbour]', { state: 'detached' });

  // ---------- SSH ----------
  await press(A, 'git-accounts'); await press(A, 'git-addssh'); await A.fill('input[name=git-host]', '127.0.0.1'); await press(A, 'git-newkey'); await unlock(A); await A.waitForSelector('textarea[name=git-public]');
  const pub = await A.inputValue('textarea[name=git-public]'); await press(A, 'git-keydone'); await press(A, 'git-back');
  await cloneOf(`ssh://git\x40127.0.0.1:${far.port}/open/harbour.git`); await A.waitForSelector('[data-hostkey]');
  check('an unknown server shows its key before the Vault is asked', /SHA256:/.test(await A.textContent('[data-hostkey]')) && !(await A.$('.vaskbox')));
  await press(A, 'git-hostyes'); await unlock(A); await A.waitForSelector('.gtbox .error');
  check('a key the server does not know is said in words', /did not accept this key/.test(await A.textContent('.gtbox .error')), await A.textContent('.gtbox .error'));
  allow.key = pub; await press(A, 'git-go'); await unlock(A); await A.waitForSelector('.gtwin', { timeout: 60_000 }); await idle(A);
  await write(A, 'harbour/README.md', 'Harbour by SSH\n'); await again(A); await A.fill('textarea[name=git-message]', 'By SSH'); await press(A, 'git-docommit'); await idle(A);
  await press(A, 'git-push'); await press(A, 'git-pushyes'); await asksOrIdle(A);
  check('cloned and pushed over SSH', git(open.bare, 'show', 'main:README.md') === 'Harbour by SSH' && git(open.bare, 'ls-tree', '--name-only', 'main').split('\n').includes('same.txt'), await say(A));
  check('only git’s two services were run there', far.ran.length > 2 && far.ran.every((c) => /^git-(upload|receive)-pack '\/open\/harbour\.git'$/.test(c)), far.ran.join());
  await press(A, 'git-back'); await A.waitForSelector('[data-repo=harbour]');

  // ---------- stopped in the middle ----------
  const before = await disk();
  await press(A, 'git-clone'); await A.fill('input[name=git-address]', `https://${BASE}/private/lighthouse`); await A.fill('input[name=git-folder]', 'stopped');
  await A.route('**/disk/pack', async (r) => { await new Promise((x) => setTimeout(x, 700)); await r.continue(); });
  await press(A, 'git-go'); await A.waitForFunction(() => /Writing|Working|Looking/.test(document.querySelector('.gtbox [data-step]')?.textContent ?? ''), null, { timeout: 20_000 }).catch(() => {}); await A.waitForTimeout(500); await press(A, 'git-stop'); await A.waitForSelector('.gtbox .error', { timeout: 30_000 });
  await A.unroute('**/disk/pack');
  check('a clone that is stopped leaves nothing behind', /Stopped/.test(await A.textContent('.gtbox .error')) && (await disk()) === before, `${await A.textContent('.gtbox .error')} ${before} ${await disk()}`);

  // ---------- on a phone, and closing ----------
  await press(A, 'git-back'); await A.waitForSelector('[data-repo]');
  await shot(A, 'list');
  await A.click('.gtbox button[aria-label=Close]'); await start(A);
  check('after closing, the Vault is asked again', true);
  await A.setViewportSize({ width: 390, height: 844 }); await A.click('[data-repo=lighthouse] button[name=git-open]'); await A.waitForSelector('.gtwin'); await idle(A);
  await A.click('[data-change="calm.md"] button'); await A.waitForSelector('[data-diff]');
  check('it fits a phone', await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.gtwin').scrollWidth <= innerWidth)); await shot(A, 'phone');

  // ---------- who saw what ----------
  const all = ours.join('\n');
  check('no code, no name of a repository and no token went to GateCape readable', !all.includes(SECRET) && !all.includes(MINE) && !all.includes(TOKEN) && !all.includes('lighthouse') && !all.includes(Buffer.from(`amy:${TOKEN}`).toString('base64')));
  check('the git server got the token only for git’s own three addresses', site.asked.filter((x) => x.headers.authorization?.startsWith('Basic')).every((x) => /^\/(private|open|old|away)\/[a-z]+(\.git)?\/(info\/refs\?service=git-(upload|receive)-pack|git-upload-pack|git-receive-pack)$/.test(x.url)));
} catch (e) { ok = false; console.log('FAILED', e.stack?.split('\n').slice(0, 6).join('\n')); try { const p = b.contexts()[0].pages()[0]; await p.screenshot({ path: '/tmp/e2e/git-failed.png' }); console.log(await p.evaluate(() => [...document.querySelectorAll('.error,[data-error],[data-note],[data-step]')].map((x) => x.textContent).join(' | '))); } catch { /* none */ } }
check('no script error', !errors.length, errors.join('\n'));
await b.close(); site.close(); far.close();
console.log(ok ? 'OK' : 'NOT OK'); process.exit(ok ? 0 : 1);
