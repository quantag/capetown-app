// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Writes fixtures/state-0.9.2.json with the module as it was built on OpenMLS 0.9.2 (fixtures/module-0.9.2): what
// devices hold when they update. Three people, one of them with two devices:
//   'chat'      a 1:1 chat with some epochs behind it and a message on its way
//   'group'     a group of all four devices
//   'own'       the group of one person's own devices
//   'channel'   a larger group, as a channel is underneath
//   'pending'   a group where a1 has made a commit that the server has not confirmed yet
// and unused key packages of every device. Only needed again if the fixture has to change.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const old = new URL('module-0.9.2/', import.meta.url);
const { initSync, MlsClient } = await import(new URL('capetown_mls.js', old).href);
initSync({ module: readFileSync(fileURLToPath(new URL('capetown_mls_bg.wasm', old))) });
const b64 = (u) => Buffer.from(u).toString('base64');
const enc = new TextEncoder();

const ids = ['alice:a1', 'alice:a2', 'bob:b1', 'carol:c1'];
const [a1, a2, b1, c1] = ids.map((i) => new MlsClient(i));
const others = (g, from, list, m) => list.forEach((d) => d !== from && d.process(m));
function make(g, creator, rest) {
  creator.createGroup(g, false);
  const add = creator.addMembers(g, rest.map((d) => d.keyPackages(1, false)[0]));
  creator.mergePending(g); rest.forEach((d) => d.join(add.welcome));
}
make('chat', a1, [b1]);
b1.process(a1.encrypt('chat', enc.encode('one')));
let u = b1.selfUpdate('chat'); b1.mergePending('chat'); a1.process(u);
a1.process(b1.encrypt('chat', enc.encode('two')));
make('group', a1, [a2, b1, c1]);
u = c1.selfUpdate('group'); c1.mergePending('group'); others('group', c1, [a1, a2, b1, c1], u);
make('own', a1, [a2]);
const extra = Array.from({ length: 12 }, (_, i) => new MlsClient(`reader${i}:d`));
make('channel', a1, [b1, c1, ...extra]);
make('pending', a1, [b1]);
const pendingCommit = a1.selfUpdate('pending'); // not merged: the answer of the server is still out

const out = {
  made: 'capetown-mls on openmls 0.9.2',
  inFlight: b64(a1.encrypt('chat', enc.encode('sent before the update'))),
  pendingCommit: b64(pendingCommit),
  spare: Object.fromEntries([a1, a2, b1, c1].map((d) => [d.identity, d.keyPackages(2, false).map(b64)])),
  epochs: Object.fromEntries(['chat', 'group', 'own', 'channel', 'pending'].map((g) => [g, a1.epoch(g)])),
  secrets: Object.fromEntries(['chat', 'group', 'own', 'channel'].map((g) => [g, b64(a1.exportSecret(g, 'capetown-call', new Uint8Array(), 32))])),
  devices: [a1, a2, b1, c1].map((d) => ({ identity: d.identity, key: b64(d.signaturePublicKey), state: b64(d.exportState()) })),
};
writeFileSync(fileURLToPath(new URL('state-0.9.2.json', import.meta.url)), JSON.stringify(out));
console.log('written', JSON.stringify(out).length, 'bytes');
