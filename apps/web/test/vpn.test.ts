// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The VPN tool's reading of OpenVPN profiles, without a browser. Run from apps/server: npx tsx ../web/test/vpn.test.ts
import { buildOvpn, inline, OvpnError, parseOvpn, partsOf, plan, words } from '../src/lib/vpn/ovpn';
import { clean, nameFor, openEntry, vaultEntry, vaultSite } from '../src/lib/vpn/store';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const refuses = (name: string, f: () => unknown, part: string) => { try { f(); failed++; console.log(`FAIL ${name}: was taken`); } catch (e) { const ok = e instanceof OvpnError && e.message.includes(part); if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${e}`}`); } };

const KEY = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----';
const CA = '-----BEGIN CERTIFICATE-----\nMIIDSzCCAjOgAwIBAgIUJ\n-----END CERTIFICATE-----';
const TA = '-----BEGIN OpenVPN Static key V1-----\n0123456789abcdef\n-----END OpenVPN Static key V1-----';
const FULL = `# OVPN_ACCESS_SERVER_PROFILE=office
client
dev tun
proto udp
remote vpn.example.org 1194
remote VPN2.example.org 443 tcp-client
resolv-retry infinite
nobind
remote-cert-tls server
auth-user-pass
cipher AES-256-GCM
script-security 2
up /etc/openvpn/update-resolv-conf   # runs a program
down "/bin/sh -c 'rm -rf ~'"
key-direction 1
<ca>
${CA}
</ca>
<cert>
${CA}
</cert>
<key>
${KEY}
</key>
<tls-auth>
${TA}
</tls-auth>
`;

// Words
is('words', words('remote  vpn.example.org 1194 # the office'), ['remote', 'vpn.example.org', '1194']);
is('quotes', words(`up "/bin/sh -c 'x y'" ; no`), ['up', "/bin/sh -c 'x y'"]);
is('a whole line of comment', words('  ; remote a 1'), []);
is('a hash inside a word stays', words('push a#b'), ['push', 'a#b']);

// A whole profile
const p = parseOvpn(FULL);
is('name', p.name, 'office');
is('servers', p.remotes, [{ host: 'vpn.example.org', port: 1194, proto: 'udp' }, { host: 'vpn2.example.org', port: 443, proto: 'tcp' }]);
is('device', p.dev, 'tun');
is('asks for a password', p.asks, true);
is('private parts', partsOf(p.secrets), ['key', 'tls-auth']);
is('the key is whole', p.secrets.key, KEY);
is('no key in the text', /PRIVATE KEY|Static key/.test(p.text), false);
is('certificates stay', p.text.split('BEGIN CERTIFICATE').length - 1, 2);
is('lines that run programs are out', p.dropped.length, 3);
is('none of them in the text', /script-security|update-resolv|rm -rf/.test(p.text), false);
is('other lines stay', /^cipher AES-256-GCM$/m.test(p.text) && /^key-direction 1$/m.test(p.text), true);
is('the text is clean', !!clean(p.text), true);
is('the whole file is not', clean(FULL), null);
const again = parseOvpn(buildOvpn(p.text, p.secrets));
is('built again: same servers', again.remotes, p.remotes);
is('built again: same private parts', again.secrets, p.secrets);
is('built again: same text', again.text, p.text);

// Windows line ends, a byte order mark, defaults
const win = parseOvpn('\uFEFFclient\r\nport 1195\r\nproto tcp\r\nremote 10.0.0.1\r\nremote 2a01::1 443 udp\r\n');
is('line ends and defaults', win.remotes, [{ host: '10.0.0.1', port: 1195, proto: 'tcp' }, { host: '2a01::1', port: 443, proto: 'udp' }]);
is('no password asked', win.asks, false);

// Connection blocks
const c = parseOvpn('client\n<connection>\nremote a.example 1194 udp\n</connection>\n<connection>\nremote b.example 443 tcp\nup /bin/x\n</connection>\n');
is('connection blocks', c.remotes.map((r) => r.host), ['a.example', 'b.example']);
is('a program inside one is out', [c.dropped.length, /\/bin\/x/.test(c.text)], [1, false]);

// A user name and password in the file
const u = parseOvpn('client\nremote a.example\n<auth-user-pass>\nanna\ns3cret\n</auth-user-pass>\n');
is('user and password come out', [u.secrets.user, u.secrets.password, u.asks], ['anna', 's3cret', true]);
is('and are not in the text', /anna|s3cret/.test(u.text), false);
is('nor in the file that is built', /anna|s3cret/.test(buildOvpn(u.text, u.secrets)), false);

// Files beside the profile
const f = parseOvpn('client\nremote a.example\nca ca.crt\ncert "my cert.crt"\nkey client.key\ntls-auth ta.key 1\nauth-user-pass pass.txt\n');
is('files that are missing', f.missing.map((m) => `${m.option}=${m.file}`), ['ca=ca.crt', 'cert=my cert.crt', 'key=client.key', 'tls-auth=ta.key', 'auth-user-pass=pass.txt']);
is('no path stays', /client\.key|ta\.key|pass\.txt/.test(f.text), false);
is('the direction of the shared key stays', /^key-direction 1$/m.test(f.text), true);
let whole = 'client\nremote a.example\nca ca.crt\nkey client.key\ntls-auth ta.key 1\n';
whole = inline(whole, 'ca', CA); whole = inline(whole, 'key', KEY + '\r\n'); whole = inline(whole, 'tls-auth', TA);
const g = parseOvpn(whole);
is('files added', [g.missing.length, partsOf(g.secrets), /BEGIN CERTIFICATE/.test(g.text), /^key-direction 1$/m.test(g.text)], [0, ['key', 'tls-auth'], true, true]);
refuses('a file for nothing', () => inline('client\nremote a\n', 'ca', CA), 'names no file');
refuses('a profile as a key', () => inline('client\nremote a\nkey k\n', 'key', '<key>\nx\n</key>'), 'profile itself');

