// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// An update of OpenMLS must not cost anyone their chats: devices keep their MLS state in the browser, and the
// new module has to read what the old one wrote. fixtures/state-0.9.2.json holds four test devices as the
// module built on OpenMLS 0.9.2 stored them (see fixtures/make-state.mjs for what is in it).
// There is no way back: state saved by the new module is not expected to open in the old one.
// Run after `pnpm build:mls`:  node crates/mls-wasm/test/upgrade.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = new URL('../../../apps/web/src/mls/pkg/', import.meta.url);
const { initSync, MlsClient } = await import(new URL('capetown_mls.js', pkg).href);
initSync({ module: readFileSync(fileURLToPath(new URL('capetown_mls_bg.wasm', pkg))) });

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const un = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const enc = new TextEncoder(), dec = new TextDecoder();
const text = (r) => dec.decode(r.data);
const secret = (d, g) => d.exportSecret(g, 'capetown-call', new Uint8Array(), 32);

const fx = JSON.parse(readFileSync(fileURLToPath(new URL('fixtures/state-0.9.2.json', import.meta.url)), 'utf8'));
const open = (i) => MlsClient.restore(un(fx.devices[i].state), fx.devices[i].identity, un(fx.devices[i].key));
let [a1, a2, b1, c1] = fx.devices.map((_, i) => open(i));
const groups = Object.keys(fx.epochs);

check('old state opens with every group at its epoch', groups.every((g) => a1.hasGroup(g) && a1.epoch(g) === fx.epochs[g]));
check('the groups are still classical', groups.every((g) => a1.isPq(g) === false));
check('members are the same', a1.members('chat').length === 2 && a1.members('group').length === 4 && a1.members('own').length === 2 && a1.members('channel').length === 15);
check('the call secret of each group is unchanged', Object.keys(fx.secrets).every((g) => same(secret(a1, g), un(fx.secrets[g]))));
check('a message sent before the update is read after it', text(b1.process(un(fx.inFlight))) === 'sent before the update');
check('new messages go both ways', text(b1.process(a1.encrypt('chat', enc.encode('after')))) === 'after' && text(a1.process(b1.encrypt('chat', enc.encode('back')))) === 'back');

// The group, with a second device of the same person, and the group of own devices.
const m = c1.encrypt('group', enc.encode('to all'));
check('the group of four devices goes on', [a1, a2, b1].every((d) => text(d.process(m)) === 'to all'));
check('the own-devices group goes on', text(a2.process(a1.encrypt('own', enc.encode('sync')))) === 'sync');
check('the channel goes on', text(c1.process(a1.encrypt('channel', enc.encode('post')))) === 'post');

// A commit that was waiting for the server's answer when the app was updated: confirmed, it is merged.
a1.mergePending('pending'); b1.process(un(fx.pendingCommit));
check('a commit made before the update is confirmed after it', a1.epoch('pending') === fx.epochs.pending + 1 && same(secret(a1, 'pending'), secret(b1, 'pending')));
// ...and refused, it is dropped (a second copy of the same stored device).
const again = open(0); again.clearPending('pending');
check('or dropped, and the group stays usable', again.epoch('pending') === fx.epochs.pending && again.encrypt('pending', enc.encode('x')).length > 0);

// Key packages published before the update still bring their devices into groups.
const add = a1.addMembers('chat', [un(fx.spare['carol:c1'][0])]); a1.mergePending('chat');
b1.process(add.commit); c1.join(add.welcome);
check('a device joins with a key package published before the update', c1.hasGroup('chat') && a1.members('chat').length === 3 && c1.epoch('chat') === a1.epoch('chat'));
check('and reads and writes there', text(c1.process(b1.encrypt('chat', enc.encode('hello c')))) === 'hello c' && text(a1.process(c1.encrypt('chat', enc.encode('from c')))) === 'from c');
const rm = a1.removeMembers('chat', ['carol:c1']); a1.mergePending('chat'); b1.process(rm);
check('removal works on the old group', c1.process(rm).removed === true && a1.members('chat').length === 2);

// The state written now opens again, and the groups go on.
a1 = MlsClient.restore(a1.exportState(), fx.devices[0].identity, un(fx.devices[0].key));
check('state saved after the update opens again', text(b1.process(a1.encrypt('chat', enc.encode('again')))) === 'again');
const upd = b1.selfUpdate('chat'); b1.mergePending('chat'); a1.process(upd);
check('key update after the update', text(a1.process(b1.encrypt('chat', enc.encode('fresh keys')))) === 'fresh keys');

// The same devices can start a post-quantum group next to the old one.
a1.createGroup('chat~pq', true);
const addPq = a1.addMembers('chat~pq', [b1.keyPackages(1, true)[0]]); a1.mergePending('chat~pq'); b1.join(addPq.welcome);
check('a post-quantum group next to the old one', b1.isPq('chat~pq') && text(b1.process(a1.encrypt('chat~pq', enc.encode('pq')))) === 'pq');

console.log(failed ? `${failed} checks FAILED` : 'All checks passed.');
process.exit(failed ? 1 : 0);
