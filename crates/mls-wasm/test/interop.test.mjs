// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// An installed app can run the previous build for days, so devices on the old and on the new OpenMLS share
// groups. This runs the module built on OpenMLS 0.9.2 (fixtures/module-0.9.2) against the current one, on the
// classical suite: key packages, Welcomes, commits and messages in both directions.
// Run after `pnpm build:mls`:  node crates/mls-wasm/test/interop.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

async function load(dir) {
  const m = await import(new URL('capetown_mls.js', dir).href);
  m.initSync({ module: readFileSync(fileURLToPath(new URL('capetown_mls_bg.wasm', dir))) });
  return m.MlsClient;
}
const Old = await load(new URL('fixtures/module-0.9.2/', import.meta.url));
const New = await load(new URL('../../../apps/web/src/mls/pkg/', import.meta.url));

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const tryIt = (f) => { try { return f(); } catch (e) { console.log('     ', String(e.message ?? e)); return false; } };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const enc = new TextEncoder(), dec = new TextDecoder();
const reads = (d, m, t) => dec.decode(d.process(m).data) === t;
const secret = (d, g) => d.exportSecret(g, 'capetown-call', new Uint8Array(), 32);

function scenario(tag, Creator, Joiner, Third) {
  const a = new Creator('alice:a'), b = new Joiner('bob:b'), c = new Third('carol:c');
  const g = `g-${tag}`;
  check(`${tag}: the creator reads the other's key package`, tryIt(() => a.inspectKeyPackage(b.keyPackages(1, false)[0]).identity === 'bob:b'));
  check(`${tag}: Welcome made by one, joined by the other`, tryIt(() => {
    a.createGroup(g, false);
    const add = a.addMembers(g, [b.keyPackages(1, false)[0]]); a.mergePending(g);
    return b.join(add.welcome) === g && a.epoch(g) === b.epoch(g) && same(secret(a, g), secret(b, g)) && same(a.epochAuthenticator(g), b.epochAuthenticator(g));
  }));
  check(`${tag}: messages both ways`, tryIt(() => reads(b, a.encrypt(g, enc.encode('hi')), 'hi') && reads(a, b.encrypt(g, enc.encode('ho')), 'ho')));
  check(`${tag}: key update by the creator, processed by the other`, tryIt(() => {
    const u = a.selfUpdate(g); a.mergePending(g);
    return b.process(u).kind === 'commit' && same(secret(a, g), secret(b, g)) && reads(b, a.encrypt(g, enc.encode('1')), '1');
  }));
  check(`${tag}: key update by the joiner, processed by the creator`, tryIt(() => {
    const u = b.selfUpdate(g); b.mergePending(g);
    return a.process(u).kind === 'commit' && same(secret(a, g), secret(b, g)) && reads(a, b.encrypt(g, enc.encode('2')), '2');
  }));
  check(`${tag}: the joiner adds a third device, all three agree`, tryIt(() => {
    const add = b.addMembers(g, [c.keyPackages(1, false)[0]]); b.mergePending(g);
    a.process(add.commit); c.join(add.welcome);
    return same(secret(a, g), secret(c, g)) && same(secret(b, g), secret(c, g)) && a.members(g).length === 3
      && reads(a, c.encrypt(g, enc.encode('3')), '3') && reads(c, a.encrypt(g, enc.encode('4')), '4');
  }));
  check(`${tag}: removal made by one, applied by the others`, tryIt(() => {
    const rm = a.removeMembers(g, ['carol:c']); a.mergePending(g);
    return b.process(rm).removed === false && c.process(rm).removed === true && same(secret(a, g), secret(b, g)) && reads(b, a.encrypt(g, enc.encode('5')), '5');
  }));
  check(`${tag}: state export and restore in the middle`, tryIt(() => {
    const b2 = Joiner.restore(b.exportState(), 'bob:b', b.signaturePublicKey);
    return reads(b2, a.encrypt(g, enc.encode('6')), '6') && reads(a, b2.encrypt(g, enc.encode('7')), '7');
  }));
}
scenario('old creates, new joins', Old, New, Old);
scenario('new creates, old joins', New, Old, New);
scenario('new creates, old joins, old third', New, Old, Old);

// An old device meets what only the new world has: it must refuse it cleanly and stay usable.
const o = new Old('old:o'), n = new New('new:n');
check('an old device does not accept a post-quantum key package of the new form', (() => { try { return o.inspectKeyPackage(n.keyPackages(1, true)[0]).pq !== true; } catch { return true; } })());

console.log(failed ? `${failed} checks FAILED` : 'All checks passed.');
process.exit(failed ? 1 : 0);
