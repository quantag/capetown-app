// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';
import { clean, cut, fileName, fill, safeJson, width, wrap } from '../src/text';
import { render } from '../src/screen';
import { Input } from '../src/input';
import { Keys, type Key } from '../src/keys';

test('nothing that commands a terminal gets through', () => {
  for (let c = 0; c < 0xa0; c++) if (c !== 10 && (c < 32 || c > 126)) expect(clean(`a${String.fromCharCode(c)}b`, true)).toMatch(c === 9 ? /^a {4}b$/ : c === 13 || c === 0x85 ? /^a\nb$/ : /^ab$/);
  expect(clean('\u001b]52;c;ZXZpbA==\u0007x')).toBe(']52;c;ZXZpbA==x');
  expect(clean('abc\u202egnp.exe\u2066\u200f')).toBe('abcgnp.exe');
  expect(clean('one\ntwo\r\nthree')).toBe('one two three');
  expect(render([{ t: '\u001b[2J\u009bhi\n' }], 6)).toBe('[2Jhi ');
  expect(safeJson({ a: '\u009b31m\u202e' })).toBe('{"a":"\\u009b31m\\u202e"}');
});
test('widths', () => {
  expect(width('abc')).toBe(3); expect(width('漢字')).toBe(4); expect(width('👋🏽')).toBe(2); expect(width('👨‍👩‍👧')).toBe(2); expect(width('é')).toBe(1); expect(width('❤️')).toBe(2); expect(width('🇿🇦')).toBe(2);
  expect(cut('漢字漢字', 5)).toBe('漢字…'); expect(width(fill('漢字漢字', 6))).toBe(6);
});
test('wrapping loses nothing and keeps to the width', () => {
  const t = 'The quick brown fox 漢字漢字漢字 jumps_over_the_lazy_dog_without_a_single_space 👋👋👋👋👋👋 end';
  for (const w of [2, 7, 12, 40]) {
    const l = wrap(t, w);
    expect(Math.max(...l.map(width))).toBeLessThanOrEqual(w);
    expect(l.join('').replace(/ /g, '')).toBe(t.replace(/ /g, ''));
  }
  expect(wrap('a\n\nb', 5)).toEqual(['a', '', 'b']);
});
test('file names somebody else chose', () => {
  expect(fileName('../../etc/passwd')).toBe('_.._etc_passwd'); expect(fileName('.bashrc')).toBe('bashrc'); expect(fileName('-rf')).toBe('rf');
  expect(fileName('')).toBe('file'); expect(fileName('..')).toBe('file'); expect(fileName('a\u202egpj.sh')).toBe('agpj.sh');
  expect(Buffer.byteLength(fileName('я'.repeat(500) + '.pdf'))).toBeLessThan(200);
});
test('the field', () => {
  const i = new Input('hello world');
  i.key('ctrl+w'); expect(i.text).toBe('hello '); i.insert('a\nb'); expect(i.text).toBe('hello a\nb');
  expect(i.layout(10)).toEqual({ rows: ['hello a', 'b'], x: 1, y: 1 });
  i.key('home'); i.key('backspace'); expect(i.text).toBe('hello ab');
  i.set('👋🏽x'); i.key('left'); i.key('backspace'); expect(i.text).toBe('x');
  const one = new Input(); one.insert('a\nb\u001b[31m', true); expect(one.text).toBe('a b[31m');
});
test('keys, whole, in pieces and pasted', async () => {
  const got: Key[] = [], k = new Keys((x) => got.push(x), 5);
  k.feed(Buffer.from('ab\r\x1b[A\x1b[5~\x1b[1;5D\x1b\r\x1b[I')); expect(got.splice(0)).toEqual([{ text: 'ab' }, { key: 'enter' }, { key: 'up' }, { key: 'pageup' }, { key: 'ctrl+left' }, { key: 'alt+enter' }, { focus: true }]);
  k.feed(Buffer.from('\x1b[20')); k.feed(Buffer.from('0~x\r\x1b[Ay')); expect(got).toEqual([]); k.feed(Buffer.from('\x1b[201~')); expect(got.splice(0)).toEqual([{ text: 'x\r\x1b[Ay', pasted: true }]);
  k.feed(Buffer.from([0xd0])); k.feed(Buffer.from([0xbf])); expect(got.splice(0)).toEqual([{ text: 'п' }]);
  k.feed(Buffer.from('\x1b')); expect(got).toEqual([]); await new Promise((r) => setTimeout(r, 20)); expect(got.splice(0)).toEqual([{ key: 'esc' }]);
});
