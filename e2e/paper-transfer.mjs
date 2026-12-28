// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Documents of the Documents tool are the same on all of a person's devices (lib/tools/docs.ts, as the spreadsheets):
// a linked device gets them, a change follows into an open window, what was typed there in the same moment is kept as
// another copy, a deletion follows, one that is too large stays, the server reads nothing, and what comes is rebuilt.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const papers = (p) => p.evaluate(async () => { const m = await import('/src/lib/paper/store.ts'); return Promise.all((await m.listPapers()).map((x) => m.loadPaper(x.id))); });
const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const write = (p, id, text, name) => p.evaluate(async ([id, text, name]) => { const m = await import('/src/lib/paper/store.ts'), d = await m.loadPaper(id); await m.savePaper({ ...d, ...(name ? { name } : {}), doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, at: Date.now() }); }, [id, text, name]);
const words = (d) => JSON.stringify(d?.doc ?? '');

try {
  const A = await page({ viewport: { width: 1200, height: 800 } });
  await signIn(A, `paper${s}\x40x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await A.evaluate(() => Promise.all([import('/src/lib/paper/store.ts'), import('/src/lib/paper/model.ts'), import('/src/lib/tools/sync.ts')])).catch(() => {}); await A.waitForTimeout(2500); await A.waitForSelector('.sidebar');
  const ids = await A.evaluate(async ([letter]) => {
    const st = await import('/src/lib/paper/store.ts'), m = await import('/src/lib/paper/model.ts');
    const one = { ...m.blank('Letter'), doc: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Dear Ana' }] }, letter] } };
    const gone = m.blank('Goes away');
    // Larger than what travels: pictures of 3 MB in all.
    const pic = `data:image/png;base64,${'QUJD'.repeat(250_000)}`;
    const huge = { ...m.blank('Huge'), doc: { type: 'doc', content: [1, 2, 3].map(() => ({ type: 'paragraph', content: [{ type: 'image', attrs: { src: pic, w: 10, h: 10, alt: '' } }] })) } };
    for (const d of [one, gone, huge]) await st.savePaper(d);
    return { one: one.id, gone: gone.id, huge: huge.id };
  }, [para('letter-in-clear')]);

  const B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const wires = [];
  A.on('request', (r) => { if (/\/messages$/.test(r.url()) && r.method() === 'POST') wires.push(r.postData() ?? ''); });
  await signIn(B, `paper${s}\x40x.com`); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  check('a new device gets the documents', await until(async () => (await papers(B)).length >= 2, 40000));
  const pb = await papers(B), one = pb.find((x) => x.id === ids.one);
  check('with their name, heading and text', one?.name === 'Letter' && one.doc.content[0].type === 'heading' && /Dear Ana/.test(words(one)) && /letter-in-clear/.test(words(one)));
  check('one that is too large stays where it is', !pb.some((x) => x.id === ids.huge) && (await papers(A)).some((x) => x.id === ids.huge));
  check('the server saw none of it in the clear', wires.length > 0 && !wires.some((w) => /letter-in-clear|Dear Ana/.test(w)));

  // The window follows: the letter open on the phone shows what the computer wrote.
  await B.click('.tabbar button:has-text("Apps")'); await B.click('button[name=folder-productivity]'); await B.click('button[name=tool-docs]');
  await B.click('[data-paper="Letter"] button.rowbtn'); await B.waitForSelector('[data-paperopen="Letter"]');
  await write(A, ids.one, 'typed-on-the-computer', 'Letter to Ana');
  check('a change reaches the other device and the open document shows it', await B.waitForSelector('[data-paperopen="Letter to Ana"]', { timeout: 40000 }).then(() => true, () => false) && await until(async () => (await B.textContent('.pppage')).includes('typed-on-the-computer')));

  // Typed on the phone in the very moment a change of the computer arrives: neither is lost.
  await A.evaluate(async ([id]) => {
    const st = await import('/src/lib/paper/store.ts'), d = await st.loadPaper(id), now = Date.now();
    window.__next = { k: 'paper', id, v: now + 5000, w: d.at, d: { ...d, at: now + 5000, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'second-from-the-computer' }] }] } } };
  }, [ids.one]);
  const next = await A.evaluate(() => window.__next);
  await B.click('.pppage'); await B.keyboard.type('typed-on-the-phone ');
  await B.evaluate(async (i) => { await (await import('/src/lib/tools/sync.ts')).receiveTools({ t: 'tools', list: [i] }, 'me'); }, next);
  check('the open document shows what came', await until(async () => (await B.textContent('.pppage')).includes('second-from-the-computer')));
  check('and what was typed in that moment is kept as another copy', await until(async () => { const l = await papers(B); return /second-from-the-computer/.test(words(l.find((x) => x.id === ids.one))) && /typed-on-the-phone/.test(words(l.find((x) => x.name === 'Letter to Ana (other copy)'))); }));

  // Deleted on one, gone on the other.
  await A.evaluate(async (id) => { await (await import('/src/lib/paper/store.ts')).deletePaper(id); }, ids.gone);
  check('a deleted document goes from the other device', await until(async () => !(await papers(B)).some((x) => x.id === ids.gone), 40000));

  // What comes from another device is rebuilt like a file from outside.
  const bad = await B.evaluate(async () => {
    const sy = await import('/src/lib/tools/sync.ts'), st = await import('/src/lib/paper/store.ts');
    const n = (await st.listPapers()).length, u = () => crypto.randomUUID(), now = Date.now(), id = u();
    await sy.receiveTools({ t: 'tools', list: [
      { k: 'paper', id: u(), v: now, d: { id: 'another-id', name: 'x', doc: { type: 'doc', content: [{ type: 'paragraph' }] } } },
      { k: 'paper', id: 'not-an-id', v: now, d: { id: 'not-an-id', name: 'x', doc: { type: 'doc', content: [{ type: 'paragraph' }] } } },
      { k: 'paper', id, v: now, d: { id, name: 'x', doc: 'no' } },
    ] }, 'me');
    const same = (await st.listPapers()).length === n, id2 = u();
    await sy.receiveTools({ t: 'tools', list: [{ k: 'paper', id: id2, v: now, d: { id: id2, name: 'Odd', doc: { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'go', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }, { type: 'image', attrs: { src: 'https://example.com/x.png', w: 5, h: 5 } }] },
      { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
    ] } } }] }, 'me');
    const odd = JSON.stringify((await st.loadPaper(id2))?.doc ?? null); await st.deletePaper(id2);
    return same && odd !== 'null' && !/javascript|example\.com|script/.test(odd) && /"go"/.test(odd);
  });
  check('nonsense changes nothing; a bad link, a picture by address and an unknown piece are left out', bad);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
