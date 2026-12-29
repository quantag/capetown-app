// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Mail's own words, without a browser or a mail server: what an IMAP server answers, the names of folders, a letter
// as it is written and read back, and the form in which it is handed to a server. Run from apps/server: npx tsx ../web/test/mail.test.ts
// The at sign of the made-up addresses is written \x40: the check of the public copy takes every address for a real one.
import { Tokens, fromUtf7, toUtf7 } from '../src/lib/mail/words';
import { build, isAddress, quoted, read, readPeople, stuffed, subjectWith } from '../src/lib/mail/mime';
import { rowsOf, treeOf, holds } from '../src/lib/mail/tree';
import { guess, known, usualPort } from '../src/lib/mail/providers';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n     got  ${g}\n     want ${w}`}`); };
const enc = new TextEncoder(), dec = new TextDecoder();
const plain = (t: unknown): unknown => (t instanceof Uint8Array ? `{${dec.decode(t)}}` : Array.isArray(t) ? t.map(plain) : t === null ? null : String(t));

// What a server answers
let t = new Tokens();
is('a line of words, strings and lists', [t.feed('* LIST (\\HasNoChildren \\Sent) "/" "Sent Items"'), plain(t.all)], [-1, ['*', 'LIST', ['\\HasNoChildren', '\\Sent'], '/', 'Sent Items']]);
t = new Tokens();
is('NIL is nothing, "NIL" is a word, and a quote inside a string stays', [t.feed('* X NIL "NIL" "a \\"b\\" c" ()'), plain(t.all)], [-1, ['*', 'X', null, 'NIL', 'a "b" c', []]]);
t = new Tokens();
const first = t.feed('* 12 FETCH (UID 7 FLAGS (\\Seen) BODY[HEADER.FIELDS (FROM TO)] {11}');
t.text(enc.encode('From: a) (b'));
is('text of a given length goes in as it is, and the list goes on after it', [first, t.feed(' RFC822.SIZE 99)'), plain(t.all)], [11, -1, ['*', '12', 'FETCH', ['UID', '7', 'FLAGS', ['\\Seen'], 'BODY[HEADER.FIELDS (FROM TO)]', '{From: a) (b}', 'RFC822.SIZE', '99']]]);
t = new Tokens();
is('a closing bracket too many does no harm', [t.feed('* 1 FETCH (UID 1))) x'), plain(t.all)], [-1, ['*', '1', 'FETCH', ['UID', '1'], 'x']]);

// Names of folders
is('folder names in other letters are read', [fromUtf7('B&APw-ro'), fromUtf7('&BB8EQAQ4BDIENQRC-'), fromUtf7('Tom &- Jerry'), fromUtf7('&ZeVnLIqe-'), fromUtf7('&2D3eAA-')], ['B\u00fcro', '\u041f\u0440\u0438\u0432\u0435\u0442', 'Tom & Jerry', '\u65e5\u672c\u8a9e', '\ud83d\ude00']);
is('and written the same way', ['B\u00fcro', '\u041f\u0440\u0438\u0432\u0435\u0442', 'Tom & Jerry', '\u65e5\u672c\u8a9e', '\ud83d\ude00', 'Inbox/Sub'].map((x) => fromUtf7(toUtf7(x)) === x && /^[\x20-\x7e]*$/.test(toUtf7(x))), [true, true, true, true, true, true]);
is('a broken name is left as it came', fromUtf7('a&!!!-b'), 'a&!!!-b');

