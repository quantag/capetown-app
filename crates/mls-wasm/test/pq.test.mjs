// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Tests the MLS module with the classical and the hybrid post-quantum suite, without a browser.
// Run after `pnpm build:mls`:  node crates/mls-wasm/test/pq.test.mjs [--sizes]
// --sizes also prints message sizes and timings of both suites side by side.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = new URL('../../../apps/web/src/mls/pkg/', import.meta.url);
const { initSync, MlsClient } = await import(new URL('capetown_mls.js', pkg).href);
initSync({ module: readFileSync(fileURLToPath(new URL('capetown_mls_bg.wasm', pkg))) });

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const throws = (f) => { try { f(); return false; } catch { return true; } };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const enc = new TextEncoder();
const dec = new TextDecoder();
const dev = (n) => new MlsClient(`user${n}:dev${n}`);

function scenario(pq) {
  const tag = pq ? 'post-quantum' : 'classical';
  const [a, b, c] = [dev(1), dev(2), dev(3)];
  a.createGroup('g', pq);
  check(`${tag}: group reports its suite`, a.isPq('g') === pq);

  const kpB = b.keyPackages(1, pq)[0];
  const info = a.inspectKeyPackage(kpB);
  check(`${tag}: key package is inspected (identity, suite)`, info.identity === 'user2:dev2' && info.pq === pq && same(info.signatureKey, b.signaturePublicKey));

  const add = a.addMembers('g', [kpB, c.keyPackages(1, pq)[0]]);
  a.mergePending('g');
  check(`${tag}: both join from the Welcome`, b.join(add.welcome) === 'g' && c.join(add.welcome) === 'g' && b.isPq('g') === pq);

  const m = a.encrypt('g', enc.encode('hello'));
  check(`${tag}: message decrypts`, dec.decode(b.process(m).data) === 'hello' && dec.decode(c.process(m).data) === 'hello');

  const x = (d) => d.exportSecret('g', 'capetown-call', enc.encode('call'), 32);
  check(`${tag}: all members export the same call key`, same(x(a), x(b)) && same(x(a), x(c)));

  const up = b.selfUpdate('g');
  b.mergePending('g');
  check(`${tag}: key update is applied`, a.process(up).kind === 'commit' && c.process(up).kind === 'commit' && same(x(a), x(b)) && same(x(a), x(c)));

  const before = x(a);
  const rm = a.removeMembers('g', ['user3:dev3']);
  a.mergePending('g');
  check(`${tag}: removed member is out and the key changed`, b.process(rm).removed === false && c.process(rm).removed === true && same(x(a), x(b)) && !same(x(a), before));

  const m2 = b.encrypt('g', enc.encode('after'));
  check(`${tag}: removed member cannot read on`, dec.decode(a.process(m2).data) === 'after' && throws(() => c.process(m2)));

  const restored = MlsClient.restore(a.exportState(), 'user1:dev1', a.signaturePublicKey);
  const m3 = b.encrypt('g', enc.encode('reloaded'));
  check(`${tag}: state survives export and restore`, restored.isPq('g') === pq && dec.decode(restored.process(m3).data) === 'reloaded');
}

scenario(false);
scenario(true);

// A group's suite is fixed: key packages of the other suite are refused, so a member cannot be added "downgraded".
{
  const [a, b] = [dev(1), dev(2)];
  a.createGroup('pq', true);
  a.createGroup('cl', false);
  check('post-quantum group refuses a classical key package', throws(() => a.addMembers('pq', [b.keyPackages(1, false)[0]])));
  check('classical group refuses a post-quantum key package', throws(() => a.addMembers('cl', [b.keyPackages(1, true)[0]])));
}

// One device holds classical and post-quantum groups side by side, in one stored state (a chat that moved keeps its old group for a while).
{
  const [a, b] = [dev(1), dev(2)];
  a.createGroup('conv', false);
  const w1 = a.addMembers('conv', b.keyPackages(1)).welcome;
  a.mergePending('conv');
  b.join(w1);
  a.createGroup('conv~2', true);
  const w2 = a.addMembers('conv~2', b.keyPackages(1, true)).welcome;
  a.mergePending('conv~2');
  check('old and new group of one chat live side by side', b.join(w2) === 'conv~2' && !b.isPq('conv') && b.isPq('conv~2'));
  const b2 = MlsClient.restore(b.exportState(), 'user2:dev2', b.signaturePublicKey);
  const late = a.encrypt('conv', enc.encode('late, old group'));
  const fresh = a.encrypt('conv~2', enc.encode('new group'));
  check('a late message for the old group still decrypts', dec.decode(b2.process(late).data) === 'late, old group' && MlsClient.groupIdOf(late) === 'conv');
  check('messages for the new group decrypt', dec.decode(b2.process(fresh).data) === 'new group' && MlsClient.groupIdOf(fresh) === 'conv~2');
  b2.deleteGroup('conv');
  check('the old group can be dropped without touching the new one', !b2.hasGroup('conv') && b2.hasGroup('conv~2'));
}