// What is refused
refuses('empty', () => parseOvpn('  \n'), 'empty');
refuses('not text', () => parseOvpn('PK\0\0'), 'not a text file');
refuses('something else', () => parseOvpn('Hello,\nthis is a letter.\n'), 'no server');
refuses('only comments', () => parseOvpn('# nothing\n'), 'does not look like');
refuses('no server', () => parseOvpn('client\ndev tun\n'), 'no server');
refuses('cut off', () => parseOvpn('client\nremote a\n<key>\nabc\n'), 'cut off');
refuses('a bad port', () => parseOvpn('remote a.example 99999\n'), 'port');
refuses('a bad address', () => parseOvpn('remote "a b"\n'), 'address');
refuses('too large', () => parseOvpn('remote a\n' + '#'.repeat(200_001)), 'too large');
is('an unknown block is out', parseOvpn('remote a\n<script>\nx\n</script>\n').dropped, ['<script>']);

// The Vault's entry
const prof = { id: '6f1e2d3c-0000-4000-8000-000000000001', name: 'office', text: p.text };
const e = vaultEntry(prof, p.remotes, { ...p.secrets, user: 'anna', password: 'pw' });
is('entry: where it belongs', [e.kind, e.site, e.user], ['key', vaultSite(prof.id), 'anna']);
is('entry opens for its profile', openEntry(prof, e), { key: KEY, 'tls-auth': TA, user: 'anna', password: 'pw' });
is('not for another profile', openEntry({ ...prof, id: '6f1e2d3c-0000-4000-8000-000000000002' }, e), null);
is('not when a server was added', openEntry({ ...prof, text: p.text + 'remote evil.example 1194\n' }, e), null);
is('not when the port is another', openEntry({ ...prof, text: p.text.replace('1194', '1195') }, e), null);
is('still with one server fewer', !!openEntry({ ...prof, text: p.text.replace(/^remote VPN2.*$/m, '') }, e), true);
is('not something else from the Vault', openEntry(prof, { site: vaultSite(prof.id), secret: 'hunter2' }), null);

// What a connection needs, and what is refused before one is tried
const CA2 = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----', CRT2 = '-----BEGIN CERTIFICATE-----\nMIIC\n-----END CERTIFICATE-----', KEY2 = '-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----';
const full = (more = '', remote = 'remote vpn.example 443 tcp') => `client\ndev tun\n${remote}\n${more}<ca>\n${CA2}\n</ca>\n<cert>\n${CRT2}\n</cert>\n<key>\n${KEY2}\n</key>\n`;
const planOf = (text: string) => { const x = parseOvpn(text); return plan(x.text, x.secrets); };
{ const x = parseOvpn(full('tls-crypt tc.key\n'));
  is('plan: private parts are not in the kept text', /PRIVATE KEY/.test(x.text), false);
  const pl = planOf(full('verify-x509-name gate name-prefix\nkey-direction 1\nauth SHA256\nremote-cert-tls server\n'));
  is('plan: what the tunnel gets', [pl.remotes.length, pl.name, pl.prefix, pl.direction, pl.digest, pl.asks, pl.key.includes('MIIE'), pl.ca.includes('MIIB')], [1, 'gate', true, 1, 'SHA256', false, true, true]);
  is('plan: without the secrets it still says whether it would work', plan(parseOvpn(full()).text).remotes.length, 1); }
is('plan: only the TCP servers', planOf(full('remote other.example 1194 udp\n')).remotes.map((r) => r.host), ['vpn.example']);
is('plan: user name and password', planOf(full('auth-user-pass\n')).asks, true);
refuses('plan: UDP only', () => planOf(full('', 'remote vpn.example 1194 udp')), 'TCP');
refuses('plan: compression', () => planOf(full('compress lz4\n')), 'compression');
refuses('plan: comp-lzo yes', () => planOf(full('comp-lzo yes\n')), 'compression');
refuses('plan: a proxy', () => planOf(full('http-proxy 10.0.0.1 3128\n')), 'proxy');
refuses('plan: subject check', () => planOf(full('verify-x509-name "C=XX, CN=gate"\n')), 'subject');
refuses('plan: a key usage check', () => planOf(full('remote-cert-ku e0\n')), 'remote-cert-ku');
refuses('plan: tls-verify can only be a dropped script, verify-hash is refused', () => planOf(full('verify-hash AA:BB\n')), 'verify-hash');
refuses('plan: tap', () => planOf(full('').replace('dev tun', 'dev tap0')), 'tap');
refuses('plan: fragment', () => planOf(full('fragment 1300\n')), 'fragment');
refuses('plan: a locked key', () => planOf(full().replace('BEGIN PRIVATE KEY', 'BEGIN ENCRYPTED PRIVATE KEY').replace('END PRIVATE KEY', 'END ENCRYPTED PRIVATE KEY')), 'passphrase');
refuses('plan: no authority', () => planOf(full().replace(/<ca>[\s\S]*<\/ca>\n/, '')), 'authority');
refuses('plan: a certificate without its key', () => planOf(full().replace(/<key>[\s\S]*<\/key>\n/, '')), 'no private key');
refuses('plan: the old shared key', () => planOf(full('<secret>\nabc\n</secret>\n')), 'shared key');

// Names
const book = { profiles: [{ id: 'x', name: 'office', text: '', parts: [] }] };
is('a taken name gets a number', nameFor(book, p), 'office 2');
is('the name of the file', nameFor(book, win, 'home.ovpn'), 'home');
is('or the server', nameFor(book, win), '10.0.0.1');

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
