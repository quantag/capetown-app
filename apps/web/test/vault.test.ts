// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Vault without a browser: its cryptography, changes from other devices, and what an attacker with the stored or
// sent data could try. Run: cd apps/server && npx tsx ../web/test/vault.test.ts
import '../node_modules/fake-indexeddb/auto/index.mjs';
import { argon2id } from '../node_modules/@noble/hashes/argon2.js';
import * as C from '../src/lib/vault/crypto';
import * as S from '../src/lib/vault/store';
import * as V from '../src/lib/vault/vault';
import * as L from '../src/lib/vault/lend';
import { FaceCancelled, makeFace } from '../src/lib/vault/face';
import { fromCsv, hostOf } from '../src/lib/vault/csv';
import { isCommon, makeMaster, makePassword, masterFault, masterWeak, strength, WEAK } from '../src/lib/vault/words';

let failed = 0;
const check = (name: string, ok: unknown) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };
const throws = async (f: () => unknown) => { try { await f(); return false; } catch { return true; } };
const hex = (u: Uint8Array) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const b64of = (u: Uint8Array) => Buffer.from(u).toString('base64');
const flip = (b: string) => { const u = Buffer.from(b, 'base64'); u[u.length - 1] ^= 1; return u.toString('base64'); };

// ---------- Argon2id, RFC 9106, 5.3 ----------
check('Argon2id gives the value of RFC 9106', hex(argon2id(new Uint8Array(32).fill(1), new Uint8Array(16).fill(2), { t: 3, m: 32, p: 4, dkLen: 32, key: new Uint8Array(8).fill(3), personalization: new Uint8Array(12).fill(4) }))
  === '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');

