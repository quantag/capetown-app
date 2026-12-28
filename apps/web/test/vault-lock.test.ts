// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Vault is locked (window closed, App Lock) in the middle of each of its long steps, at many places. Whatever the
// moment: it stays shut, and one password still opens it together with the check.
// Run: cd apps/server && npx tsx ../web/test/vault-lock.test.ts
import '../node_modules/fake-indexeddb/auto/index.mjs';
import * as C from '../src/lib/vault/crypto';
import * as S from '../src/lib/vault/store';
import * as V from '../src/lib/vault/vault';

let failed = 0;
const check = (name: string, ok: unknown) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };
const hex = (u: Uint8Array) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
const keys = new Map<string, Uint8Array>();
let wrongPrf = false;
Object.defineProperty(globalThis, 'location', { value: { hostname: 'getcapetown.app' }, configurable: true });
Object.defineProperty(navigator, 'credentials', { value: {
  create: async () => { const id = crypto.getRandomValues(new Uint8Array(16)); keys.set(hex(id), crypto.getRandomValues(new Uint8Array(32))); return { rawId: id.buffer, getClientExtensionResults: () => ({ prf: { enabled: true } }) }; },
  get: async ({ publicKey: o }: any) => {
    const m = await sign.importKey('raw', keys.get(hex(new Uint8Array(o.allowCredentials[0].id))) as any, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const first = wrongPrf ? new Uint8Array(32).fill(7).buffer : await sign.sign('HMAC', m, o.extensions.prf.eval.first);
    return { getClientExtensionResults: () => ({ prf: { results: { first } } }) };
  } } });

// Every step of the cryptography is counted, and at step `at` the Vault is locked.
const sign = { importKey: crypto.subtle.importKey.bind(crypto.subtle), sign: crypto.subtle.sign.bind(crypto.subtle) };
let steps = 0, at = -1, act = () => V.lock();
for (const name of ['encrypt', 'decrypt', 'deriveKey'] as const) {
  const real = (crypto.subtle as any)[name].bind(crypto.subtle);
  Object.defineProperty(crypto.subtle, name, { value: (...a: any[]) => { if (++steps === at) act(); return real(...a); }, configurable: true });
}
const PW = 'lamp otter cobalt ferry', PW2 = 'window ladder sixteen pears';
const add = () => V.save({ kind: 'password', name: 'Mail', user: '', site: '', secret: 'kept' });
const opens = async (pw: string) => { V.lock(); await V.checkHere(); const r = await V.openByPassword(pw); const ok = r === 'open' && (await V.reveal(V.list()[0].id))?.secret === 'kept'; V.lock(); return ok; };
const zeroKey = async () => { const s = (await S.readState())!; return !!s.face && C.openDevice(s.head.id, s.face.sid, s.face.box, new Uint8Array(32), Uint8Array.from(Buffer.from(s.face.salt, 'base64'))).then(() => true, () => false); };
await V.create(PW, 'me'); await add(); V.lock();
let code = '';
{ await V.checkHere(); code = (await V.changePassword(PW, PW))!; V.lock(); }
const good = structuredClone((await S.readState())!);
const old = await C.makeHead(PW, null), id = '11111111-0000-4000-8000-000000000001';
const first: S.State = { head: old.head, recs: { [id]: await C.sealRec(old.head.id, old.full.keys, id, 5, C.newEdit(), { kind: 'password', name: 'Mail', user: '', site: '' }, { secret: 'kept', note: '' }) } };

/** `now`: what is done. `ready`: what comes before it, with no lock. */
async function run(name: string, start: S.State, ready: () => Promise<unknown>, go: () => Promise<unknown>, places: number, after = PW2) {
  const fresh = async () => { at = -1; V.lock(); await S.writeState(structuredClone(start)); await ready(); steps = 0; };
  await fresh(); await go(); const all = steps, done = V.isOpen();
  const bad: string[] = []; let stopped = 0;
  for (let i = 0; i < places; i++) {
    await fresh(); at = 1 + Math.floor((i * (all - 1)) / (places - 1));
    const was = at, r = await go().then(() => 'done', (e) => e.constructor.name); at = -1;
    if (V.isOpen()) bad.push(`${was}: open after the lock`);
    const s = (await S.readState())!, changed = s.head.k !== start.head.k;
    if (!changed) stopped++;
    if (await zeroKey()) bad.push(`${was}: the secret lies under a key of zeros`);
    if (!changed && start.head.v === 1 ? (await V.openByPassword(PW)) !== 'open' : !(await opens(changed ? after : PW))) bad.push(`${was} (${r}): nothing opens it any more`);
  }
  check(`${name}: locked at ${places} places of ${all}, ${stopped} times nothing was written ${bad.join('; ')}`, done && !bad.length && stopped > 0);
}
const which = process.argv[2], want = (n: string) => !which || which === n;
if (want('change')) await run('a new password', good, () => V.checkHere(), () => V.changePassword(PW, PW2), 9);
if (want('anew')) await run('a new password and a new device secret', good, () => V.checkHere(), () => V.changePassword(PW, PW2, true), 9);
if (want('code')) await run('the recovery code', good, async () => {}, () => V.openByCode(code, PW2, 'me'), 9);
if (want('open')) await run('opening', { ...good }, () => V.checkHere(), () => V.openByPassword(PW), 9);
if (want('move')) {
  await run('the first half of the move', first, () => V.openByPassword(PW), async () => { await V.moveFirst('me'); }, 7);
  await run('the second half of the move', first, async () => { await V.openByPassword(PW); await V.moveFirst('me'); }, () => V.moveNow(), 7, PW);
}
if (want('rest')) {
  // The two minutes of the first half run out in the middle: the change still ends well, with nothing made of zeros.
  await S.writeState(structuredClone(good)); await V.checkHere(); steps = 0; const real = Date.now; let shift = 0; Date.now = () => real() + shift;
  at = 4; act = () => { shift = 121_000; V.isOpen(); V.checked(['x']); }; const c = await V.changePassword(PW, PW2, true).catch(() => null); at = -1; shift = 0; act = () => V.lock();
  check('the first half runs out in the middle of a change', !!c && !(await zeroKey()) && await opens(PW2));
  // Making one, locked in the middle.
  await S.eraseVault(); at = 5; steps = 0; const r = await V.create(PW, 'me').then(() => 'made', () => 'not made'); at = -1;
  check('locked while it is made: there is none', r === 'not made' && !(await S.readState()) && !V.isOpen());
  // The check gives something else once.
  await S.writeState(structuredClone(good)); wrongPrf = true; const no = await V.checkHere(); wrongPrf = false;
  check('a wrong answer of the check once: the wrapped secret stays', no === false && (await S.readState())!.face?.box === good.face!.box && await opens(PW));
}
if (want('draft')) {
  // What was being typed when it locked: sealed in memory, given back once, only to the same Vault, and never stored.
  const typed = { kind: 'file' as const, name: 'notes.txt', secret: 'half a line' }, open = async () => { await V.checkHere(); return V.openByPassword(PW); };
  at = -1; V.lock(); await S.writeState(structuredClone(good)); await open(); V.whileTyping(() => typed); V.lock();
  check('locked while typing: nothing is given while it is locked', (await V.takeDraft()) === null && !JSON.stringify(await S.readState()).includes('half a line'));
  await open(); check('the next opening gives it back', JSON.stringify(await V.takeDraft()) === JSON.stringify(typed)); check('once', (await V.takeDraft()) === null);
  V.whileTyping(() => typed); V.lock(); V.dropDraft(); await open(); check('not after the window was closed or the device wiped', (await V.takeDraft()) === null);
  V.whileTyping(() => typed); V.lock(); await open(); { const t = V.takeDraft(); V.dropDraft(); V.lock(); check('not when the window closes while it is read', (await t) === null); await open(); check('and not at the next opening either', (await V.takeDraft()) === null); }
  V.whileTyping(() => null); V.lock(); await open(); check('nothing typed: nothing kept', (await V.takeDraft()) === null);
  V.whileTyping(() => typed); V.lock(); await S.eraseVault(); await V.create(PW, 'me'); check('another Vault does not get it', V.isOpen() && (await V.takeDraft()) === null); V.lock();
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
