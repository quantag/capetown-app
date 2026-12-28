// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Monitor's reading of a check and of a server's answer, without a browser. Run from apps/server: npx tsx ../web/test/monitor.test.ts
import { registerHooks } from 'node:module';
import { COMMAND, bytes, diskLevel, findings, parse, since, worst } from '../src/lib/monitor/inside';

// check.ts and store.ts lead to the app's storage and its address; none of that is used here.
registerHooks({ resolve: (spec, ctx, next) => (/\/(api|storage)$/.test(spec) ? { url: 'data:text/javascript,export const api=0,ApiError=class{},secureGet=0,secureSet=0', shortCircuit: true } : next(spec, ctx)) });
const { judge } = await import('../src/lib/monitor/check');
const { webAddress, shareUp, wantOf } = await import('../src/lib/monitor/store');

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };

// ---------- a web address ----------
is('a name becomes https', webAddress('example.org'), 'https://example.org/');
is('a page and a port are kept', webAddress(' http://example.org:8080/health?x=1#top '), 'http://example.org:8080/health?x=1');
is('what is no web address', ['ftp://example.org', 'https://user:pw\x40example.org', 'two words', '', 'justaword', 'javascript:alert(1)'].map(webAddress), [null, null, null, null, null, null]);

// ---------- what a check means ----------
const NOW = Date.parse('2026-12-27T12:00:00Z'), T = NOW / 1000, day = 86400;
const j = (r: any) => { const m = judge(r, NOW); return [m.level, m.note ?? '', m.days ?? null]; };
is('a site that answers', j({ up: true, ms: 120, status: 200, cert: { until: T + 60 * day + 100, ok: true } }), ['ok', '', 60]);
is('a redirect and a sign-in page are the site working', [j({ up: true, status: 301 })[0], j({ up: true, status: 401 })[0], j({ up: true, status: 403 })[0]], ['ok', 'ok', 'ok']);
is('an error page', j({ up: true, ms: 80, status: 503 }), ['bad', 'It answers with an error: 503 (Service unavailable).', null]);
is('an unknown error', j({ up: true, status: 418 })[1], 'It answers with an error: 418.');
is('a certificate that ends soon', j({ up: true, status: 200, cert: { until: T + 5 * day + 100, ok: true } }), ['warn', 'The certificate ends in 5 days.', 5]);
is('one day', j({ up: true, status: 200, cert: { until: T + day + 100, ok: true } })[1], 'The certificate ends in 1 day.');
is('an expired certificate', j({ up: true, status: 200, cert: { until: T - 3 * day, ok: false, why: 'CERT_HAS_EXPIRED' } }), ['bad', 'The certificate has expired.', -3]);
is('a certificate for another name', j({ up: true, status: 200, cert: { until: T + 90 * day, ok: false, why: 'ERR_TLS_CERT_ALTNAME_INVALID' } })[1], 'The certificate is for another name.');
is('the error counts before the certificate', j({ up: true, status: 500, cert: { until: T + 2 * day, ok: true } })[1], 'It answers with an error: 500 (Server error).');
is('slow', j({ up: true, ms: 6400, status: 200 }), ['warn', 'It answers slowly: 6.4 s.', null]);
is('no answer', j({ up: false, why: 'timeout' }), ['bad', 'No answer within 10 seconds.', null]);
is('a word the app does not know', j({ up: false, why: '<b>x' })[1], 'It cannot be reached.');
const ja = (r: any, want: any) => { const m = judge(r, NOW, want); return [m.level, m.note ?? '']; };
is('an API is well with any 2xx', [ja({ up: true, status: 200, ms: 20 }, {}), ja({ up: true, status: 204 }, {})], [['ok', ''], ['ok', '']]);
is('and not with a sign-in page or a redirect', [ja({ up: true, status: 401 }, {})[0], ja({ up: true, status: 302 }, {})[0], ja({ up: true, status: 200 }, { status: 204 })], ['bad', 'bad', ['bad', 'It answers with 200, not with 204.']]);
is('an API whose answer is another one', [ja({ up: true, status: 200, match: false, miss: 'value' }, { path: 'status', equals: 'UP' }), ja({ up: true, status: 200, match: false, miss: 'field' }, { path: 'a.b', equals: '' }), ja({ up: true, status: 200, match: false, miss: 'not-json' }, { path: 'a', equals: '' }), ja({ up: true, status: 200, match: false, miss: 'text' }, { text: 'UP' })].map((x) => x[1]),
  ['In its answer status is not UP.', 'Its answer has no a.b.', 'Its answer is not JSON.', 'Its answer does not hold \u201cUP\u201d.']);