// ---------- several devices in one process: each has its own stored state ----------
type Dev = { name: string; state: S.State | null; box: S.Inbox; /** Its passkeys, with what each gives out. */ keys: Map<string, Uint8Array>; /** What its check does. */ face: 'yes' | 'cancel' | 'no key' | 'says no key' | 'error at the key' };
let now: Dev | null = null;
const device = (name: string): Dev => ({ name, state: null, box: {}, keys: new Map(), face: 'yes' });
/** The passkeys of the device in use, as a browser gives them (WebAuthn PRF). */
let asked = 0, home = '';
const no = () => Object.assign(new Error('no'), { name: 'NotAllowedError' });
Object.defineProperty(globalThis, 'location', { value: { hostname: 'getcapetown.app' }, configurable: true });
Object.defineProperty(navigator, 'credentials', { value: {
  create: async ({ publicKey: o }: any) => { asked++; home = o.rp.id; if (now!.face === 'cancel') throw no(); const id = crypto.getRandomValues(new Uint8Array(16)); now!.keys.set(hex(id), crypto.getRandomValues(new Uint8Array(32))); return { rawId: id.buffer, getClientExtensionResults: () => (now!.face === 'says no key' ? { prf: { enabled: false } } : now!.face === 'no key' ? {} : { prf: { enabled: true } }) }; },
  get: async ({ publicKey: o }: any) => {
    asked++;
    const k = now!.keys.get(hex(new Uint8Array(o.allowCredentials[0].id)));
    if (now!.face === 'cancel' || now!.face === 'error at the key' || !k || o.userVerification !== 'required') throw no();
    const m = await crypto.subtle.importKey('raw', k as any, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const first = await crypto.subtle.sign('HMAC', m, o.extensions.prf.eval.first);
    return { getClientExtensionResults: () => (now!.face === 'no key' ? {} : { prf: { results: { first } } }) };
  } } });
async function on(d: Dev) {
  if (now) { now.state = await S.readState(); now.box = await S.readInbox(); }
  V.lock(); await S.eraseVault();
  now = d;
  if (d.state) await S.writeState(d.state);
  await S.writeInbox(d.box);
}
/** Everything (or what is owed) from the device in use to another one, as it goes through the chat of my devices. */
async function send(to: Dev, all = false): Promise<S.VaultWire[]> {
  const from = now!, out = await S.outgoing(all);
  if (!out) return [];
  await out.done();
  const wire = clone(out.pieces);
  await on(to); for (const w of wire) await S.receive(from.name, w); await on(from);
  return wire;
}
const change = async (a: string, b: string) => { await V.checkHere(); return V.changePassword(a, b); };
/** Opening as a person does it: the check here, then the password. */
const open = async (pw: string) => { await V.checkHere(); return V.openByPassword(pw); };
/** The first opening on a device: another one lends the secret, and from then on this one has it behind its own check. */
const meet = async (from: Dev, pw: string) => { const to = now!; await on(from); const d = (await V.secretFor((await S.readState())!.head.sid!))!; await on(to); V.checkedThere(d); await V.keepHere('me'); return V.openByPassword(pw); };
const names = () => V.list().map((x) => x.name).join();
const add = (name: string, secret: string, extra = {}) => V.save({ kind: 'password', name, user: 'me', site: '', secret, ...extra });
const PW = 'lamp otter cobalt ferry', PW2 = 'window ladder sixteen pears', A = device('a'), B = device('b');

// ---------- one device ----------
await on(A);
const code = await V.create(PW, 'me');
const mail = await add('Mail', 'hunter2-correct', { note: 'my note' });
check('a new Vault keeps an entry', (await V.reveal(mail))?.secret === 'hunter2-correct');
const stored = JSON.stringify(await S.readState());
check('names, users, secrets and notes are nowhere to be read in what is kept', !/Mail|hunter2|my note/.test(stored) && !Buffer.from(stored).includes('Mail'));
check('the length of a password does not show', await (async () => { const x = await add('Mail', 'a'), y = await add('Mail', 'a'.repeat(60)); const s = (await S.readState())!; const same = s.recs[x].b.length === s.recs[y].b.length; await V.removeForGood(x); await V.removeForGood(y); return same; })());
V.lock();
check('locked: no list, no secrets, no change', V.list().length === 0 && await throws(() => V.reveal(mail)) && await throws(() => add('x', 'y')));
check('a wrong password', (await open('lamp otter cobalt fery')) === 'wrong' && !V.isOpen());
check('the right password', (await open(PW)) === 'open' && names() === 'Mail');
await V.save({ id: mail, kind: 'password', name: 'Mail', user: 'me', secret: 'second' });
check('the earlier password is kept', (await V.reveal(mail))?.was?.[0].s === 'hunter2-correct');
await V.remove(mail); check('a deleted entry is out of the list and can come back', names() === '' && V.deleted().length === 1);
await V.bringBack(mail); check('and it is back whole', names() === 'Mail' && (await V.reveal(mail))?.secret === 'second');

// Time: compared at every use, with every timer standing still.
const real = Date.now; let shift = 0; Date.now = () => real() + shift;
shift = 4 * 60_000; check('open after 4 minutes', V.isOpen());
shift = 5 * 60_000 + 6000; check('locked after 5 minutes without use, also with no timer', await throws(() => V.reveal(mail)) && !V.isOpen());
shift = 0; await open(PW);

// ---------- what an attacker could do with the stored data ----------
const good = (await S.readState())!;
const attack = async (name: string, f: (s: S.State) => void) => { const s = clone(good); f(s); V.lock(); await S.writeState(s); let r: unknown; try { r = await open(PW); } catch { r = 'error'; } check(name, r !== 'open'); };
await attack('changed: the name of the key', (s) => { s.head.k = '00000000-0000-4000-8000-000000000000'; });
await attack('changed: the name of the device secret', (s) => { s.head.sid = b64of(crypto.getRandomValues(new Uint8Array(16))); s.face!.sid = s.head.sid; });
await attack('changed: passed off as the first kind, which the password alone opens', (s) => { s.head.v = 1; delete s.head.sid; });
await attack('changed: the wrapped device secret', (s) => { s.face!.box = flip(s.face!.box); });
await attack('changed: the time of the password', (s) => { s.head.at++; });
await attack('changed: the recovery part, which the password does not need', (s) => { s.head.rc.box = flip(s.head.rc.box); });
await attack('changed: cheaper guessing', (s) => { s.head.kdf.m = 8; });
await attack('changed: a made-up earlier key', (s) => { s.head.chain.push('00000000-0000-4000-8000-000000000001'); });
check('a head with cheap guessing is not read at all', !C.cleanHead({ ...good.head, kdf: { ...good.head.kdf, m: 1024 } }) && !C.cleanHead({ ...good.head, kdf: { ...good.head.kdf, t: 1 } }) && !!C.cleanHead(good.head));
V.lock(); await S.writeState(good); await open(PW);
const devA = (await V.secretFor(good.head.sid!))!, full = (await C.byPassword(good.head, PW, devA))!.full, rec = good.recs[mail];
check('an entry reads', !!(await C.readRec(good.head.id, full.keys, rec)));
check('not as another version, another entry or another edit', !(await C.readRec(good.head.id, full.keys, { ...rec, v: rec.v + 1 })) && !(await C.readRec(good.head.id, full.keys, { ...rec, id: good.head.id })) && !(await C.readRec(good.head.id, full.keys, { ...rec, e: 'x'.repeat(16) })));
const other = await C.sealRec(good.head.id, full.keys, rec.id, rec.v, C.newEdit(), { kind: 'password', name: 'Bank', user: '', site: '' }, { secret: 'x', note: '' });
check('the title of one edit does not go with the password of another', !(await C.readRec(good.head.id, full.keys, { ...rec, b: other.b })) && !(await C.readRec(good.head.id, full.keys, { ...other, a: rec.a })));

// ---------- a second device ----------
await send(B, true);
await on(B);
check('the other device knows that a Vault has come, and shows nothing', (await V.look()).coming && !(await V.look()).here && V.list().length === 0);
check('it opens with the same password only', (await open(PW)) === 'check' && (await meet(A, PW2)) === 'wrong' && (await open(PW)) === 'open' && names() === 'Mail');
await add('Bank', 'from b'); const replay = await send(A);
await on(A); check('what waits is not mixed in while locked', !!(await S.readInbox()).b && Object.keys((await S.readState())!.recs).length === 3);
await open(PW); check('a new entry arrives', names() === 'Bank,Mail');
const bank = V.list()[0].id;
await V.save({ id: bank, kind: 'password', name: 'Bank', secret: 'newer' });
for (const w of replay) await S.receive('b', w);
await V.takeNew(); check('an old change sent again does nothing', names() === 'Bank,Mail' && (await V.reveal(bank))?.secret === 'newer');
{ // Rubbish from a hostile device: a higher version that opens with no key.
  const s = (await S.readState())!, r = s.recs[bank];
  await S.receive('b', { t: 'vault', head: s.head, recs: [{ ...r, v: r.v + 1000, e: 'y'.repeat(16) }] });
  await V.takeNew(); V.lock(); await open(PW);
  check('rubbish with a higher version does not replace an entry', (await V.reveal(bank))?.secret === 'newer');
  S.own.devices = () => new Set(['a']);
  await S.receive('b', { t: 'vault', head: s.head, recs: [r] }); V.lock(); await open(PW);
  check('what a removed device sent is thrown away', !(await S.readInbox()).b);
  S.own.devices = () => null;
}
// Both change one entry without knowing of each other.
await send(B); await open(PW); await V.save({ id: mail, kind: 'password', name: 'Mail', secret: 'from a' });
await on(B); await open(PW); await V.save({ id: mail, kind: 'password', name: 'Mail', secret: 'from b' });
await send(A); await on(A); await send(B); await open(PW);
const secrets = async () => { const out: string[] = []; for (const x of V.list()) out.push(`${x.name}=${(await V.reveal(x.id))!.secret}`); return out.sort().join(); };
const onA = await secrets(); await send(B); await on(B); await open(PW); const onB = await secrets(); await send(A); await on(A); await open(PW);
check(`two changes at once: both passwords are kept, once, and both devices agree (${onA})`, onA === 'Bank=newer,Mail (other copy)=from a,Mail=from b' && onB === onA && (await secrets()) === onA);
// Deleted here, changed there.
await V.remove(bank); await on(B); await open(PW); await V.save({ id: bank, kind: 'password', name: 'Bank', secret: 'changed' }); await send(A); await on(A); await send(B); await open(PW); await send(B);
const a2 = await secrets(); await on(B); await open(PW);
check('deleted on one, changed on the other: the change stays on both', a2.includes('Bank=changed') && (await secrets()) === a2);
check('no question left between them', !(await S.receive('a', { t: 'vault', ask: (await S.question()).ask })));

// ---------- a new master password ----------
await on(B); await open(PW); await add('Late', 'written before b heard of it');
await on(A);
check('a new password needs the present one', (await change('nonsense', PW2)) === null);
const before = (await S.readState())!, code2 = (await change(PW, PW2))!;
check('changed: the old password, the old code and the old key are out', code2 !== code && !(await C.byPassword((await S.readState())!.head, PW, devA)) && !(await C.byCode((await S.readState())!.head, code)) && Object.values((await S.readState())!.recs).every((r) => r.k !== before.head.k));
await send(B); await on(B);
check('the other device asks for the new one', (await V.look()).newer && (await open(PW)) === 'old' && !V.isOpen());
check('and takes it', (await open(PW2)) === 'open' && names().includes('Late'));
await send(A); await on(A); await open(PW2); check('what was written before it heard of the change is not lost', names().includes('Late'));
{ // The old state again: an old password must not come back.
  await S.receive('b', { t: 'vault', head: before.head, recs: Object.values(before.recs) });
  V.lock(); const k = (await S.readState())!.head.k;
  check('the old state sent again: the old password stays out', (await open(PW)) === 'wrong' && (await open(PW2)) === 'open' && (await S.readState())!.head.k === k);
}
for (const kind of ['with a secret of its own', 'with the real device secret, once lent to it', 'of the first kind']) {
  // A hostile device makes a later head with a password it knows, and tells the person to type that.
  const s = (await S.readState())!, d = kind.startsWith('with a') ? await C.newDevice() : kind.startsWith('with the') ? devA : null;
  const e = await C.makeHead('the attackers password', d), head = { ...e.head, id: s.head.id, chain: [...s.head.chain, s.head.k] };
  await S.receive('b', { t: 'vault', head, recs: [] }); V.lock();
  let r: unknown; try { if (d) V.checkedThere(d); r = await V.openByPassword('the attackers password'); } catch { r = 'error'; }
  check(`a later head that does not carry the real key is not taken: ${kind}`, r !== 'open' && !V.isOpen() && (await S.readState())!.head.k === s.head.k);
  await V.refuseNewer(); check('and this device can go on with what it has', (await open(PW2)) === 'open');
  const forged = await C.makeHead('the attackers password', d, { head: { ...e.head, id: s.head.id }, full: e.full }).catch(() => null);
  check('no head can be made for a vault without its key', forged === null);
}
{ // A closed tab in the middle: writing the new state fails, the old one is whole.
  const put = IDBObjectStore.prototype.put; let on1 = true;
  IDBObjectStore.prototype.put = function (...a: any[]) { if (on1 && a[1] === 'vault') throw new Error('the tab is gone'); return (put as any).apply(this, a); } as any;
  const died = await throws(() => change(PW2, PW)); on1 = false; IDBObjectStore.prototype.put = put;
  V.lock(); check('stopped in the middle of a change: the old password opens everything', died && (await open(PW2)) === 'open' && names().includes('Late'));
}
// ---------- the recovery code ----------
V.lock();
check('a wrong code', (await V.openByCode(C.newCode(), PW, 'me')) === null);
let code3 = await V.openByCode(code2.toLowerCase().replace(/-/g, ' '), PW, 'me');
check('the code opens, sets a new password and is used up', !!code3 && V.isOpen() && names().includes('Late') && (await V.openByCode(code2, PW2, 'me')) === null && (await open(PW)) === 'open');
check('look-alike signs in a code', C.readCode('oil00-'.repeat(5).slice(0, 29)) === '01100'.repeat(5));

{ // After a device was lost: the same with a new device secret. What the lost one holds opens nothing later.
  V.lock(); const s0 = (await S.readState())!; await V.checkHere(); const c = await V.changePassword(PW, PW, true), s1 = (await S.readState())!;
  check('a lost device: a new secret, and the old one with the right password opens nothing', !!c && s1.head.sid !== s0.head.sid && s1.face!.sid === s1.head.sid && !(await C.byPassword(s1.head, PW, devA)));
  V.lock(); check('here it opens as before', (await open(PW)) === 'open' && names().includes('Late')); code3 = c;
}
// ---------- the backup file ----------
const file = await (await V.backup()).text(), saved = V.readBackup(file), all = names();
const gone = V.list().find((x) => x.name === 'Late')!.id; await V.remove(gone); await add('After', 'the backup');
check('a backup with the wrong password', (await V.checkHere()) && (await V.restore(saved, PW2)) === null);
check('with the password but without the check', (await V.restore(saved, PW)) === null);
await V.checkHere();
const plan = (await V.restore(saved, PW)) as V.Plan;
check('it says what it would change, and changes nothing yet', plan.back === 1 && plan.added === 0 && !names().includes('Late'));
await plan.apply(); check('it brings back what was deleted and leaves what is newer', names().includes('Late') && names().includes('After'));
const D = device('d'); await on(D); check('on a new device it becomes the Vault', (await V.restore(saved, PW)) === null && (await V.restore(saved, code3!)) === 'placed' && !V.isOpen() && !!(await V.openByCode(code3!, PW, 'me')) && names() === all);
check('damaged or foreign files are refused', await throws(() => V.readBackup('{}')) && await throws(() => V.readBackup('hello')) && await throws(() => V.readBackup(file.replace(/"a":"[^"]{20}/, '"a":"!'))));

