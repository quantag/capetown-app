// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Device certificate chains: run with  apps/server/node_modules/.bin/tsx apps/web/test/chain.test.ts
import { CHAIN_MAX_DEPTH, chainCertMessage, deviceCertMessage, makeChainCert, verifyDeviceChain } from '../src/lib/identity';

let ok = true;
const check = (name: string, v: boolean) => { console.log(`${name}: ${v}`); if (!v) ok = false; };
const U = 'user-1';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function keypair() {
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return { priv: kp.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)) };
}
const sign = async (priv: CryptoKey, msg: Uint8Array) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, priv, msg as BufferSource));

const idk = await keypair();
const first = await keypair();
const firstCert = await sign(idk.priv, deviceCertMessage(U, first.pub));
check('v1 certificate verifies', await verifyDeviceChain(idk.pub as any, U, first.pub, firstCert as any));

// A chain of devices, each approved by the one before.
let prev = { id: uuid(0), key: first, cert: firstCert as Uint8Array };
const chain: (typeof prev)[] = [prev];
for (let i = 1; i <= CHAIN_MAX_DEPTH + 1; i++) {
  const k = await keypair();
  const cert = makeChainCert(prev.id, prev.key.pub, prev.cert, await sign(prev.key.priv, chainCertMessage(U, k.pub, prev.id)));
  prev = { id: uuid(i), key: k, cert };
  chain.push(prev);
}
const v = (d: (typeof prev), user = U, root = idk.pub) => verifyDeviceChain(root as any, user, d.key.pub, d.cert as any);
check('device approved by the first device verifies', await v(chain[1]));
check('device approved by that device verifies', await v(chain[2]));
check('wrong user is refused', !(await v(chain[1], 'user-2')));
check('another identity key is refused', !(await v(chain[1], U, (await keypair()).pub)));
const deepest = chain.findIndex((d, i) => i > 0 && d.cert.length <= 4096 && false);
let lastOk = 0;
for (let i = 1; i < chain.length; i++) if (await v(chain[i])) lastOk = i;
check(`chains are cut off (longest accepted: ${lastOk} links, cap ${CHAIN_MAX_DEPTH})`, lastOk >= 2 && lastOk <= CHAIN_MAX_DEPTH && deepest === -1);

// Forgeries.
const mallory = await keypair();
const target = await keypair();
const foreign = makeChainCert(uuid(0), mallory.pub, firstCert, await sign(mallory.priv, chainCertMessage(U, target.pub, uuid(0))));
check('approver key that the identity key never certified is refused', !(await verifyDeviceChain(idk.pub as any, U, target.pub, foreign as any)));
const selfCert = makeChainCert(uuid(0), target.pub, firstCert, await sign(target.priv, chainCertMessage(U, target.pub, uuid(0))));
check('a device vouching for itself is refused', !(await verifyDeviceChain(idk.pub as any, U, target.pub, selfCert as any)));
const otherId = makeChainCert(uuid(5), first.pub, firstCert, await sign(first.priv, chainCertMessage(U, target.pub, uuid(0))));
check('approver id is part of what is signed', !(await verifyDeviceChain(idk.pub as any, U, target.pub, otherId as any)));
const moved = makeChainCert(uuid(0), first.pub, firstCert, await sign(first.priv, chainCertMessage(U, mallory.pub, uuid(0))));
check('a certificate does not work for another device key', !(await verifyDeviceChain(idk.pub as any, U, target.pub, moved as any)));
check('garbage is refused', !(await verifyDeviceChain(idk.pub as any, U, target.pub, new TextEncoder().encode('{"v":2}') as any)));
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