// An old group is read-only: messages are read (with the sender's key, to check it against the chat's current
// group), commits and proposals are not applied.
{
  const [a, b, c] = [dev(1), dev(2), dev(3)];
  a.createGroup('old');
  const w = a.addMembers('old', b.keyPackages(1)).welcome;
  a.mergePending('old');
  b.join(w);
  const m = b.encrypt('old', enc.encode('late'));
  const r = a.processApplicationOnly(m);
  check('old group: a message is read with its sender and key', r.kind === 'application' && dec.decode(r.data) === 'late' && r.sender === 'user2:dev2' && same(r.signatureKey, b.signaturePublicKey));
  const add = b.addMembers('old', c.keyPackages(1)).commit;
  b.mergePending('old');
  const epoch = a.epoch('old');
  check('old group: a commit is not applied', a.processApplicationOnly(add).kind === 'ignored' && a.epoch('old') === epoch && a.members('old').length === 2);
}

// State written before this change (classical only) has the same format: a classical-only export restores unchanged.
{
  const a = dev(1);
  a.createGroup('g');
  a.keyPackages(2);
  const r = MlsClient.restore(a.exportState(), 'user1:dev1', a.signaturePublicKey);
  check('calls without the new argument stay classical', !r.isPq('g') && r.inspectKeyPackage(a.keyPackages(1)[0]).pq === false);
}

if (process.argv.includes('--sizes')) {
  const time = (f, n = 20) => { const t = performance.now(); for (let i = 0; i < n; i++) f(i); return (performance.now() - t) / n; };
  const rows = [];
  for (const pq of [false, true]) {
    const a = dev(1);
    const others = Array.from({ length: 9 }, (_, i) => dev(i + 2));
    const r = { suite: pq ? 'X-Wing hybrid' : 'X25519 (today)' };
    r.keyPackageBytes = a.keyPackages(1, pq)[0].length;
    r.keyPackageMs = time(() => a.keyPackages(1, pq));
    // 1:1 chat with two devices each = 4 devices; and a 10-device group.
    for (const n of [2, 4, 10]) {
      const id = `g${n}`;
      a.createGroup(id, pq);
      const kps = others.slice(0, n - 1).map((o) => o.keyPackages(1, pq)[0]);
      const t0 = performance.now();
      const add = a.addMembers(id, kps);
      r[`add${n}Ms`] = performance.now() - t0;
      a.mergePending(id);
      r[`welcome${n}Bytes`] = add.welcome.length;
      r[`addCommit${n}Bytes`] = add.commit.length;
      const t1 = performance.now();
      for (const o of others.slice(0, n - 1)) o.join(add.welcome);
      r[`join${n}Ms`] = (performance.now() - t1) / (n - 1);
      const t2 = performance.now();
      const up = a.selfUpdate(id);
      r[`update${n}Ms`] = performance.now() - t2;
      a.mergePending(id);
      r[`updateCommit${n}Bytes`] = up.length;
      const t3 = performance.now();
      others[0].process(up);
      r[`processUpdate${n}Ms`] = performance.now() - t3;
      for (const o of others.slice(1, n - 1)) o.process(up);
    }
    const text = enc.encode('x'.repeat(256));
    r.message256Bytes = a.encrypt('g10', text).length;
    r.encryptMs = time(() => a.encrypt('g10', text), 100);
    const msgs = Array.from({ length: 100 }, () => a.encrypt('g10', text));
    r.decryptMs = time((i) => others[0].process(msgs[i]), 100);
    r.stateBytes = a.exportState().length;
    rows.push(r);
  }
  const fmt = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : v);
  for (const k of Object.keys(rows[0])) console.log(k.padEnd(22), fmt(rows[0][k]).padStart(16), fmt(rows[1][k]).padStart(16));
}

console.log(failed ? `${failed} check(s) failed` : 'All checks passed.');
process.exit(failed ? 1 : 0);