// ---------- two vaults made apart ----------
const E1 = device('e'), F = device('f');
await on(E1); await V.create(PW, 'me'); await add('One', '1'); await on(F); await V.create(PW2, 'me'); await add('Two', '2');
await send(E1, true); await on(E1); await send(F, true);
await open(PW); const o = await V.others();
check('the other Vault is seen, not mixed', o.length === 1 && names() === 'One');
check('its password alone does not do', !(await V.join(o[0].k, PW2)) && names() === 'One');
await on(F); const devF = (await V.secretFor(o[0].sid!))!; await on(E1); await open(PW); V.checkedThere(devF); await V.keepHere('me');
check('it needs its own password', !(await V.join(o[0].k, PW)) && names() === 'One');
check('joined', (await V.join(o[0].k, PW2)) && names() === 'One,Two' && (await V.others()).length === 0);
await send(F); await on(F); await open(PW2); check('the other device follows with no question', names() === 'One,Two' && (await V.others()).length === 0);

// ---------- thirty days ----------
await on(A); await open(PW);
await V.remove(V.list()[0].id); shift = 31 * 86_400_000; V.lock(); await open(PW); check('deleted entries are emptied after 30 days', V.deleted().length === 0); shift = 0; V.lock();

// ---------- the first half ----------
{
  const G = device('g'); await on(G);
  G.face = 'cancel'; check('no check, no Vault', await V.create(PW, 'me').then(() => false, (e) => e instanceof FaceCancelled) && !(await S.readState()));
  G.face = 'no key'; check('a check that gives no key does not guard a Vault', await V.create(PW, 'me').then(() => false, (e) => e instanceof V.NoCheck) && !(await S.readState()));
  // Windows Hello does this: "no key" when the passkey is made, and a key when it is asked. It is asked once, and believed then.
  { const n = asked, k = G.keys.size; G.face = 'says no key'; check('a device that says at making that it gives no key, and gives one, guards a Vault', typeof (await V.create(PW, 'me').catch(() => null)) === 'string' && asked === n + 2 && G.keys.size === k + 1 && !!(await S.readState())?.face); V.lock(); await S.eraseVault(); }
  { const k = G.keys.size; G.face = 'error at the key'; const twice = [await V.create(PW, 'me').then(() => '', (e) => e.constructor.name), await V.create(PW, 'me').then(() => '', (e) => e.constructor.name)].join();
    check('the system fails when the key is asked for: no Vault, and the second try makes no second passkey', twice === 'NoCheck,NoCheck' && G.keys.size === k + 1 && !(await S.readState())); }
  G.face = 'yes'; const c = await V.create(PW, 'me'); await add('X', '1');
  const raw = JSON.stringify([await S.readState(), await S.readInbox()]), d = (await V.secretFor((await S.readState())!.head.sid!))!;
  check('the device secret is nowhere in what is kept, sent or saved', ![raw, JSON.stringify(await S.outgoing(true)), await (await V.backup()).text()].some((t) => t.includes(b64of(d.s)) || t.includes(hex(d.s))) && !/"face"|"cred"/.test(JSON.stringify(await S.outgoing(true)) + await (await V.backup()).text()));
  V.lock();
  check('the password alone opens nothing', (await V.openByPassword(PW)) === 'check' && !V.isOpen());
  check('the check alone opens nothing', (await V.checkHere()) && !V.isOpen() && V.list().length === 0);
  shift = 121_000; check('the first half is worth two minutes', (await V.openByPassword(PW)) === 'check'); shift = 0;
  G.face = 'cancel'; check('not confirmed: nothing is lost', await throws(() => V.checkHere()) && !!(await S.readState())!.face); G.face = 'yes';
  await open(PW); shift = 61_000;
  check('after a minute the secrets are closed, with no timer', V.isOpen() && !V.secretsOpen() && await throws(() => V.reveal(V.list()[0].id)));
  check('the check alone gives them back', (await V.secretsAgain()) && (await V.reveal(V.list()[0].id))?.secret === '1');
  shift = 0; V.lock(); check('but not after the Vault was locked', !(await V.secretsAgain()));
  await open(PW); shift = 61_000; await V.isOpen(); G.face = 'cancel'; check('and not when it is not confirmed', await throws(() => V.secretsAgain()) && !V.secretsOpen()); G.face = 'yes'; shift = 0; V.lock();
  // The passkey was deleted in the system's settings.
  G.keys.clear(); check('a deleted passkey: the check fails and the Vault stays closed', await throws(() => V.checkHere()) && (await V.openByPassword(PW)) === 'check');
  await throws(() => V.openByCode(c, PW2, 'me')); const c2 = await V.openByCode(c, PW2, 'me');
  check('the recovery code sets everything up anew: a new password, a new secret, a new passkey', !!c2 && G.keys.size === 1 && (await S.readState())!.head.sid !== d.sid && names() === 'X');
  V.lock(); check('and it opens that way', (await open(PW2)) === 'open');
  // A device with no check at all.
  await send(B, true);
  const H = device('h'); H.face = 'no key'; await on(G); await send(H, true); await on(G); const dg = (await V.secretFor((await S.readState())!.head.sid!))!; await on(H);
  V.checkedThere(dg); check('a device whose check gives no key opens with the lent secret', await V.keepHere('me').then(() => false, (e) => e instanceof V.NoCheck) && V.checked([dg.sid]) && (await V.openByPassword(PW2)) === 'open' && V.secretsOpen());
  check('and keeps nothing of it', !(await S.readState())!.face && !V.checked([dg.sid]) && (V.lock(), (await V.openByPassword(PW2)) === 'check'));
  check('there the recovery code opens to read', (await V.openOnce(c2!)) && names() === 'X' && (await V.reveal(V.list()[0].id))?.secret === '1' && await throws(() => add('Y', '2')));
  V.lock(); await on(G); check('and stays good', await V.codeFits(c2!));
}

