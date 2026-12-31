// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// What else a person's devices share. Spreadsheets and tapes of the Pocket Synth are the same on all of them: a device
// that is linked gets them, changes and deletions follow, two changes of one sheet are both kept, one that is too large
// stays where it is. The look, the sound choices and what the games hold are the same on all devices too, all the time. The server sees none of it in the clear, and nonsense is not taken.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SETTINGS_SHOTS;
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const sheets = (p) => p.evaluate(async () => { const m = await import('/src/lib/sheet/sheet.ts'); return Promise.all((await m.listSheets()).map((x) => m.loadSheet(x.id))); });
const tapes = (p) => p.evaluate(async () => { const m = await import('/src/lib/synth/store.ts'); return Promise.all((await m.listTapes()).map((x) => m.loadTape(x.id))); });
const edit = (p, id, text, name) => p.evaluate(async ([id, text, name]) => { const m = await import('/src/lib/sheet/sheet.ts'), d = await m.loadSheet(id); await m.saveSheet({ ...d, ...(name ? { name } : {}), cells: { ...d.cells, B2: { v: text } }, at: Date.now() }); }, [id, text, name]);
const kept = (p, k) => p.evaluate(async (k) => (await import('/src/lib/storage.ts')).secureGet(k), k);
const look = (p) => p.evaluate(async () => { const t = await import('/src/lib/theme.ts'), g = await import('/src/lib/gameMusic.ts'); await t.loadBackgrounds(); return { theme: t.getTheme(), skin: t.getSkin(), music: g.musicOn(), all: t.bgFor().bg, chat: t.bgFor('chat-1') }; });
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==';

