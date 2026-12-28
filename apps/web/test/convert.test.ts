// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Convert tool without a browser: every way of writing a text there and back, what is refused, tokens, sums,
// and the lines that FFmpeg is given. Run from apps/server: npx tsx ../web/test/convert.test.ts
import { CODECS, Unreadable, bytesOf, codec, decode, encode, readToken, sums } from '../src/lib/convert/text';
import { FORMATS, ffmpegArgs, format, kindOf, outName, sizeWords, targets, type Options } from '../src/lib/convert/formats';
import { CORE } from '../src/lib/convert/core';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n     got  ${g}\n     want ${w}`}`); };
const refuses = (name: string, f: () => unknown) => { let ok = false; try { f(); } catch (e) { ok = e instanceof Unreadable; } if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };
const enc = (id: string, t: string | Uint8Array) => encode(codec(id), t), dec = (id: string, t: string) => decode(codec(id), t).text;

// Known answers
is('Base64', enc('base64', 'Hello, world'), 'SGVsbG8sIHdvcmxk');
is('Base64 pads', [enc('base64', 'a'), enc('base64', 'ab'), enc('base64', 'abc')], ['YQ==', 'YWI=', 'YWJj']);
is('Base64 of letters beyond ASCII is UTF-8', enc('base64', 'Привіт 👋'), Buffer.from('Привіт 👋').toString('base64'));
is('Base64 URL', enc('base64url', '\u00fb\u00ff>'), 'w7vDvz4');
is('Base64 URL of bytes', enc('base64url', new Uint8Array([251, 255, 254])), '-__-');
is('Base64 reads both alphabets, line breaks and missing =', [dec('base64', 'SGVs\r\nbG8'), dec('base64url', 'SGVsbG8='), decode(codec('base64'), '-__-').file?.length], ['Hello', 'Hello', 3]);
is('Base32 (RFC 4648)', [enc('base32', ''), enc('base32', 'f'), enc('base32', 'fo'), enc('base32', 'foo'), enc('base32', 'foob'), enc('base32', 'fooba'), enc('base32', 'foobar')], ['', 'MY======', 'MZXQ====', 'MZXW6===', 'MZXW6YQ=', 'MZXW6YTB', 'MZXW6YTBOI======']);
is('Base32 reads small letters and no padding', dec('base32', 'mzxw6ytboi'), 'foobar');
is('hex', enc('hex', 'Zürich'), '5ac3bc72696368');
is('hex reads what programs print', [dec('hex', '5A C3 BC'), dec('hex', '0x5a, 0xc3, 0xbc'), dec('hex', '5a:c3:bc'), dec('hex', '\\x5a\\xc3\\xbc')], ['Zü', 'Zü', 'Zü', 'Zü']);
is('binary', [enc('binary', 'Hi'), dec('binary', '0100100001101001')], ['01001000 01101001', 'Hi']);
is('URL', enc('url', 'a b&c=d/é?(1)'), 'a%20b%26c%3Dd%2F%C3%A9%3F%281%29');
is('URL back, with + and a lone %', [dec('url', 'a+b%26c%3dd'), dec('url', '100% sure')], ['a b&c=d', '100% sure']);
is('HTML', enc('html', '<a href="x">Tom & \'Jerry\'</a>'), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
is('HTML back: names, numbers, unknown ones stay', dec('html', '&lt;b&gt; &amp;amp; &#8364; &#x20AC; &euro; &nbsp;&bogus; &#xD800;'), '<b> &amp; € € € \u00a0&bogus; &#xD800;');
is('\\u escapes', enc('escape', 'Ё "q"\n\t👋'), '\\u0401 \\"q\\"\\n\\t\\ud83d\\udc4b');
is('\\u escapes back', dec('escape', '\\u0401 \\"q\\"\\n\\x41\\u{1F44B}\\ud83d\\udc4b\\\\'), 'Ё "q"\nA👋👋\\');
is('quoted-printable', enc('qp', 'Grüße = ok '), 'Gr=C3=BC=C3=9Fe =3D ok=20');
is('quoted-printable back, with soft breaks', dec('qp', 'Gr=C3=BC=\r\n=C3=9Fe =3D ok=20'), 'Grüße = ok ');
is('quoted-printable folds long lines', enc('qp', 'x'.repeat(200)).split('\r\n').every((l) => l.length <= 76), true);
is('ROT13', [enc('rot13', 'Hello, World!'), dec('rot13', 'Uryyb, Jbeyq!')], ['Uryyb, Jbeyq!', 'Hello, World!']);

// There and back, for every way and awkward texts
const TEXTS = ['', 'plain', 'Привіт, світе! 👋🏽', 'a\nb\r\nc\td', '<&>"\' %41 %zz + = \\ \\u0041', '\u0000\u0001\u007f', 'x'.repeat(1000) + 'é', '=3D=', '  spaces  '];
for (const c of CODECS) {
  const bad = TEXTS.filter((t) => { try { return decode(c, encode(c, t)).text !== (c.id === 'qp' ? t.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n') : t) && !(c.id === 'qp' && decode(c, encode(c, t)).text.replace(/\r\n/g, '\n') === t.replace(/\r\n?/g, '\n')); } catch { return true; } });
  is(`${c.name}: every text comes back`, bad, []);
}
const all = new Uint8Array(256).map((_, i) => i);
for (const c of CODECS.filter((x) => x.bytes)) is(`${c.name}: every byte comes back`, [...(decode(c, encode(c, all)).file ?? [])], [...all]);

// What is no such thing is said, not guessed
refuses('Base64 with a foreign sign', () => dec('base64', 'SGVs*G8='));
refuses('Base64 one sign short', () => dec('base64', 'SGVsb'));
refuses('hex with an odd number of signs', () => dec('hex', 'abc'));
refuses('hex with other letters', () => dec('hex', 'xyz1'));
refuses('binary with half a byte', () => dec('binary', '0100'));
refuses('Base32 with a 1', () => dec('base32', 'MZXW1'));
refuses('URL whose bytes are no text', () => dec('url', '%ff%fe'));
refuses('a way for text does not take a picture', () => enc('url', new Uint8Array([0xff, 0xd8, 0xff])));
is('bytes that are no text come as a file, shown as hex', decode(codec('base64'), '/9j/4A=='), { text: 'ff d8 ff e0', file: { 0: 255, 1: 216, 2: 255, 3: 224 } });

// Tokens
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: '42', name: 'Олена', iat: 1_700_000_000, exp: 1_700_003_600 })}.c2ln`;
const tok = readToken(`Bearer ${jwt}\n`);
is('a token is read', [tok?.header, (tok?.payload as any)?.name, tok?.times.map((t) => [t.name, t.at.toISOString()]), tok?.signed], [{ alg: 'HS256', typ: 'JWT' }, 'Олена', [['Made', '2023-11-14T22:13:20.000Z'], ['Good until', '2023-11-14T23:13:20.000Z']], true]);
is('what is no token is none', [readToken('a.b.c'), readToken('hello'), readToken(''), readToken(`${b64u(1)}.${b64u(2)}.x`), readToken('www.example.com')], [null, null, null, null, null]);
is('a token with no signature says so', readToken(`${b64u({ alg: 'none' })}.${b64u({ a: 1 })}.`)?.signed, false);

// Sums
is('sums of nothing', sums(''), { MD5: 'd41d8cd98f00b204e9800998ecf8427e', 'SHA-1': 'da39a3ee5e6b4b0d3255bfef95601890afd80709', 'SHA-256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'SHA-512': 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e' });
is('sums of a text are those of its UTF-8 bytes', sums('Привіт')['SHA-256'], createHash('sha256').update('Привіт').digest('hex'));
is('sums of bytes', sums(bytesOf('abc')).MD5, '900150983cd24fb0d6963f7d28e17f72');

// Files: what they are and what they can become
is('kinds', [kindOf('a.JPG', ''), kindOf('clip.mov', 'video/quicktime'), kindOf('x', 'audio/mpeg'), kindOf('song.flac', ''), kindOf('IMG_1.HEIC', ''), kindOf('notes.txt', 'text/plain'), kindOf('a.ts', 'video/mp2t')], ['image', 'video', 'audio', 'audio', 'image', null, 'video']);
is('a picture becomes a picture', targets('a.png', 'image/png').map((f) => f.id), ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff']);
is('a moving GIF may become a video', targets('a.gif', 'image/gif').map((f) => f.id), ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff', 'mp4', 'webm']);
is('a video becomes a video or its sound', targets('a.mp4', 'video/mp4').map((f) => f.id), ['mp4', 'webm', 'mov', 'mkv', 'avi', 'anim', 'mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac']);
is('sound becomes sound', targets('a.wav', '').map((f) => f.kind), Array(6).fill('audio'));
is('nothing else is taken', targets('a.pdf', 'application/pdf'), []);
is('new names', [outName('IMG_1.HEIC', format('jpg')!), outName('a.b.mov', format('mp4')!), outName('clip.mp4', format('mp4')!), outName('clip.mp4', format('anim')!), outName('noext', format('png')!), outName('.png', format('png')!)], ['IMG_1.jpg', 'a.b.mp4', 'clip-converted.mp4', 'clip.gif', 'noext.png', 'file-converted.png']);
is('sizes in words', [sizeWords(0), sizeWords(999), sizeWords(1000), sizeWords(15_340), sizeWords(3_400_000), sizeWords(123_000_000), sizeWords(2_500_000_000)], ['0 B', '999 B', '1.0 KB', '15.3 KB', '3.4 MB', '123 MB', '2.5 GB']);

// The lines for FFmpeg
const o: Options = { quality: 'normal', size: 0, mute: false }, line = (id: string, x: Partial<Options> = {}, src: 'image' | 'video' | 'audio' = 'video') => ffmpegArgs('in.x', `out.${format(id)!.ext}`, format(id)!, { ...o, ...x }, src).join(' ');
is('MP4', line('mp4'), "-hide_banner -i in.x -map_metadata -1 -c:v libx264 -preset veryfast -crf 24 -pix_fmt yuv420p -vf scale='trunc(iw/2)*2':'trunc(ih/2)*2' -c:a aac -b:a 128k -movflags +faststart out.mp4");
is('MP4, small, 720p, no sound', line('mp4', { quality: 'small', size: 720, mute: true }), "-hide_banner -i in.x -map_metadata -1 -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -vf scale=-2:'trunc(min(720,ih)/2)*2' -an -movflags +faststart out.mp4");
is('a GIF that becomes a video has no sound to take', line('webm', {}, 'image').includes(' -an '), true);
is('MP3 out of a video leaves the picture', line('mp3', { quality: 'high' }), '-hide_banner -i in.x -map_metadata -1 -vn -c:a libmp3lame -q:a 2 out.mp3');
is('a still picture is one frame', line('tiff', {}, 'image'), '-hide_banner -i in.x -map_metadata -1 -frames:v 1 out.tiff');
is('a moving GIF from a video', line('anim', { size: 480 }), "-hide_banner -i in.x -map_metadata -1 -an -filter_complex fps=12,scale='min(480,iw)':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse -loop 0 out.gif");
const lines = FORMATS.filter((f) => !f.canvas).flatMap((f) => (['high', 'normal', 'small'] as const).flatMap((quality) => ([0, 1080, 720, 480] as const).map((size) => ffmpegArgs('in.x', `out.${f.ext}`, f, { quality, size, mute: false }, f.kind === 'image' ? 'image' : 'video'))));
is('every line leaves out what the camera wrote, reads one file and writes one', lines.every((l) => l.includes('-map_metadata') && l.filter((a) => a === 'in.x').length === 1 && l[l.length - 1].startsWith('out.') && l.every((a) => typeof a === 'string' && a.length > 0)), true);
is('no line names a file of its own or the network', lines.flat().some((a) => /^(https?|file|concat|tcp|udp|rtmp|pipe):|^\/|\.\./.test(a)), false);

// The program that is shipped is the one that was checked
const dist = new URL('../node_modules/@ffmpeg/core/dist/esm/', import.meta.url);
if (existsSync(dist)) for (const [name, want] of Object.entries(CORE.files)) is(`${name} is the checked file`, createHash('sha256').update(readFileSync(new URL(name, dist))).digest('hex'), want);
is('the size told for the download', CORE.bytes, existsSync(dist) ? Object.keys(CORE.files).reduce((s, n) => s + readFileSync(new URL(n, dist)).length, 0) : CORE.bytes);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
