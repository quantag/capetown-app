// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the code editor with files on a server, against an SSH server with SFTP that this test plays itself
// (the package ssh2). Where it stops (a key that was never checked), walking through folders, names that try to
// mislead, opening, the question before the first Save of a file, the copy made before writing, a file that changed
// on the server meanwhile, Windows line ends, a link, what is kept over a reload, and one line for all of it.
// The SFTP packets themselves, the other way of writing and a hostile server: apps/web/test/sftp.test.ts.
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const req = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url));
const { Server, utils } = req('ssh2');
const { STATUS_CODE: ST } = utils.sftp;
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, v, v ? '' : more ?? ''); if (!v) ok = false; };
const s = Date.now();

// ---------- the server ----------
const seen = { keys: new Set(), tries: [], lines: 0, log: [] };
const fs = new Map();
const dir = (p) => fs.set(p, { dir: true, data: Buffer.alloc(0), mode: 0o040755, mtime: 1 });
const file = (p, text, mode = 0o100644) => fs.set(p, { data: Buffer.from(text), mode, mtime: 1 });
dir('/'); dir('/home'); dir('/home/key'); dir('/home/key/site'); dir('/etc');
file('/home/key/app.py', 'import os\n\nprint(os.name)\n');
file('/home/key/win.bat', 'echo one\r\necho two\r\n', 0o100600);
file('/home/key/site/index.html', '<h1>Hello</h1>\n');
file('/home/key/photo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
file('/home/key/huge.log', Buffer.alloc(5_000_000, 0x61));
file('/home/key/a\u202egnp.sh', 'echo hidden\n');
file('/etc/motd', 'welcome\n');
fs.set('/home/key/link.conf', { link: '/etc/motd', data: Buffer.alloc(0), mode: 0o120777, mtime: 1 });
const attrs = (x) => ({ mode: x.mode, uid: 1000, gid: 1000, size: x.data.length, atime: x.mtime, mtime: x.mtime });
const real = (p) => { const parts = []; for (const q of (p.startsWith('/') ? p : `/home/key/${p}`).split('/')) { if (q === '..') parts.pop(); else if (q && q !== '.') parts.push(q); } const r = `/${parts.join('/')}`; return fs.get(r)?.link ?? r; };
function sshd() {
  const srv = new Server({ hostKeys: [generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })] }, (c) => {
    seen.lines++;
    c.on('error', () => {});
    c.on('authentication', (x) => {
      seen.tries.push(`${x.username}/${x.method}`);
      if (x.method !== 'publickey') return x.reject(['publickey']);
      const k = [...seen.keys].map((p) => utils.parseKey(p)).find((p) => p.type === x.key.algo && p.getPublicSSH().equals(x.key.data));
      return k && (!x.signature || k.verify(x.blob, x.signature, x.hashAlgo) === true) ? x.accept() : x.reject(['publickey']);
    });
    c.on('ready', () => c.on('session', (accept) => {
      const ses = accept();
      ses.on('pty', (a) => a?.());
      ses.on('shell', (a) => { const io = a(); io.write('Welcome\r\n$ '); });
      ses.on('sftp', (a) => {
        const sftp = a(), open = new Map(); let n = 0;
        const h = (x) => { const id = Buffer.from(`h${n++}`); open.set(id.toString(), x); return id; };
        sftp.on('REALPATH', (id, p) => { const r = real(p); fs.has(r) ? sftp.name(id, [{ filename: r, longname: r, attrs: {} }]) : sftp.status(id, ST.NO_SUCH_FILE); });
        for (const ev of ['STAT', 'LSTAT']) sftp.on(ev, (id, p) => { const x = fs.get(ev === 'STAT' ? real(p) : p); x ? sftp.attrs(id, attrs(x)) : sftp.status(id, ST.NO_SUCH_FILE); });
        sftp.on('OPENDIR', (id, p) => { if (!fs.get(p)?.dir) return sftp.status(id, ST.NO_SUCH_FILE); const pre = p === '/' ? '/' : `${p}/`; seen.log.push(`list ${p}`); sftp.handle(id, h({ names: [...fs.keys()].filter((k) => k !== '/' && k.startsWith(pre) && !k.slice(pre.length).includes('/')) })); });
        sftp.on('READDIR', (id, hd) => { const x = open.get(hd.toString()), part = x.names.splice(0, 50); part.length ? sftp.name(id, part.map((k) => ({ filename: k.split('/').pop(), longname: `${fs.get(k).dir ? 'd' : '-'}rw-r--r--    1 key      key      ${fs.get(k).data.length} Jan  1 00:00 ${k.split('/').pop()}`, attrs: attrs(fs.get(k)) }))) : sftp.status(id, ST.EOF); });
        sftp.on('OPEN', (id, p, flags, a) => {
          const write = !!(flags & 2), make = !!(flags & 8);
          if (p.startsWith('/etc/') && (write || make)) return sftp.status(id, ST.PERMISSION_DENIED);
          if (make) { if (fs.has(p) && flags & 32) return sftp.status(id, ST.FAILURE); if (!fs.has(p)) { fs.set(p, { data: Buffer.alloc(0), mode: 0o100000 | (a.mode ?? 0o644), mtime: 2 }); seen.log.push(`new ${p} ${(a.mode ?? 0).toString(8)}`); } }
          else if (!fs.has(p)) return sftp.status(id, ST.NO_SUCH_FILE);
          if (write) seen.log.push(`write ${p}`);
          sftp.handle(id, h({ path: p }));
        });
        sftp.on('FSTAT', (id, hd) => sftp.attrs(id, attrs(fs.get(open.get(hd.toString()).path))));
        sftp.on('FSETSTAT', (id, hd, a) => { const x = fs.get(open.get(hd.toString()).path); if (a.size !== undefined) x.data = x.data.subarray(0, a.size); if (a.mode !== undefined) { x.mode = (x.mode & 0o170000) | a.mode; seen.log.push(`mode ${open.get(hd.toString()).path} ${a.mode.toString(8)}`); } sftp.status(id, ST.OK); });
        sftp.on('READ', (id, hd, off, len) => { const x = fs.get(open.get(hd.toString()).path); off >= x.data.length ? sftp.status(id, ST.EOF) : sftp.data(id, x.data.subarray(off, off + len)); });
        sftp.on('WRITE', (id, hd, off, d) => { const x = fs.get(open.get(hd.toString()).path), nb = Buffer.alloc(Math.max(x.data.length, off + d.length)); x.data.copy(nb); d.copy(nb, off); x.data = nb; x.mtime = 3; sftp.status(id, ST.OK); });
        sftp.on('REMOVE', (id, p) => { if (!fs.has(p)) return sftp.status(id, ST.NO_SUCH_FILE); fs.delete(p); seen.log.push(`remove ${p}`); sftp.status(id, ST.OK); });
        sftp.on('CLOSE', (id, hd) => { open.delete(hd.toString()); sftp.status(id, ST.OK); });
      });
    }));
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}
const on = (p) => fs.get(p)?.data.toString();

const b = await chromium.launch();
const mk = async (email, opts) => {
  const c = await b.newContext(opts); await c.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const p = await c.newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const tools = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-development]'); };
const text = (p) => p.$$eval('.cdhost .cm-line', (l) => l.map((x) => x.textContent).join('\n'));
const entries = (p) => p.$$eval('.cdpick [data-entry]', (l) => l.map((x) => x.dataset.entry));
const into = async (p, name) => { await p.click(`.cdpick [data-entry="${name}"]`); };
const at = (p, d) => p.waitForSelector(`.cdpick[data-dir="${d}"]`);
const fromServer = async (p) => { await p.click('button[name=code-server]'); await p.click('.cdpick [data-server="Beta"]'); await at(p, '/home/key'); };
const type = async (p, t) => { await p.click('.cdhost .cm-content'); await p.keyboard.press('Control+End'); await p.keyboard.type(t); await p.waitForSelector('[data-kept=yes]'); };
const state = (p, st) => p.waitForSelector(`.cdwin [data-server=${st}]`);
try {
  const srv = await sshd(), port = srv.address().port;
  const A = await mk(`cds${s}@x.com`, { viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true });
  const made = await A.evaluate(async ([port]) => {
    const c = await import('/src/lib/ssh/client.ts'), st = await import('/src/lib/ssh/store.ts');
    const k = await c.makeKey('test'), key = crypto.randomUUID(), id = crypto.randomUUID();
    await st.change((b) => { b.keys.push({ id: key, name: 'Test key', type: k.type, public: k.public, print: k.print, text: k.private, locked: false }); b.servers.push({ id, name: 'Beta', host: '127.0.0.1', port, user: 'key', auth: 'key', keyId: key }); });
    return { public: k.public };
  }, [port]);
  seen.keys.add(made.public);
  await tools(A); await A.click('button[name=tool-code]'); await A.waitForSelector('.cdshelf');

  // A server whose key was never looked at is not signed in to.
  await A.click('button[name=code-server]'); await A.waitForSelector('.cdpick [data-server="Beta"]');
  check('the servers of the SSH client are offered, this one not checked yet', /key not checked yet/.test(await A.textContent('.cdpick [data-server="Beta"]')));
  await A.click('.cdpick [data-server="Beta"]'); await A.waitForSelector('.cdpick .error');
  check('no sign-in before its key was checked', /check its key there/.test(await A.textContent('.cdpick .error')) && seen.tries.length === 0);
  await A.click('.cdpick button[aria-label=Close]'); await A.click('.cdshelf button[aria-label=Close]');
  await A.click('button[name=tool-ssh]'); await A.waitForSelector('button[name=ssh-new]');
  await A.click('[data-server="Beta"] button[name=ssh-connect]'); await A.click('button[name=ssh-hostyes]'); await A.waitForSelector('.sxterm:not([hidden])[data-ssh=open]');
  await A.click('.sxwin button[aria-label="Close"]'); await A.click('button[name=ssh-leave]'); await A.waitForSelector('.sxwin', { state: 'detached' });
  const lines = seen.lines;

  // Through the folders.
  await A.click('button[name=tool-code]'); await A.waitForSelector('.cdshelf'); await fromServer(A);
  const home = await entries(A);
  check('the home folder: folders first, then files by name', home[0] === 'site' && home.includes('app.py') && home.includes('link.conf') && home.length === 7, home.join());
  check('a name that turns the writing direction is shown harmless', home.includes('a\ufffdgnp.sh') && !home.some((n) => n.includes('\u202e')));
  check('a file too large to open cannot be pressed', await A.isDisabled('.cdpick [data-entry="huge.log"]'));
  await into(A, 'site'); await at(A, '/home/key/site'); check('into a folder', (await entries(A)).join() === 'index.html');
  await A.click('button[name=code-up]'); await at(A, '/home/key');
  await A.fill('input[name=code-path]', '/etc'); await A.click('button[name=code-go]'); await at(A, '/etc'); check('a typed path leads to a folder', (await entries(A)).join() === 'motd');
  await A.fill('input[name=code-path]', '/nowhere'); await A.click('button[name=code-go]'); await A.waitForSelector('.cdpick .error');
  check('a path that is not there is said', /no such file or folder/.test(await A.textContent('.cdpick .error')));
  await A.fill('input[name=code-path]', '/home/key'); await A.click('button[name=code-go]'); await at(A, '/home/key');
  await into(A, 'photo.png'); await A.waitForSelector('.cdpick .error');
  check('a picture is not opened', /is not a text file/.test(await A.textContent('.cdpick .error')));

  // Open, change, Save: the first Save of a file asks, and the file is written with a copy made first.
  await into(A, 'app.py'); await A.waitForSelector('.cdwin[data-codeopen="app.py"]'); await A.waitForSelector('.cdhost .tok-keyword');
  check('a file of the server opens with its colours', await text(A) === 'import os\n\nprint(os.name)\n' && await A.getAttribute('.cdwin', 'data-lang') === 'py');
  check('the window names the server and the path', (await A.textContent('[data-where]')) === 'key@127.0.0.1: /home/key/app.py' && await state(A, 'saved').then(() => true));
  await type(A, '# changed\n'); await state(A, 'ahead');
  check('typing changes nothing on the server', on('/home/key/app.py') === 'import os\n\nprint(os.name)\n');
  seen.log.length = 0;
  await A.click('button[name=code-save]'); await A.waitForSelector('.cdask[data-ask=first]');
  check('the first Save asks, naming server and path', /key@127.0.0.1: \/home\/key\/app.py/.test(await A.textContent('.cdask')) && on('/home/key/app.py') === 'import os\n\nprint(os.name)\n');
  await A.click('button[name=code-server-no]'); check('Cancel writes nothing', on('/home/key/app.py') === 'import os\n\nprint(os.name)\n' && !seen.log.some((l) => l.startsWith('write')));
  file('/home/key/app.py~', 'my own backup\n');
  await A.keyboard.press('Control+s'); await A.waitForSelector('.cdask[data-ask=first]'); await A.click('button[name=code-server-yes]'); await state(A, 'saved');
  check('Save writes the file on the server', on('/home/key/app.py') === 'import os\n\nprint(os.name)\n# changed\n');
  const w = seen.log.filter((l) => !l.startsWith('list')).map((l) => l.replace(/\.[0-9a-f]{6}~/, '.RND~'));
  check('a copy for the owner alone was made first, given the file\'s rights, and removed at the end', w[0] === 'new /home/key/app.py.RND~ 600' && w.includes('mode /home/key/app.py.RND~ 644') && w.indexOf('write /home/key/app.py') > w.indexOf('mode /home/key/app.py.RND~ 644') && w[w.length - 1] === 'remove /home/key/app.py.RND~' && [...fs.keys()].filter((k) => k.endsWith('~')).join() === '/home/key/app.py~', w.join(' | '));
  check('a file app.py~ that was there before is left as it was', on('/home/key/app.py~') === 'my own backup\n'); fs.delete('/home/key/app.py~');
  check('the file kept its rights', fs.get('/home/key/app.py').mode === 0o100644);
  await type(A, '# again\n'); await A.keyboard.press('Control+s'); await state(A, 'saved');
  check('the second Save of the same file does not ask', on('/home/key/app.py').endsWith('# again\n') && !(await A.$('.cdask')));

  // Somebody else wrote the file meanwhile.
  file('/home/key/app.py', 'theirs\n');
  await type(A, '# mine\n'); await A.keyboard.press('Control+s'); await A.waitForSelector('.cdask[data-ask=changed]');
  check('a file that changed on the server is not written over by itself', on('/home/key/app.py') === 'theirs\n');
  await A.click('button[name=code-server-no]'); await state(A, 'ahead');
  await A.keyboard.press('Control+s'); await A.waitForSelector('.cdask[data-ask=changed]'); await A.click('button[name=code-server-yes]'); await state(A, 'saved');
  check('"Write over it" does', on('/home/key/app.py').endsWith('# again\n# mine\n'));

  // Windows line ends and rights of a private file; a link; a file that may not be written.
  await A.click('button[name=code-more]'); await A.click('.cdmenu button:text-is("Open from a server")'); await A.click('.cdpick [data-server="Beta"]'); await at(A, '/home/key');
  await into(A, 'win.bat'); await A.waitForSelector('.cdwin[data-codeopen="win.bat"]');
  await type(A, 'echo three'); await A.click('button[name=code-save]'); await A.click('button[name=code-server-yes]'); await state(A, 'saved');
  check('Windows line ends go back as they came, and a private file stays private', on('/home/key/win.bat') === 'echo one\r\necho two\r\necho three' && fs.get('/home/key/win.bat').mode === 0o100600 && seen.log.some((l) => /^mode \/home\/key\/win\.bat\.[0-9a-f]{6}~ 600$/.test(l)));
  await A.click('button[name=code-more]'); await A.click('.cdmenu button:text-is("Open from a server")'); await A.click('.cdpick [data-server="Beta"]'); await at(A, '/home/key');
  await into(A, 'link.conf'); await A.waitForSelector('.cdwin[data-codeopen="motd"]');
  check('a link opens the file it leads to, under its real path', (await A.textContent('[data-where]')) === 'key@127.0.0.1: /etc/motd' && await text(A) === 'welcome\n');
  await type(A, 'x'); await A.click('button[name=code-save]'); await A.click('button[name=code-server-yes]'); await A.waitForSelector('.shfoot .error');
  check('a file the user may not write: said in words, nothing changed, the link is still a link', /Not saved on the server/.test(await A.textContent('.shfoot .error')) && on('/etc/motd') === 'welcome\n' && fs.get('/home/key/link.conf').link === '/etc/motd' && ![...fs.keys()].some((k) => k.endsWith('~')), await A.textContent('.shfoot .error'));
  await A.click('.shfoot button.link');
  check('all of it went over one line to the server', seen.lines === lines + 1, `${seen.lines - lines} lines`);

  // Over a reload: the copy on the device, where it belongs, and that it is ahead of the server.
  await A.reload(); await A.waitForSelector('.sidebar'); await tools(A); await A.click('button[name=tool-code]'); await A.waitForSelector('.cdshelf');
  check('the list says which files are a server\'s', /key@127.0.0.1: \/etc\/motd/.test(await A.textContent('[data-code="motd"]')) && /key@127.0.0.1: \/home\/key\/app.py/.test(await A.textContent('[data-code="app.py"]')));
  await A.click('[data-code="motd"] button[name=code-item]'); await state(A, 'ahead');
  check('a change that never reached the server is still known as such', await text(A) === 'welcome\nx');
  await A.click('button[name=code-back]'); await fromServer(A); await A.fill('input[name=code-path]', '/etc/motd'); await A.click('button[name=code-go]'); await A.waitForSelector('.cdwin[data-codeopen="motd"]');
  check('opening it again does not throw the own changes away', await text(A) === 'welcome\nx' && /here already, with changes/.test(await A.textContent('.shfoot .error')));
  await A.click('.shfoot button.link');
  await A.click('button[name=code-back]'); await fromServer(A); await into(A, 'app.py'); await A.waitForSelector('.cdwin[data-codeopen="app.py"]');
  check('a file with no changes of its own is read afresh, and stays one entry', (await text(A)).endsWith('# mine\n') && (await A.$$('.cdtab[data-tab="app.py"]')).length === 1);
  await A.click('button[name=code-back]'); await A.waitForSelector('.cdshelf'); check('one entry in the list too', (await A.$$('[data-code="app.py"]')).length === 1);

  // A new name makes it a file of the device.
  await A.click('[data-code="app.py"] button[name=code-item]'); await A.waitForSelector('.cdwin'); await A.click('button[name=code-name]'); await A.fill('input[name=code-newname]', 'mine.py'); await A.keyboard.press('Enter'); await A.waitForSelector('.cdwin[data-codeopen="mine.py"]');
  check('renamed, it is no longer the server\'s file', !(await A.$('[data-where]')) && /Kept on this device/.test(await A.textContent('.shfoot')));
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button[name=code-save]')]);
  check('and Save makes a file again', dl.suggestedFilename() === 'mine.py');
  if (process.env.SHOTS) { await A.click('button[name=code-back]'); await fromServer(A); await A.screenshot({ path: `${process.env.SHOTS}/code-server.png` }); }

  // The saved server leads elsewhere now (changed here or on another device): the file does not go there.
  const tries = seen.tries.length, linesNow = seen.lines;
  await A.evaluate(async () => { const st = await import('/src/lib/ssh/store.ts'); await st.change((b) => { b.servers[0].user = 'other'; }); });
  await A.click('button[name=code-back]'); await A.waitForSelector('.cdshelf'); await A.click('[data-code="motd"] button[name=code-item]'); await state(A, 'ahead');
  await A.click('button[name=code-save]'); await A.click('button[name=code-server-yes]'); await A.waitForSelector('.shfoot .error');
  check('a server entry that was changed since: nothing is written, nothing is sent, and it is said', /opened from key@127\.0\.0\.1.*leads to other@127\.0\.0\.1:\d+ now\. Nothing was written/.test(await A.textContent('.shfoot .error')) && seen.tries.length === tries && seen.lines === linesNow && on('/etc/motd') === 'welcome\n', await A.textContent('.shfoot .error'));
  srv.close();
} catch (e) { ok = false; console.log('FAILED', e.message.split('\n').slice(0, 6).join('\n')); }
check('no errors in the page', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
