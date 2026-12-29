// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Known } from './known';
import type { Kept } from './store';

/** The project that a visitor of the public page can look around in. Every address is one that is reserved for examples. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DEV = id(1), PROD = id(2);
export const EXAMPLE: Kept = {
  gone: {}, sure: {},
  projects: [{
    id: id(9), name: 'Web shop', note: 'An example to look around in.',
    envs: [
      { id: DEV, name: 'Dev', colour: 'green', vars: [{ name: 'base', value: 'https://dev.example.com' }] },
      { id: PROD, name: 'Prod', colour: 'grey', prod: true, vars: [{ name: 'base', value: 'https://shop.example.com' }] },
    ],
    items: [
      { id: id(11), kind: 'vpn', ref: 'v-dev', name: 'Office VPN', env: DEV },
      { id: id(12), kind: 'ssh', ref: 's-dev', name: 'Dev web server', env: DEV },
      { id: id(13), kind: 'db', ref: 'd-dev', name: 'shop_dev', env: DEV },
      { id: id(14), kind: 'link', ref: 'https://dev.example.com/', name: 'The shop, dev', env: DEV },
      { id: id(21), kind: 'vpn', ref: 'v-prod', name: 'Data centre VPN', env: PROD },
      { id: id(22), kind: 'ssh', ref: 's-prod', name: 'Web server 1', env: PROD },
      { id: id(23), kind: 'ssh', ref: 's-prod2', name: 'Web server 2', env: PROD },
      { id: id(24), kind: 'db', ref: 'd-prod', name: 'shop', env: PROD },
      { id: id(25), kind: 'check', ref: 'c-prod', name: 'shop.example.com', env: PROD },
      { id: id(31), kind: 'git', ref: 'g', name: 'web-shop' },
      { id: id(32), kind: 'ssh', ref: 's-build', name: 'Development server' },
      { id: id(33), kind: 'suite', ref: 't', name: 'Shop API' },
    ],
    commands: [
      { id: id(41), name: 'Disk space is left', command: 'test "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 90', server: 's-prod', env: PROD },
      { id: id(42), name: 'Unit tests', command: 'cd shop && npm test', server: 's-build' },
    ],
  }],
  ran: { [id(42)]: { at: 0, ok: true, status: 0, ms: 41_000, out: 'Tests: 128 passed, 128 total\n' } },
};
export const EXAMPLE_KNOWN: Known = {
  vpn: [{ id: 'v-dev', name: 'Office VPN', sub: 'vpn.example.com:443' }, { id: 'v-prod', name: 'Data centre VPN', sub: 'gate.example.com:443' }],
  ssh: [
    { id: 's-dev', name: 'Dev web server', sub: 'deploy@dev-web \u00b7 through Office VPN', via: 'v-dev' },
    { id: 's-prod', name: 'Web server 1', sub: 'deploy@web-1 \u00b7 through Data centre VPN', via: 'v-prod' },
    { id: 's-prod2', name: 'Web server 2', sub: 'deploy@web-2 \u00b7 through Data centre VPN', via: 'v-prod' },
    { id: 's-build', name: 'Development server', sub: 'me@build' },
  ],
  db: [{ id: 'd-dev', name: 'shop_dev', sub: 'shop@127.0.0.1:5432/shop_dev \u00b7 through Dev web server' }, { id: 'd-prod', name: 'shop', sub: 'shop@127.0.0.1:5432/shop \u00b7 through Web server 1' }],
  suite: [{ id: 't', name: 'Shop API', sub: '6 requests' }],
  check: [{ id: 'c-prod', name: 'shop.example.com', sub: 'https://shop.example.com', level: 'ok' }],
};