// ---------- a Vault of the first kind, which the password alone opened ----------
{
  const old = async (d: Dev) => { await on(d); const m = await C.makeHead(PW, null), id = '11111111-0000-4000-8000-000000000001'; const r = await C.sealRec(m.head.id, m.full.keys, id, 5, C.newEdit(), { kind: 'password', name: 'Old', user: '', site: '' }, { secret: 'old secret', note: '' }); await S.writeState({ head: m.head, recs: { [id]: r }, face: { cred: 'AAAA', salt: 'x', box: 'y', k: m.head.k, at: 1 } as any }); return m; };
  const P = device('p'), Q = device('q'), m = await old(P), first = clone((await S.readState())!);
  check('the wrapping that opened it with no password is dropped at once', !(await S.readState())!.face && (await S.readState())!.cred === 'AAAA');
  await on(P); await send(Q, true); await on(Q); await open(PW); await add('Q', 'from q'); const v1wire = (await S.outgoing(true))!.pieces; await on(P);
  check('it still opens with the password', (await V.openByPassword(PW)) === 'open' && names() === 'Old');
  const fileV1 = await (await V.backup()).text(), before1 = JSON.stringify((await S.readState())!.head);
  P.face = 'cancel'; check('moving, not confirmed: it is as it was', await throws(() => V.moveFirst('me')) && JSON.stringify((await S.readState())!.head) === before1); P.face = 'yes';
  const c1 = await V.moveFirst('me');
  check('the new code is shown, and nothing has changed yet', !!C.readCode(c1) && JSON.stringify((await S.readState())!.head) === before1);
  V.lock(); check('left there: no move, the password still opens it', await throws(() => V.moveNow()) && (await V.openByPassword(PW)) === 'open');
  const c = await V.moveFirst('me');
  { const put = IDBObjectStore.prototype.put; let off = true;
    IDBObjectStore.prototype.put = function (...a: any[]) { if (off && a[1] === 'vault') throw new Error('the tab is gone'); return (put as any).apply(this, a); } as any;
    const died = await throws(() => V.moveNow()); off = false; IDBObjectStore.prototype.put = put; V.lock();
    check('the tab is closed in the middle of the move: the old Vault is whole', died && (await V.openByPassword(PW)) === 'open' && names() === 'Old' && !(await V.codeFits(c))); }
  const cc = await V.moveFirst('me'); shift = 14 * 60_000; await V.moveNow(); shift = 0; V.lock();
  const s = (await S.readState())!;
  check('moved: the same entries, the same password, and now the check as well', s.head.v === 2 && (await V.openByPassword(PW)) === 'check' && (await open(PW)) === 'open' && names() === 'Old' && (await V.codeFits(cc)));
  const mv2 = (await S.readState())!;
  // The old kind comes back: by the chat, by a file, by joining.
  for (const w of v1wire) await S.receive('q', clone(w));
  check('what the password alone opens is not kept in the inbox', Object.values((await S.readInbox()).q).every((g) => !g.head.pw && !g.head.rc.box));
  V.lock(); check('an old head from a device does not come back', (await V.look()).both && !(await V.look()).newer && (await V.openByPassword(PW)) === 'check' && (await open(PW)) === 'open' && (await S.readState())!.head.k === mv2.head.k);
  check('but the entries written there are taken', names() === 'Old,Q');
  const later = await C.makeHead(PW, null, { head: m.head, full: m.full });
  await S.receive('q', { t: 'vault', head: later.head, recs: [] }); V.lock();
  check('nor a later one of the first kind', !(await V.look()).newer && (await open(PW)) === 'open' && (await S.readState())!.head.v === 2);
  const strange = await C.makeHead(PW2, null); await S.receive('q', { t: 'vault', head: strange.head, recs: [] });
  check('no joining with a Vault of the first kind', await throws(() => V.join(strange.head.k, PW2)) && (await S.readState())!.head.v === 2);
  const r1 = await V.restore(V.readBackup(fileV1), PW); check('an old backup gives its entries, not its lock', !!r1 && typeof r1 === 'object' && (await S.readState())!.head.v === 2);
  // The other device hears of it.
  check('the devices that have not moved are known', JSON.stringify((await V.look()).moved) === '[]');
  await send(Q, true); await on(Q);
  check('the other device is told that it needs both now', (await V.look()).newer && (await V.look()).both && (await V.openByPassword(PW)) === 'check');
  check('and opens with the lent secret and the same password', (await meet(P, PW)) === 'open' && names() === 'Old,Q' && (await S.readState())!.head.v === 2);
  await send(P, true); await on(P); check('it is off the list then', JSON.stringify((await V.look()).moved) === '["q"]');
  await V.movedSeen(); check('and the list can be put away', (await V.look()).moved === undefined);
  // Two devices move at once.
  const X = device('x'), Y = device('y'); await old(X); await on(X); await send(Y, true); await on(Y); await open(PW); await add('On y', 'y');
  await on(X); await open(PW); await add('On x', 'x'); await V.moveFirst('me'); await V.moveNow(); const wx = clone((await S.outgoing(true))!.pieces);
  await on(Y); await open(PW); await V.moveFirst('me'); await V.moveNow(); await on(X); for (const w of wx) { await on(Y); await S.receive('x', w); }
  await on(Y); await open(PW); const oy = await V.others();
  check('both moved at once: each keeps its own, and says that there is another', names() === 'Old,On y' && oy.length === 1 && !!oy[0].sid);
  await on(X); const dx = (await V.secretFor(oy[0].sid!))!; await on(Y); await open(PW); V.checkedThere(dx); await V.keepHere('me');
  check('joined, with nothing lost', (await V.join(oy[0].k, PW)) && ['Old', 'On x', 'On y'].every((n) => names().includes(n)) && (await V.others()).length === 0);
  await send(X, true); await on(X); await open(PW); check('and the other follows', ['Old', 'On x', 'On y'].every((n) => names().includes(n)) && (await V.others()).length === 0);
}