is('an API that is too slow for what was allowed', ja({ up: true, status: 200, ms: 900 }, { ms: 500 }), ['bad', 'It took 900 ms, longer than the 500 ms you allow.']);
is('what an API is to be like is read strictly', [wantOf(undefined), wantOf({ status: 200, ms: 500, text: 'UP' }), wantOf({ path: 'a.b', equals: '' }), wantOf({ text: 'x', path: 'a', equals: 'b' }), wantOf({ path: 'a' }), wantOf({ status: 99 }), wantOf({ header: 'x' }), wantOf({ path: 'a[0]', equals: '' }), wantOf([])],
  [{}, { status: 200, ms: 500, text: 'UP' }, { path: 'a.b', equals: '' }, null, null, null, null, null, null]);
is('a server', judge({ up: true, ms: 40, hello: 'SSH-2.0-OpenSSH_9.6' }, NOW), { t: T, level: 'ok', ms: 40, hello: 'SSH-2.0-OpenSSH_9.6' });
is('share of good checks', [shareUp([]), shareUp([{ t: 1, level: 'ok' }]), shareUp([{ t: 1, level: 'ok' }, { t: 2, level: 'bad' }, { t: 3, level: 'warn' }])], [null, null, 66.7]);

// ---------- a look inside ----------
const OUT = `@up
1234567.89 9876543.21
@load
0.52 0.61 0.70 2/345 12345
@cpu
4
@mem
MemTotal:        8000000 kB
MemAvailable:    6000000 kB
SwapTotal:       2000000 kB
SwapFree:        1500000 kB
@disk
Filesystem     1024-blocks      Used Available Capacity Mounted on
/dev/sda1         80000000  70000000   8000000      90% /
/dev/sda1         80000000  70000000   8000000      90% /var/lib/docker/x
/dev/sdb1        500000000 100000000 400000000      20% /mnt/big disk
/dev/sdc1                0         0         0       0% /empty
@os
Linux 6.8.0-51-generic
Ubuntu 24.04.1 LTS
@failed
nginx.service loaded failed failed A high performance web server
\u25cf backup\x40daily.service loaded failed failed Backup
<script>alert(1)</script> loaded failed
@restart
yes
@end
`;
const got = parse(OUT)!;
is('uptime, load, processors', [got.up, got.load, got.cpus], [1234567, [0.52, 0.61, 0.7], 4]);
is('memory and swap', [got.mem, got.swap], [{ all: 8000000 * 1024, free: 6000000 * 1024 }, { all: 2000000 * 1024, free: 1500000 * 1024 }]);
is('disks: one per device, none empty', got.disks.map((d) => [d.at, Math.round(d.size / 1024), diskLevel(d)]), [['/', 78000000, 'warn'], ['/mnt/big disk', 500000000, 'ok']]);
is('system', [got.kernel, got.os], ['Linux 6.8.0-51-generic', 'Ubuntu 24.04.1 LTS']);
is('failed services, by name only', got.failed, ['nginx.service', 'backup\x40daily.service']);
is('findings', findings(got).map((f) => `${f.level}: ${f.text}`), ['warn: The disk at / is 89% full.', 'warn: 2 services have failed: nginx.service, backup\x40daily.service.', 'warn: It waits for a restart after updates.']);
const full = parse(OUT.replace('70000000   8000000', '77000000   1000000').replace('6000000 kB', '200000 kB').replace('0.52 0.61', '9 30.5'))!;
is('a full disk, no memory, high load', findings(full).map((f) => f.level), ['bad', 'bad', 'bad', 'warn', 'warn']);
is('the worst counts', [worst(got), worst(full), worst(parse('@up\n5.0 1\n@end')!)], ['warn', 'bad', 'ok']);
is('with Windows line ends', parse(OUT.replace(/\n/g, '\r\n'))?.cpus, 4);
is('what is no answer', [parse(''), parse('Welcome!\n$ '), parse('@up\n@end'), parse(`@up\n1\n@end${'x'.repeat(100_001)}`)], [null, null, null, null]);
is('numbers that are none', (() => { const p = parse('@up\n12.5 1\n@load\n1e9 -1 x 1/2 3\n@cpu\n0\n@mem\nMemTotal: 100 kB\nMemAvailable: 500 kB\n@end')!; return [p.up, p.load ?? null, p.cpus ?? null, p.mem ?? null]; })(), [12, null, null, null]);
is('the command has nothing but reading in it', /\b(rm|sudo|curl|wget|tee)\b|>\s*\/(?!dev\/null)/.test(COMMAND), false);
is('sizes', [bytes(512), bytes(1536), bytes(80 * 1024 ** 3), bytes(1.5 * 1024 ** 4)], ['512 B', '1.5 KB', '80.0 GB', '1.5 TB']);
is('times', [since(59), since(3700), since(86400), since(1234567)], ['0 min', '1 h 1 min', '1 day', '14 days 6 h']);

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