try {
  const A = await page({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await signIn(A, `doc${s}\x40x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await A.evaluate(() => Promise.all([import('/src/lib/sheet/sheet.ts'), import('/src/lib/synth/store.ts'), import('/src/lib/tools/once.ts')])).catch(() => {}); await A.waitForTimeout(2500); await A.waitForSelector('.sidebar');
  const ids = await A.evaluate(async (photo) => {
    const sh = await import('/src/lib/sheet/sheet.ts'), sy = await import('/src/lib/synth/store.ts'), song = await import('/src/lib/synth/song.ts');
    const t = await import('/src/lib/theme.ts'), g = await import('/src/lib/gameMusic.ts'), { secureSet } = await import('/src/lib/storage.ts');
    const one = { ...sh.blank('Budget'), cells: { A1: { v: 'rent-in-clear' }, A2: { v: '700' }, A3: { v: '=A2*2' } } };
    const two = { ...sh.blank('Both changed'), cells: { A1: { v: 'start' } } };
    const gone = sh.blank('Goes away');
    // Larger than what travels: 250 cells of 5000 signs.
    const huge = { ...sh.blank('Huge'), cells: Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`A${i + 1}`, { v: 'x'.repeat(5000) }])) };
    for (const d of [one, two, gone, huge]) await sh.saveSheet(d);
    const tape = { ...song.blank('Evening'), mics: ['QUJD'.repeat(120_000), null, null, null] };
    await sy.saveTape(tape);
    t.setTheme('light'); t.setSkin('retro'); g.setMusic(false);
    await t.setBackground('all', { kind: 'preset', id: t.PRESETS[1].id });
    await t.setBackground('chat-1', { kind: 'photo', dim: 20, blur: 0 }, photo);
    await secureSet('blocks', { best: 4321 }); await secureSet('mines', { best: { easy: 17 } }); await secureSet('money', { x: 'never-copied' });
    return { one: one.id, two: two.id, gone: gone.id, huge: huge.id, tape: tape.id, preset: t.PRESETS[1].id };
  }, PHOTO);

  // Another device of the same person is linked.
  const B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const wires = [];
  A.on('request', (r) => { if (/\/messages$/.test(r.url()) && r.method() === 'POST') wires.push(r.postData() ?? ''); });
  await signIn(B, `doc${s}\x40x.com`); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  check('a new device gets the spreadsheets', await until(async () => (await sheets(B)).length >= 3, 40000));
  const sb = await sheets(B), one = sb.find((x) => x.id === ids.one);
  check('with their cells and formulas', one?.name === 'Budget' && one.cells.A1.v === 'rent-in-clear' && one.cells.A3.v === '=A2*2');
  check('one that is too large stays where it is', !sb.some((x) => x.id === ids.huge) && (await sheets(A)).some((x) => x.id === ids.huge));
  // A sheet made on the new device right after that travels the other way: the one that did not come holds nothing up.
  const back = await B.evaluate(async () => { const m = await import('/src/lib/sheet/sheet.ts'), d = { ...m.blank('From the phone'), cells: { C3: { v: 'hello' } } }; await m.saveSheet(d); return d.id; });
  check('and the tapes, with what the microphone recorded', await until(async () => (await tapes(B)).length === 1) && await tapes(B).then((t) => t[0].name === 'Evening' && t[0].mics[0]?.length === 480_000));
  check('the look came along: Night Mode, skin, sound choice', await until(async () => { const l = await look(B); return l.theme === 'light' && l.skin === 'retro' && l.music === false; }));
  check('and the backgrounds of the chats', await until(async () => { const l = await look(B); return l.all.kind === 'preset' && l.all.id === ids.preset && l.chat.own && l.chat.bg.kind === 'photo' && l.chat.bg.dim === 20 && l.chat.photo?.startsWith('data:image/jpeg'); }));
  check('and what the games hold', await until(async () => (await kept(B, 'blocks'))?.best === 4321 && (await kept(B, 'mines'))?.best?.easy === 17));
  check('nothing outside the list of the games is copied', (await kept(B, 'money')) === undefined);
  check('the server saw none of it in the clear', wires.length > 0 && !wires.some((w) => /rent-in-clear|Evening/.test(w)));
  if (SHOTS) { await B.waitForTimeout(1500); await B.screenshot({ path: `${SHOTS}/look-new-device.png` }); }

  // And they stay the same: a choice or a result on one device reaches the other, in both directions.
  await A.evaluate(async () => { (await import('/src/lib/theme.ts')).setTheme('dark'); await (await import('/src/lib/storage.ts')).secureSet('blocks', { best: 9999 }); (await import('/src/lib/gameSound.ts')).setSound(false); });
  check('a later change of Night Mode and of a sound choice follows', await until(async () => (await look(B)).theme === 'dark' && await B.evaluate(async () => !(await import('/src/lib/gameSound.ts')).soundOn()), 60000));
  check('and a new best result of a game', await until(async () => (await kept(B, 'blocks'))?.best === 9999, 60000));
  await B.evaluate(async () => { const t = await import('/src/lib/theme.ts'); t.setSkin('modern'); await t.setBackground('chat-1', null); await (await import('/src/lib/storage.ts')).secureSet('translate', { from: 'en', to: 'uk' }); });
  check('a skin chosen on the new device comes to the first one', await until(async () => (await look(A)).skin === 'modern', 60000));
  check('the languages of the Translator come as well', await until(async () => (await kept(A, 'translate'))?.to === 'uk', 60000));
  check('and a background that was taken away is gone there too', await until(async () => !(await look(A)).chat.own, 60000));
  // A record is never lost: the newer store wins, but the better result of the two devices stays in it, on both.
  await B.evaluate(async () => { const { secureSet } = await import('/src/lib/storage.ts'); await secureSet('blocks', { best: 5, game: { score: 5 } }); await secureSet('mines', { level: 'small', games: {}, best: { easy: 30, small: 12 } }); await secureSet('hanoi', { size: 3, best: { 3: { secs: 9, moves: 7 } } }); });
  check('a newer store with a lower best result keeps the better one, on both devices', await until(async () => { const a = await kept(A, 'blocks'), b = await kept(B, 'blocks'); return a?.best === 9999 && a.game?.score === 5 && b?.best === 9999 && b.game?.score === 5; }, 90000));
  check('where less is better (a time), the shorter one stays, and a new record comes along', await until(async () => { const a = await kept(A, 'mines'), b = await kept(B, 'mines'); return a?.best?.easy === 17 && a.best.small === 12 && b?.best?.easy === 17 && a.level === 'small'; }, 90000));
  check('records are joined by the rules of each game', await A.evaluate(async () => {
    const { withRecords: w } = await import('/src/lib/tools/kept.ts'), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const came = { best: 3, game: 1 }, fcame = { best: 3, book: [{ at: 7 }, { at: 1 }], gone: [] };
    return w('blocks', { best: 2 }, came) === came && same(w('blocks', { best: 'x' }, came), came) && same(w('rotors', { best: 9 }, came), came) && same(w('__proto__', { best: 9 }, came), came)
      && same(w('buggies', { best: { a: 50, b: 70 } }, { best: { a: 60, c: 5 } }), { best: { a: 50, c: 5, b: 70 } })
      && same(w('pizza', { trip: 1, stars: [3, 0, 2] }, { trip: 0, stars: [1, 2] }), { trip: 0, stars: [3, 2, 2] })
      && same(w('hanoi', { best: { 3: { secs: 9, moves: 8 } } }, { best: { 3: { secs: 12, moves: 7 }, 4: { secs: 40, moves: 15 } } }), { best: { 3: { secs: 9, moves: 7 }, 4: { secs: 40, moves: 15 } } })
      && same(w('solitaire', { best: { 1: { t: 90, m: 200 } }, won: { 1: 4 } }, { best: { 1: { t: 120, m: 100 }, 3: { t: 0, m: 0 } }, won: { 1: 2, 3: 1 } }), { best: { 1: { t: 90, m: 200 }, 3: { t: 0, m: 0 } }, won: { 1: 4, 3: 1 } })
      && same(w('homeguard', { best: 1, found: ['a', 'b'] }, { best: 4, found: ['b', 'c'] }), { best: 4, found: ['b', 'c', 'a'] })
      && same(w('sudoku', { best: { easy: 100 }, won: { easy: 3 } }, { best: { easy: 0 }, won: {} }), { best: { easy: 100 }, won: { easy: 3 } })
      // Outfits kept on both devices stand together, newest first; one that was taken out on either does not come back.
      && same(w('fashion', { best: 1, book: [{ at: 5, name: 'here' }, { at: 2 }], gone: [3] }, { best: 0, book: [{ at: 7 }, { at: 3 }, { at: 2 }], gone: [4] }), { best: 1, book: [{ at: 7 }, { at: 5, name: 'here' }, { at: 2 }], gone: [4, 3] })
      && same(w('fashion', { book: [{ at: 4 }], gone: [] }, { best: 0, book: [], gone: [4] }), { best: 0, book: [], gone: [4] })
      && w('fashion', { best: 3, book: [{ at: 7 }], gone: [] }, fcame) === fcame
      && w('fashion', { book: Array.from({ length: 90 }, (_, i) => ({ at: i + 1 })) }, { book: 'x', gone: 'y' }).book.length === 80
      && ({}).best === undefined && same(w('mines', { best: JSON.parse('{"__proto__":{"x":1}}') }, { best: {} }), { best: {} });
  }));
  // The background in calls, and which entry of the Vault Money uses (its name there, never the token).
  await A.evaluate(async () => { localStorage.setItem('capetown.callbg', '{"kind":"blur"}'); await (await import('/src/lib/storage.ts')).secureSet('money', { entry: 'entry-1', show: 840, rows: { acc: { list: ['row-in-clear'], end: 1, asked: 1 } }, client: { c: { name: 'Somebody' }, asked: 1 } }); });
  check('the background in calls follows', await until(async () => await B.evaluate(() => localStorage.getItem('capetown.callbg')) === '{"kind":"blur"}', 60000));
  check('Money is connected on the other device too, by the name of the Vault entry', await until(async () => { const m = await kept(B, 'money'); return m?.entry === 'entry-1' && m.show === 840; }, 60000));
  check('what the bank answered stays on the device that asked', await kept(B, 'money').then((m) => !m.client && Object.keys(m.rows).length === 0) && !wires.some((w) => /row-in-clear|Somebody/.test(w)));
  await B.evaluate(async () => (await import('/src/lib/storage.ts')).secureDelete('money'));
  check('and disconnected on one device is disconnected on the other', await until(async () => (await kept(A, 'money')) == null, 60000));

  // The files of the code editor, and how the Calendar was last looked at. Where a file belongs on a server stays with its device.
  const fid = await A.evaluate(async () => { const c = await import('/src/lib/code/store.ts'), f = { ...c.blank('notes.py'), text: 'print(1)\n', remote: { server: 'srv', title: 'ann\x40alpha', at: 'ann\x40alpha:22', path: '/tmp/notes.py', hash: 'h' } }; await c.saveFile(f); localStorage.setItem(`${(await import('/src/lib/accounts.ts')).dbName()}.calview`, 'week'); return f.id; });
  check('a file of the code editor comes to the other device, without its place on a server', await until(async () => { const f = await B.evaluate(async (id) => (await import('/src/lib/code/store.ts')).loadFile(id), fid); return f?.text === 'print(1)\n' && f.name === 'notes.py' && !f.remote; }, 90000));
  check('and the view of the Calendar', await until(async () => await B.evaluate(async () => localStorage.getItem(`${(await import('/src/lib/accounts.ts')).dbName()}.calview`)) === 'week', 60000));
  await B.evaluate(async (id) => { const c = await import('/src/lib/code/store.ts'), f = await c.loadFile(id); await c.saveFile({ ...f, text: 'print(2)\n', at: Date.now() }); }, fid);
  check('changed there, it comes back, and the first device still knows the server, that the text is ahead of it and that it was not typed here', await until(async () => { const f = await A.evaluate(async (id) => (await import('/src/lib/code/store.ts')).loadFile(id), fid); return f?.text === 'print(2)\n' && f.remote?.path === '/tmp/notes.py' && f.remote.ahead === true && f.remote.other === true; }, 90000));

  check('what was not touched stayed', (await look(A)).all.id === ids.preset && (await kept(A, 'mines'))?.best?.easy === 17 && (await look(B)).music === false);

  // The windows follow: a sheet open on the phone shows what the computer wrote.
  await B.click('.tabbar button:has-text("Apps")'); await B.click('button[name=folder-office]'); await B.click('button[name=tool-sheet]');
  await B.click('[data-sheet="Budget"] button.rowbtn'); await B.waitForSelector('[data-sheetopen="Budget"]');
  await edit(A, ids.one, 'typed-on-the-computer', 'Budget 2027');
  check('a change reaches the other device and the open sheet shows it', await B.waitForSelector('[data-sheetopen="Budget 2027"]', { timeout: 40000 }).then(() => true, () => false) && await until(async () => (await B.textContent('.modal.sheet')).includes('typed-on-the-computer')));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/sheet-other-device.png` });
  check('a sheet made on the new device comes to the first one', await until(async () => (await sheets(A)).find((x) => x.id === back)?.cells.C3?.v === 'hello', 30000));
  // Deleted on one, gone on the other.
  await A.evaluate(async (id) => { await (await import('/src/lib/sheet/sheet.ts')).deleteSheet(id); }, ids.gone);
  check('a deleted sheet goes from the other device', await until(async () => !(await sheets(B)).some((x) => x.id === ids.gone), 40000));
  await A.evaluate(async (id) => { const m = await import('/src/lib/synth/store.ts'), t = await m.loadTape(id); await m.saveTape({ ...t, bpm: 97, at: Date.now() }); }, ids.tape);
  check('a change of a tape arrives, the recording with it', await until(async () => { const t = (await tapes(B))[0]; return t.bpm === 97 && t.mics[0]?.length === 480_000; }, 40000));

  // Both devices change one sheet while one of them is away: nobody's work is lost.
  await B.context().setOffline(true);
  await edit(B, ids.two, 'from-the-phone'); await B.waitForTimeout(1200); await edit(A, ids.two, 'from-the-computer');
  await A.waitForTimeout(17000); await B.context().setOffline(false);
  const both = (list) => { const main = list.find((x) => x.id === ids.two), copy = list.find((x) => x.name === 'Both changed (other copy)'); return main?.cells.B2?.v === 'from-the-computer' && copy?.cells.B2?.v === 'from-the-phone'; };
  check('two changes of one sheet: the newer stays, the other is kept as a copy', await until(async () => both(await sheets(B)), 60000));
  check('on both devices', await until(async () => both(await sheets(A)), 60000));

  // Nonsense from another device is not taken; what is meant for another device neither.
  const bad = await B.evaluate(async () => {
    const sy = await import('/src/lib/tools/sync.ts'), sh = await import('/src/lib/sheet/sheet.ts'), st = await import('/src/lib/synth/store.ts'), t = await import('/src/lib/theme.ts');
    const n = (await sh.listSheets()).length, m = (await st.listTapes()).length, u = () => crypto.randomUUID(), now = Date.now(), id = u();
    await sy.receiveTools({ t: 'tools', list: [
      { k: 'sheet', id: u(), v: now, d: { id: 'another-id', name: 'x', cells: {} } },
      { k: 'sheet', id: 'not-an-id', v: now, d: { id: 'not-an-id', name: 'x', cells: {} } },
      { k: 'sheet', id: u(), v: now + 3 * 86400000, d: { name: 'x', cells: {} } },
      { k: 'sheet', id, v: now, d: { id, name: 'x', cells: 'no' } },
      { k: 'tape', id: u(), v: now, d: 'no' },
    ] }, 'me');
    const id2 = u();
    await sy.receiveTools({ t: 'tools', list: [{ k: 'tape', id: id2, v: now, d: { id: id2, name: 'Odd', mics: ['<script>', 'QUJD', null, null] } }] }, 'me');
    const odd = await st.loadTape(id2); await st.deleteTape(id2);
    const { secureGet } = await import('/src/lib/storage.ts'), skin = t.getSkin(), far = now + 3600_000;
    await sy.receiveTools({ t: 'tools', list: [
      { k: 'kept', id: 'l:capetown.theme', v: far, d: '<script>' }, { k: 'kept', id: 'l:capetown.skin', v: far, d: 'no-such-skin' }, { k: 'kept', id: 'l:capetown.accounts', v: far, d: 'x' }, { k: 'kept', id: 'l:made.up', v: far, d: 'x' }, { k: 'kept', id: 'l:__proto__', v: far, d: 'x' }, { k: 'kept', id: '__proto__', v: far, d: { x: 1 } }, { k: 'kept', id: 's:__proto__', v: far, d: { x: 1 } }, { k: 'kept', id: 's:kept-sync', v: far, d: { v: {} } },
      { k: 'kept', id: 's:money', v: far, d: { x: 1 } }, { k: 'kept', id: 'm:money', v: far, d: { entry: 'x'.repeat(101), show: 840 } }, { k: 'kept', id: 'm:money', v: far, d: { entry: 'e', show: 'x', token: 't' } }, { k: 'kept', id: 'l:capetown.callbg', v: far, d: '{"kind":"scene","id":"x","more":1}' }, { k: 'kept', id: 's:applock', v: far, d: { pin: '1' } }, { k: 'kept', id: 's:blocks', v: far, d: 'text' },
      { k: 'kept', id: 'bg:../x', v: far, d: { bg: { kind: 'preset', id: 'x' } } }, { k: 'kept', id: 'bg:chat-9', v: far, d: { bg: { kind: 'photo' }, photo: 'data:text/html;base64,AAAA' } },
    ] });
    const still = localStorage.getItem('made.up') === null && ({}).x === undefined && (await secureGet('__proto__')) === undefined && t.getTheme() === 'dark' && t.getSkin() === skin && !localStorage.getItem('capetown.accounts')?.includes('x') === true && (await secureGet('money')) === undefined && (await secureGet('applock')) === undefined && (await secureGet('blocks'))?.best === 9999 && !t.bgFor('chat-9').own;
    return still && (await sh.listSheets()).length === n && (await st.listTapes()).length === m && odd?.mics[0] === null && odd.mics[1] === 'QUJD';
  });
  check('nonsense changes nothing, and a recording that is none is left out', bad);
  // What a game holds can now come from another device at any time: a game reads it as something from outside and starts empty rather than fail.
  const games = { blocks: 'loadBlocks', bricks: 'loadBricks', cellars: 'loadCellars', claim: 'loadClaim', coconuts: 'loadCoconuts', crates: 'loadCrates', doubles: 'loadDoubles', fives: 'loadFives', hanoi: 'loadHanoi', homeguard: 'loadHomeGuard', kingdoms: 'loadKingdoms', empires: 'loadEmpires', maze: 'loadMaze', mines: 'loadMines', pit: 'loadPit', pizza: 'loadPizza', preferans: 'loadPreferans', python: 'loadPython', rooftops: 'loadRooftops', rotors: 'loadRotors', salvo: 'loadSalvo', skyguard: 'loadSkyGuard', solitaire: 'loadSolitaire', sudoku: 'loadSudoku', trains: 'loadTrains' };
  const broke = await B.evaluate(async (games) => {
    const { secureSet, secureDelete } = await import('/src/lib/storage.ts'), out = [];
    const odd = [
      { best: 'x', game: 7, games: 'y', level: {}, mode: [], size: 'big', at: {}, won: 'no', played: null, saved: 5, state: 'z', run: [], world: 3 },
      { best: { easy: {}, normal: 'x', 4: [] }, game: { grid: 'zz', board: null, cards: 5, level: -1, score: 'many', pieces: {}, at: 'now' }, games: { a: 1, easy: { grid: 9 }, 4: null }, level: 1e9, mode: 'none', saved: { map: 'x', units: 3 }, state: { deck: 1 }, run: { x: {} }, world: { cells: 'q' } },
      { best: [null], game: [], games: [7], level: null, saved: [], state: null },
    ];
    for (const [k, f] of Object.entries(games)) {
      const m = await import(`/src/lib/games/${k}.ts`);
      for (const [n, o] of odd.entries()) { await secureSet(k, o); try { await m[f](); } catch (e) { out.push(`${k} ${n}: ${String(e).slice(0, 90)}`); } }
      await secureDelete(k);
    }
    return out;
  }, games);
  if (broke.length) console.log(broke.join('\n'));
  check('a game whose store makes no sense starts empty: all twenty-four', broke.length === 0);
  const window = await B.evaluate(async () => {
    const odd = [7, 'x', null, [], { best: 'x', wins: {}, level: 9, game: 5 }, { best: { easy: 'x' }, wins: [1], game: { grid: 'q', players: 3 } }], out = [];
    for (const k of ['ahoy', 'bomber', 'volley']) { const m = await import(`/src/lib/games/${k}.ts`); for (const o of odd) try { m.keptFrom(o); } catch (e) { out.push(`${k}: ${String(e).slice(0, 90)}`); } }
    return out;
  });
  if (window.length) console.log(window.join('\n'));
  check('and three of the games that read it in their window', window.length === 0);

  // The code editor's file that belongs to a server and got its text from the other device: the line says so, and Save
  // asks before anything is written to the server.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-development]'); await A.click('button[name=tool-code]');
  await A.click('button[name=code-item]:has-text("notes.py")'); await A.waitForSelector('.cdwin [data-server=other]');
  check('the editor says that the text was changed on another device', /Changed on another of your devices/.test(await A.textContent('.cdwin [data-server=other]')));
  await A.click('button[name=code-save]');
  check('Save asks before the text of another device is written to the server', await A.waitForSelector('.cdask[data-ask=other]', { timeout: 10000 }).then(() => true, () => false));
  await A.click('button[name=code-server-no]');
  check('and nothing was written: the question comes again', await A.click('button[name=code-save]').then(() => A.waitForSelector('.cdask[data-ask=other]', { timeout: 10000 })).then(() => true, () => false));
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