// ---------- lending: two devices with this very file, and an attacker's hand on the wire ----------
{
  const M = await import(`../src/lib/vault/lend.ts?${'second'}`) as typeof L, d = await C.newDevice(), VID = '22222222-0000-4000-8000-000000000002';
  const wire: { from: string; w: any }[] = []; let hold = (_: { from: string; w: any }): any => true, devices = new Set(['ask', 'give', 'third']);
  const go = (x: { from: string; w: any }) => (x.from === 'ask' ? M : L).hear(x.from, clone(x.w), Date.now() + shift * 0);
  const line = (me: string): L.Line => ({ self: () => me, devices: () => devices, send: async (w) => { const x = { from: me, w }; wire.push(clone(x)); const r = hold(x); if (r) setTimeout(() => go(r === true ? x : r)); } });
  L.setLine(line('ask')); M.setLine(line('give'));
  const wait = (ms = 60) => new Promise((ok) => setTimeout(ok, ms)), until = async (f: () => unknown) => { for (let i = 0; i < 100 && !f(); i++) await wait(10); return f(); };
  let shown = '';
  const start = async () => { shown = ''; const q = await L.ask([d.sid], (t) => { shown = t; }); await until(() => M.question()); return q; };
  { const q = await start(), a = M.question()!; const ok = await M.offer(a, VID, d.sid); await until(() => shown);
    const right = ok && (await M.typed(a, shown)); if (right) await M.give(a, shown, d); const got = await q.answer;
    check('lent: the same secret arrives', right && got?.sid === d.sid && hex(got.s) === hex(d.s));
    check('it is nowhere on the wire, and neither is the number', !JSON.stringify(wire).includes(b64of(d.s)) && !JSON.stringify(wire).includes(`"${shown}"`));
    check('the first message tells nothing that a number could be chosen by', JSON.stringify(Object.keys(wire[0].w.want).sort()) === '["c","n","sids"]');
    check('the question is over', !M.question() && (await throws(() => M.give(a, shown, d)))); }
  { const q = await start(), a = M.question()!; await M.offer(a, VID, d.sid); await until(() => shown); const wrong = shown === '0000' ? '0001' : '0000';
    check('a wrong number: nothing is sent, both sides end', !(await M.typed(a, wrong)) && (await q.answer) === null && !M.question() && await throws(() => M.give(a, shown, d))); }
  { // Somebody between them who swaps the keys: the two numbers differ (a chosen key is fixed before).
    const evil = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair, pub = b64of(new Uint8Array(await crypto.subtle.exportKey('raw', evil.publicKey)));
    hold = (x) => (x.w.show ? { ...x, w: { show: { ...x.w.show, pub } } } : true);
    const q = await start(), a = M.question()!;
    check('a key that was not fixed before is refused', !(await Promise.race([M.offer(a, VID, d.sid), until(() => !M.question()).then(() => false)])) && !M.question());
    q.end(); await q.answer;
    hold = (x) => (x.w.offer ? { ...x, w: { offer: { ...x.w.offer, pub } } } : true);
    const q2 = await start(), b = M.question()!; await M.offer(b, VID, d.sid); await until(() => shown);
    const r = await M.typed(b, shown); check('a swapped key on the way back: the numbers differ', shown.length === 4 && !r);
    q2.end(); await q2.answer; hold = () => true; }
  { // Another of my devices.
    const q = await start(), a = M.question()!; M.hear('third', { want: { n: b64of(crypto.getRandomValues(new Uint8Array(16))), sids: [d.sid], c: b64of(new Uint8Array(32)) } }, Date.now());
    check('one question at a time', M.question()?.n === a.n && M.question()?.device === 'ask');
    L.hear('third', { give: { n: a.n, to: 'ask', box: b64of(new Uint8Array(60)) } }, Date.now()); await wait();
    L.hear('third', { over: { n: a.n } }, Date.now()); const alive = await Promise.race([q.answer.then(() => false), wait().then(() => true)]);
    M.hear('third', { over: { n: a.n } }, Date.now()); check('an answer or an end from a device that was not asked does nothing', !!M.question() && alive);
    q.end(); await q.answer; await until(() => !M.question()); check('given up there: the question goes away here', !M.question()); }
  { const n = b64of(crypto.getRandomValues(new Uint8Array(16)));
    check('an answer that nobody asked for is not taken', L.hear('give', { offer: { n, to: 'ask', vault: VID, sid: d.sid, pub: b64of(new Uint8Array(65)), r: b64of(new Uint8Array(32)) } }, Date.now()) && L.hear('give', { give: { n, to: 'ask', box: b64of(new Uint8Array(60)) } }, Date.now()));
    const want = { want: { n, sids: [d.sid], c: b64of(new Uint8Array(32)) } };
    M.hear('ask', want, Date.now() - L.LEND_MS - L.SKEW_MS - 1); check('a question that was held back does not appear', !M.question());
    M.hear('stranger', want, Date.now()); check('nor one from a device that is not mine', !M.question());
    devices = null as any; M.hear('ask', want, Date.now()); check('nor before my devices are known', !M.question()); devices = new Set(['ask', 'give', 'third']);
    M.hear('give', want, Date.now()); check('nor from itself', !M.question()); }
  { let n = 0; for (let i = 0; i < 4; i++) { const q = await L.ask([d.sid], (t) => { shown = t; }); shown = ''; await wait(100); const a = M.question(); if (a) { n++; await M.offer(a, VID, d.sid); await until(() => shown); await M.typed(a, shown === '1234' ? '4321' : '1234'); } q.end(); await q.answer; }
    check(`after three wrong numbers it is closed for an hour (${n})`, n <= 3 && !M.question()); shift = 3_700_000; const q = await L.ask([d.sid], () => {}); await wait(100); check('and open again after it', !!M.question()); q.end(); shift = 0; }
}