// The tree of folders
{
  const f = (id: string, role = '', empty = false) => ({ id, name: id, role: role as any, path: id.split('/'), ...(empty ? { empty } : {}) });
  const show = (l: ReturnType<typeof treeOf>, open: string[] = []) => rowsOf(l, new Set(open)).map((r) => `${'-'.repeat(r.deep)}${r.node.name}${r.node.folder ? '' : '*'}`);
  const gmail = treeOf([f('INBOX', 'inbox'), f('Trips/North/2025'), f('Trips/North'), f('Trips/Bike'), f('Trips'), f('Club/Bills'), f('Sent'), f('[Gmail]', '', true), f('[Gmail]/Sent', 'sent'), f('[Gmail]/Starred'), f('[Gmail]/Bin', 'trash'), f('Notes 10'), f('Notes 9')]);
  is('a folder with folders inside is one row, the provider\u2019s own stand at the top without its name', show(gmail), ['INBOX', 'Sent', 'Bin', 'Starred', 'Club*', 'Notes 9', 'Notes 10', 'Sent', 'Trips']);
  is('it opens, at any depth', show(gmail, ['\nTrips', '\nTrips\nNorth', '\nClub']).slice(4), ['Club*', '-Bills', 'Notes 9', 'Notes 10', 'Sent', 'Trips', '-Bike', '-North', '--2025']);
  is('an open folder in a closed one is found', [holds(gmail.at(-1)!, 'Trips/North/2025'), holds(gmail.at(-1)!, 'Trips')], [true, false]);
  is('where all lies under INBOX, it stands at the top', show(treeOf([f('INBOX', 'inbox'), f('INBOX/Sent', 'sent'), f('INBOX/Work/A'), f('INBOX/Work')])), ['INBOX', 'Sent', 'Work']);
  is('a mailbox with one box only', show(treeOf([{ id: 'INBOX', name: 'Inbox', role: 'inbox' }])), ['Inbox']);
  is('a folder that holds nothing at all is left out', show(treeOf([f('INBOX', 'inbox'), f('Old', '', true)])), ['INBOX']);
}

// Addresses
is('what people type into To', readPeople('Ann <ann\x40example.org>, "Berg, Jonas" <jonas\x40example.org>; carl\x40example.org\nmailto:dora\x40example.org, ann\x40example.org'), { people: [{ name: 'Ann', address: 'ann\x40example.org' }, { name: 'Berg, Jonas', address: 'jonas\x40example.org' }, { name: '', address: 'carl\x40example.org' }, { name: '', address: 'dora\x40example.org' }], bad: [] });
is('what is no address is named', readPeople('ann\x40example.org, Ben, x@y, a b\x40example.org, <>').bad, ['Ben', 'x@y', 'a b\x40example.org', '<>']);
is('addresses', ['a\x40b.co', 'a.b+c\x40sub.example.org', 'a@b', '@b.co', 'a@b.c', 'a\x40b..co', 'a <b\x40c.de>', 'a\x40b.co\r\nBcc: x\x40y.zz', `${'a'.repeat(250)}@b.co`].map(isAddress), [true, true, false, false, false, false, false, false, false]);

// A letter, written and read back
const data = Uint8Array.from({ length: 3000 }, (_x, i) => (i * 7) % 256);
const d = { from: { name: 'Ann "the" K\u00f6nig', address: 'ann\x40example.org' }, to: [{ name: 'Carl', address: 'carl\x40example.org' }, { name: '\u0414\u043e\u0440\u0430', address: 'dora\x40example.org' }], cc: [{ name: '', address: 'eva\x40example.org' }], bcc: [{ name: '', address: 'secret\x40example.org' }],
  subject: 'Fr\u00fchst\u00fcck \u2013 a rather long subject that has to be cut into several pieces to fit the lines of a head \ud83d\ude00', text: 'Line one\n.a dot\n\u00fcber\n\nFrom here\n', files: [{ name: 'Pl\u00e4ne "A".bin', type: 'application/x-test', data }, { name: 'plain.txt', type: 'not a type', data: enc.encode('hello') }], answers: { id: '<two\x40example.org>', before: ['<one\x40example.org>', 'junk\r\nBcc: x\x40example.org'] } };
