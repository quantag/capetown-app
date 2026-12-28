// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The code editor's files and languages, without a browser. Run: npx tsx apps/web/test/code.test.ts
import { TEXT_MAX, cleanName, fileFrom, fileText, freeName, readBytes } from '../src/lib/code/store';
import { LANGS, langOf } from '../src/lib/code/lang';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const enc = new TextEncoder();
const opened = (name: string, bytes: Uint8Array) => { const r = readBytes(name, bytes); return 'file' in r ? { name: r.file.name, text: r.file.text, crlf: r.file.crlf ?? false } : r.error; };

// Reading files
is('plain UTF-8', opened('a.py', enc.encode('print("привіт")\n')), { name: 'a.py', text: 'print("привіт")\n', crlf: false });
is('Windows line ends are remembered', opened('a.bat', enc.encode('one\r\ntwo\r\n')), { name: 'a.bat', text: 'one\ntwo\n', crlf: true });
is('mixed line ends become plain ones', opened('a.txt', enc.encode('one\r\ntwo\nthree')), { name: 'a.txt', text: 'one\ntwo\nthree', crlf: false });
is('old Mac line ends', opened('a.txt', enc.encode('one\rtwo')), { name: 'a.txt', text: 'one\ntwo', crlf: false });
is('not UTF-8: Western European', opened('a.txt', new Uint8Array([0x63, 0x61, 0x66, 0xe9])), { name: 'a.txt', text: 'café', crlf: false });
is('UTF-16 with its mark', opened('a.txt', new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00])), { name: 'a.txt', text: '\ufeffhi'.replace('\ufeff', ''), crlf: false });
is('a program is refused', opened('a.exe', new Uint8Array([0x4d, 0x5a, 0x00, 0x03])), '"a.exe" is not a text file.');
is('a picture is refused', opened('a.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])), '"a.png" is not a text file.');
is('too large is refused', typeof opened('big.txt', new Uint8Array(4_000_001).fill(0x61)), 'string');
is('an empty file opens', opened('empty', new Uint8Array(0)), { name: 'empty', text: '', crlf: false });
is('a path in the name is dropped', opened('..\\..\\etc/passwd', enc.encode('x')), { name: '.. .. etc passwd', text: 'x', crlf: false });

// Writing back
is('Windows line ends come back', fileText({ text: 'one\ntwo\n', crlf: true }), 'one\r\ntwo\r\n');
is('plain line ends stay', fileText({ text: 'one\ntwo\n' }), 'one\ntwo\n');

// Names
is('signs a file system refuses', cleanName('  a<b>:c?.txt  '), 'a b c .txt');
is('no dot or blank at the end', cleanName('notes. . '), 'notes');
is('a long name is cut', cleanName('x'.repeat(500)).length, 120);
is('a free name keeps its ending', freeName('untitled.txt', ['untitled.txt', 'Untitled 2.txt']), 'untitled 3.txt');
is('a free name with no ending', freeName('Makefile', ['makefile']), 'Makefile 2');
is('a name nobody has', freeName('a.js', ['b.js']), 'a.js');

// A file that came by a link
is('a sound file', fileFrom({ id: 'x', name: 'a.js', at: 5, text: 'let a\r\n', lang: 'ts' }), { id: 'x', name: 'a.js', at: 5, text: 'let a\n', lang: 'ts' });
is('nonsense is refused', [fileFrom(null), fileFrom({ id: 1, text: '' }), fileFrom({ id: 'x' }), fileFrom({ id: 'x', text: 'a'.repeat(TEXT_MAX + 1) })], [null, null, null, null]);
is('what a file cannot have is left out', Object.keys(fileFrom({ id: 'x', name: '../a', text: '', lang: '<b>', handle: {}, evil: 1 })!).sort(), ['at', 'id', 'name', 'text']);
is('a bad name gets a plain one', fileFrom({ id: 'x', name: '///', text: '' })!.name, 'file.txt');

// Languages
const lang = (n: string) => langOf(n).id;
is('by ending', ['a.py', 'A.JS', 'x.tsx', 'index.html', 'a.rs', 'main.go', 'a.yml', 'x.sql', 'x.c', 'x.kt', 'q.json'].map(lang), ['py', 'js', 'tsx', 'html', 'rust', 'go', 'yaml', 'sql', 'cpp', 'kotlin', 'json']);
is('by whole name', ['Dockerfile', '.env', '.bashrc', 'nginx.conf', 'CMakeLists.txt', 'Gemfile'].map(lang), ['docker', 'ini', 'sh', 'nginx', 'make', 'ruby']);
is('a name with a mark after it', ['Dockerfile.prod', '.env.local'].map(lang), ['docker', 'ini']);
is('unknown is plain text', ['README', 'a.xyz', 'notes.txt', ''].map(lang), ['text', 'text', 'text', 'text']);
is('every ending belongs to one language', (() => { const seen = new Map<string, string>(), twice: string[] = []; for (const l of LANGS) for (const e of l.ends) { if (seen.has(e)) twice.push(e); seen.set(e, l.id); } return twice; })(), []);
const loaded = await Promise.all(LANGS.map((l) => l.load().then(() => true, () => false)));
is('every language can be downloaded', LANGS.filter((_, i) => !loaded[i]).map((l) => l.id), []);

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