// ---------- a text file ----------
{
  const K = device('k'), K2 = device('k2'); await on(K); const code = await V.create(PW, 'me');
  const body = 'KEY=värde\n'.repeat(1000) + 'x'.repeat(150_000), id = await V.save({ kind: 'file', name: 'prod.env', secret: body });
  const e = (await V.reveal(id))!, kept = JSON.stringify(await S.readState());
  check('a text file comes back as it went in, with its name and size', e.kind === 'file' && e.name === 'prod.env' && e.secret === body && V.list().find((x) => x.id === id)?.size === Buffer.byteLength(body) && !kept.includes('prod.env') && !kept.includes('KEY='));
  check('one over the limit is refused, by bytes and not by characters', await throws(() => V.save({ kind: 'file', name: 'big.txt', secret: 'x'.repeat(200_001) })) && await throws(() => V.save({ kind: 'file', name: 'wide.txt', secret: 'ä'.repeat(100_001) })) && !!(await V.save({ kind: 'file', name: 'full.txt', secret: 'x'.repeat(200_000) })));
  check('other entries keep their limit', await throws(() => V.save({ kind: 'note', name: 'n', secret: 'x'.repeat(20_001) })));
  await V.save({ id, kind: 'file', name: 'prod.env', secret: 'second' }); await V.save({ id, kind: 'file', name: 'prod.env', secret: 'third' });
  const now3 = (await V.reveal(id))!; check('a changed file keeps one earlier text, not five', now3.secret === 'third' && now3.was?.length === 1 && now3.was[0].s === 'second' && V.list().find((x) => x.id === id)?.size === 5);
  await V.save({ id, kind: 'file', name: 'prod.env', secret: body });
  await send(K2, true); await on(K2); check('it travels whole to another device', (await meet(K, PW)) === 'open' && (await V.reveal(id))?.secret === body);
  const f = V.readBackup(await (await V.backup()).text()); check('and is in the backup', f.recs.some((r) => r.id === id));
  // Full to the limit: the whole of it must still reach a device that has nothing, and fit a backup.
  const row = 'x'.repeat(199_000); let n = 0, full = false;
  for (; n < 80 && !full; n++) try { await V.save({ kind: 'file', name: `f${n}.txt`, secret: row }); } catch (e) { full = /full for text files/.test(String(e)); }
  const count = V.list().length, sealed = JSON.stringify((await S.readState())!.recs).length;
  check('text files together have a limit, and the entry that did not fit is not there', full && n > 30 && n < 60 && !V.list().some((x) => x.name === `f${n - 1}.txt`) && sealed < 13_000_000);
  check('a small entry and a smaller text of a file still fit', !!(await V.save({ kind: 'note', name: 'still', secret: 'fits' })) && !!(await V.save({ id, kind: 'file', name: 'prod.env', secret: 'short' })));
  check('a file with signs that swell is refused whole', await throws(() => V.save({ kind: 'file', name: 'odd.txt', secret: '\u0001'.repeat(200_000) })) && !V.list().some((x) => x.name === 'odd.txt'));
  const K3 = device('k3'); await send(K3, true); await on(K3);
  check('the full Vault reaches a device that had nothing', (await V.look()).coming && (await meet(K, PW)) === 'open' && V.list().length === count + 1 && (await V.reveal(V.list().find((x) => x.name === 'f0.txt')!.id))?.secret === row);
  const whole = await (await V.backup()).text(), K4 = device('k4'); await on(K4);
  check('and comes back from its backup', whole.length < 60_000_000 && (await V.restore(V.readBackup(whole), code!)) === 'placed' && (await S.readState()) !== null && Object.keys((await S.readState())!.recs).length >= count + 1);
}