const { letter, id } = build(d, new Date(Date.UTC(2026, 11, 27, 9, 5, 3)));
const raw = dec.decode(letter), head = raw.slice(0, raw.indexOf('\r\n\r\n'));
const back = await read(letter);
is('read back: who, subject, date, thread', [back.from, back.to, back.cc, back.subject, back.date, back.id, back.before], [d.from, d.to, d.cc, d.subject, Date.UTC(2026, 11, 27, 9, 5, 3), id, ['<one\x40example.org>', '<two\x40example.org>']]);
is('read back: the text and the files', [back.text.trimEnd(), back.files.map((f) => [f.name, f.type, f.data.length, f.data.every((b, i) => b === (f.name === 'plain.txt' ? enc.encode('hello')[i] : data[i]))])], [d.text.trimEnd(), [['Pl\u00e4ne _A_.bin', 'application/x-test', 3000, true], ['plain.txt', 'application/octet-stream', 5, true]]]);
is('the head is plain Latin, with short lines and no bare line end', [/^[\x20-\x7e\r\n]*$/.test(head), raw.split('\r\n').every((l) => l.length <= 78 || /^(To|Cc|From|References|Content-)/.test(l) && l.length <= 200), /[^\r]\n|\r[^\n]/.test(raw)], [true, true, false]);
is('the hidden copy, the program and the time zone are not in it', [/secret@example\.org|^bcc:/im.test(raw), /user-agent|x-mailer|gatecape/i.test(raw), /^Date: Sun, 27 Dec 2026 09:05:03 \+0000$/m.test(head)], [false, false, true]);
is('what is typed cannot add a line to the head', [(await read(build({ ...d, subject: 'Hi\r\nBcc: thief\x40example.org', from: { name: 'Ann\r\nBcc: thief\x40example.org', address: 'ann\x40example.org' }, files: [{ name: 'a\r\nX: y.txt', type: 'text/plain\r\nX: y', data }] }).letter)).subject, /^(bcc|x):/im.test(dec.decode(build({ ...d, subject: 'Hi\r\nBcc: thief\x40example.org', from: { name: 'Ann\r\nBcc: thief\x40example.org', address: 'ann\x40example.org' }, files: [{ name: 'a\r\nX: y.txt', type: 'text/plain\r\nX: y', data }] }).letter))], ['Hi Bcc: thief\x40example.org', false]);
const simple = dec.decode(build({ ...d, subject: 'Hello', text: 'Just Latin.\nTwo lines.', files: [], answers: undefined }).letter);
is('a plain Latin letter is sent as it is', [/Content-Transfer-Encoding: 7bit\r\n\r\nJust Latin\.\r\nTwo lines\.\r\n$/.test(simple), /In-Reply-To|References/.test(simple)], [true, false]);
is('a very long line is not sent as it is', /Content-Transfer-Encoding: base64/.test(dec.decode(build({ ...d, text: 'x'.repeat(2000), files: [] }).letter)), true);

// Handing it to a server
const st = (s: string) => dec.decode(stuffed(enc.encode(s)));
is('dots at the start of a line are doubled, and a dot alone ends it', [st('a\r\n.b\r\n..c\r\n'), st('.'), st(''), st('no end')], ['a\r\n..b\r\n...c\r\n.\r\n', '..\r\n.\r\n', '.\r\n', 'no end\r\n.\r\n']);
is('bare line ends are made whole', [st('a\nb\r.c\n'), st('a\r')], ['a\r\nb\r\n..c\r\n.\r\n', 'a\r\n.\r\n']);
is('a letter cannot end itself early', st('a\r\n.\r\nMAIL FROM:<x\x40y.zz>\r\n').includes('\r\n.\r\nMAIL'), false);

// Answers
is('Re: once', [subjectWith('Re', 'Hello'), subjectWith('Re', 'RE: Aw: re:Hello'), subjectWith('Fwd', 'Fw: Hello'), subjectWith('Re', '')], ['Re: Hello', 'Re: Hello', 'Fwd: Hello', 'Re: ']);
is('quoting', quoted({ from: null, date: 0, text: 'one\r\n> two\n\n' }, 'Ann wrote:'), '\n\nAnn wrote:\n> one\n>> two\n');

// Providers
is('known mailboxes', [known('a\x40GMAIL.com')?.in.host, known('a\x40icloud.com')?.out, !!known('a\x40outlook.com')?.no, !!known('a\x40proton.me')?.no, known('a\x40example.org')], ['imap.gmail.com', { host: 'smtp.mail.me.com', port: 587, security: 'starttls' }, true, true, undefined]);
is('the usual names and ports', [guess('a\x40Example.org', 'imap'), guess('a\x40example.org', 'pop3').in, usualPort('imap', 'starttls'), usualPort('pop3', 'tls'), usualPort('out', 'starttls')], [{ in: { host: 'imap.example.org', port: 993, security: 'tls' }, out: { host: 'smtp.example.org', port: 465, security: 'tls' } }, { host: 'pop.example.org', port: 995, security: 'tls' }, 143, 995, 587]);

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