// ---------- one step: the check alone, or the master password alone ----------
{
  const F = device('f'), F2 = device('f2'), C = device('c'); await on(F); const code = await V.create(PW, 'me'); await add('One', 'first-secret');
  check('after the first opening the check alone opens the Vault on that device', (await V.look()).quick && (V.lock(), !V.isOpen()) && (await V.openByFace()) === 'open' && names() === 'One' && (await V.reveal(V.list()[0].id))?.secret === 'first-secret');
  { V.lock(); const n = asked; await V.openByFace(); check('it asks the check once, and no password', asked === n + 1); }
  V.lock(); F.face = 'cancel'; check('no check, no Vault', await V.openByFace().then(() => false, (e) => e instanceof FaceCancelled) && !V.isOpen()); F.face = 'yes';
  const kept = JSON.stringify(await S.readState()); const out = JSON.stringify(await send(F2, true)), file = await (await V.backup()).text();
  check('the wrapping for the check stays on the device: not sent, not in a backup', kept.includes('"open"') && !out.includes('"open"') && !file.includes('"open"') && !out.includes('"face"') && !file.includes('"face"'));
  // A computer whose check gives no key.
  await send(C, true); await on(C); C.face = 'no key'; V.allowPlain(true);
  check('a Vault that came asks another device once', (await V.look()).coming && !(await V.look()).own && (await V.openByPassword(PW)) === 'check');
  await on(F); await V.openByFace(); const lent = (await V.secretFor((await S.readState())!.head.sid!))!; await on(C); V.checkedThere(lent);
  { const n = asked; check('then the master password opens it there, with no check', (await V.openByPassword(PW)) === 'open' && asked === n && names() === 'One' && (await V.look()).own && !(await V.look()).quick); }
  { V.lock(); const n = asked; check('and from then on the master password alone', (await V.openByPassword(PW)) === 'check' && (await V.ownHere()) && (await V.openByPassword(PW)) === 'open' && asked === n && names() === 'One'); }
  V.lock(); check('a wrong password does not open it there', (await V.ownHere()) && (await V.openByPassword(PW2)) === 'wrong' && !V.isOpen());
  const there = JSON.stringify(await S.readState()); await V.ownHere(); await V.openByPassword(PW); const sent2 = JSON.stringify(await send(F, true)), file2 = await (await V.backup()).text(), own = (await S.readState())!.own!;
  check('the device secret it keeps is not sent and not in a backup', there.includes('"own"') && !sent2.includes(own.s) && !file2.includes(own.s) && !sent2.includes('"own"') && !file2.includes('"own"'));
  await V.ownHere(); await V.openByPassword(PW);
  check('it lends the secret only while the Vault is open there', !!(await V.canLend([own.sid])) && !!(await V.secretFor(own.sid)) && (V.lock(), !(await V.canLend([own.sid])) && !(await V.secretFor(own.sid))));
  // The password was forgotten: the device with the check sets a new one.
  await on(F); const code2 = await V.changeByFace(PW2);
  check('a device that opens with its check sets a new master password', !!code2 && code2 !== code && V.isOpen() && names() === 'One' && (V.lock(), (await V.openByFace()) === 'open') && (V.lock(), (await open(PW2)) === 'open') && (V.lock(), (await open(PW)) !== 'open'));
  await send(C, true); await on(C);
  check('the computer then wants the new password, and the old one is told apart', (await V.look()).newer && (await V.ownHere()) && (await V.openByPassword(PW)) === 'old' && (await V.openByPassword(PW2)) === 'open' && names() === 'One' && (await V.look()).own);
  // The change on the computer: the phone's check alone does not follow it.
  await V.ownHere(); const code3 = await V.changePassword(PW2, PW); await send(F, true); await on(F);
  check('after a change elsewhere the check alone is not enough once', !!code3 && !(await V.look()).quick && (await V.openByFace()) === 'password' && !V.isOpen() && (await open(PW)) === 'open' && (V.lock(), (await V.look()).quick && (await V.openByFace()) === 'open'));
  // A Vault made on a computer with no check.
  const C2 = device('c2'); await on(C2); C2.face = 'no key';
  { const n = asked; const c = await V.create(PW, 'me', 'Desk', true); check('a Vault is made on a computer with the master password alone', !!c && asked === n && (await V.look()).own && (V.lock(), (await V.ownHere()) && (await V.openByPassword(PW)) === 'open')); }
  V.allowPlain(false);
  const G2 = device('g2'); await on(G2); V.checkedThere((await (async () => { await on(C2); await V.ownHere(); await V.openByPassword(PW); const d = (await V.secretFor((await S.readState())!.head.sid!))!; await send(G2, true); await on(G2); return d; })()));
  check('a device with a check that is lent the secret keeps it behind the check, not beside it', (await V.keepHere('me'), (await V.openByPassword(PW)) === 'open') && !(await S.readState())!.own && !!(await S.readState())!.face?.open);
}

// ---------- the name of a Vault ----------
{
  const L = device('l'), L2 = device('l2'); await on(L); await V.create(PW, 'me', '  Work\u202e keys\n ');
  check('a Vault has a name, cleaned of signs that are not text', (await V.look()).name === 'Work keys' && /^GateCape-Vault-Work-keys-\d{4}-\d\d-\d\d\.json$/.test((await V.backup()).name));
  await send(L2, true); await on(L2);
  check('a Vault that has come is shown by its name', (await V.look()).coming && (await V.look()).name === 'Work keys');
  check('and keeps it when it is opened there', (await meet(L, PW)) === 'open' && (await V.look()).name === 'Work keys');
  check('a new name goes to the other device, with nothing else', (await V.rename('Home')) && (await send(L)).length === 1 && (await on(L), (await V.look()).name === 'Home'));
  const st = (await S.readState())!;
  check('an older name does not come back, nor one from the future, nor an empty one', !(await S.receive(L2.name, { t: 'vault', head: st.head, recs: [], label: { n: 'Old', at: 5 } })) && !(await S.receive(L2.name, { t: 'vault', head: st.head, recs: [], label: { n: 'Soon', at: Date.now() + 2 * 86_400_000 } })) && !(await S.receive(L2.name, { t: 'vault', head: st.head, recs: [], label: { n: ' ', at: Date.now() } })) && (await V.look()).name === 'Home' && !(await V.rename('  ')));
  check('a long name is cut', (await V.rename('x'.repeat(100))) && (await V.look()).name!.length === 40);
}

// ---------- passwords and files ----------
const made = Array.from({ length: 300 }, () => makePassword({ length: 16, digits: true, signs: true }));
check('made passwords: all different, every kind of sign, no look-alikes', new Set(made).size === 300 && made.every((p) => p.length === 16 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p) && !/[lIO01]/.test(p)) && made.every((p) => strength(p) > 60));
check('weak is called weak', ['password', 'P@ssw0rd1', 'qwerty123456', 'summer2024!', 'aaaaaaaaaaaa', 'abcabcabcabc', '12345678', 'йцукен123'].every((p) => strength(p) < WEAK));
check('only the length rules a master password out; an easy one gets a warning', !!masterFault('short') && !masterFault('password') && !!masterWeak('password') && !!masterWeak('annaannaanna', ['anna']) && !masterFault('lampotte', [], false) && !!masterFault('lampott', [], false) && /without limit/.test(masterWeak('password1234', [], false) ?? '') && !masterFault('lampotte') && !masterWeak('lampotte') && !masterWeak(PW) && !masterFault(PW) && Array.from({ length: 50 }, makeMaster).every((p) => !masterFault(p)));
check('common passwords are warned of, also with a capital letter', (await Promise.all(['iloveyou', 'Sunflower', 'qwertyuiop', 'Passw0rd'].map(async (p) => !masterFault(p) && (!!masterWeak(p) || (await isCommon(p)))))).every(Boolean) && !(await isCommon(PW)) && !(await isCommon('lampotte')));
const g = fromCsv('name,url,username,password,note\r\nmail.example,https://mail.example/login,anna,"a,""b""\nc",\r\n,https://www.shop.example/,bo,pw2,"two\nlines"\r\nempty,,,,\r\n');
check('a file from Google', g.entries.length === 2 && g.left === 1 && g.entries[0].closed.secret === 'a,"b"\nc' && g.entries[1].open.name === 'shop.example' && g.entries[1].closed.note === 'two\nlines');
const bw = fromCsv('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Site,n,,0,site.example,u,p,JBSW\n');
check('a file from Bitwarden', bw.entries[0].closed.secret === 'p' && bw.entries[0].open.site === 'site.example' && bw.entries[0].closed.note.includes('JBSW'));
check('Apple and semicolons', fromCsv('Title;URL;Username;Password;Notes;OTPAuth\nA;https://a.example;u;p;;').entries.length === 1 && hostOf('javascript:alert(1)') === '');
check('a file with no passwords', await throws(() => fromCsv('a,b\n1,2')));

// ---------- the address the passkey belongs to ----------
now = device('address');
for (const [at, of] of [['gatecape.app', 'gatecape.app'], ['getcapetown.app', 'getcapetown.app'], ['capetown-app.site', 'getcapetown.app'], ['www.capetown-app.site', 'getcapetown.app']]) {
  Object.defineProperty(globalThis, 'location', { value: { hostname: at }, configurable: true });
  await makeFace('anna'); check(`at ${at} the passkey belongs to ${of}`, home === of);
}

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
