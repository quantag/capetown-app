// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Contacts: what a card may hold, the files of other address books (vCard 2.1, 3.0, 4.0; the tables of Google and
// Outlook), what a QR code holds, and when two cards are one person. Run: npx tsx apps/web/test/contacts.test.ts
import { adds, blank, clean, day, daysIn, doubles, indexOf, join, nameOf, nextDay, social, socialUrl, twin, webAddress, type Card } from '../src/lib/contacts/card';
import { dayOf, parseCsv, parseTable, toGoogleCsv, toOutlookCsv } from '../src/lib/contacts/csv';
import { added, weigh } from '../src/lib/contacts/take';
import { forCode, fromCode, parseMecard, parseVcards, textOf, toVcard, toVcards } from '../src/lib/contacts/vcard';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const card = (n: number, x: Partial<Card>): Card => clean({ ...blank(id(n)), v: 1, ...x })!;
/** A card without what differs by itself between two readings. */
const bare = (c: Card) => { const { id: _i, v: _v, ...rest } = c; return rest; };

// ---------- a card ----------
is('a day with a year', day('1990-05-17'), '1990-05-17');
is('a day without a year', day('--05-17'), '--05-17');
is('29 February without a year', day('--02-29'), '--02-29');
is('no 30 February', day('1990-02-30'), '');
is('no 29 February 1990', day('1990-02-29'), '');
const dirty = clean({ id: id(1), v: 5, first: ' Thandi\u0000 ', last: 'M'.repeat(500), phones: [{ type: '', value: ' +27 21 555 0100 ' }, { value: '' }, 'x', null], emails: 'no', socials: [{ kind: 'INSTAGRAM', value: 'thandi' }], bday: 'soon', groups: ['A', 'A', 7, ' B '], photo: 'javascript:alert(1)', user: 'not-an-id', __proto__: { x: 1 }, extra: 1 })!;
is('a card is cleaned: texts cut and trimmed', [dirty.first, dirty.last.length, dirty.phones, dirty.emails, dirty.socials, dirty.bday, dirty.groups], ['Thandi', 200, [{ type: 'other', value: '+27 21 555 0100' }], [], [{ kind: 'instagram', value: 'thandi' }], '', ['A', 'B']]);
is('and takes no picture that is not a small JPEG, no unknown field, no made-up person', [dirty.photo, (dirty as any).extra, dirty.user], [undefined, undefined, undefined]);
is('nothing without an id', clean({ v: 1, first: 'x' }), null);
is('nothing from the far future', clean({ id: id(1), v: Date.now() + 3 * 86_400_000 }), null);
is('a deleted card keeps id and version only', clean({ id: id(1), v: 7, gone: true, first: 'x' }), { ...blank(id(1)), v: 7, gone: true });
is('more than twenty phones are cut', clean({ id: id(1), v: 1, phones: Array.from({ length: 50 }, (_, i) => ({ type: 'mobile', value: `+1 ${i}` })) })!.phones.length, 20);
is('the name: parts, else company, else mail', [nameOf(card(1, { prefix: 'Dr', first: 'Ada', last: 'King' })), nameOf(card(1, { org: 'Acme' })), nameOf(card(1, { emails: [{ type: 'work', value: 'a\x40b.co' }] })), nameOf(card(1, {}))], ['Dr Ada King', 'Acme', 'a\x40b.co', '']);

// ---------- links ----------
is('a name becomes an address', [socialUrl({ kind: 'instagram', value: '@thandi' }), socialUrl({ kind: 'telegram', value: 'thandi' }), socialUrl({ kind: 'whatsapp', value: '+27 82 555 0100' }), socialUrl({ kind: 'gatecape', value: 'thandi' })], ['https://www.instagram.com/thandi', 'https://t.me/thandi', 'https://wa.me/27825550100', 'https://gatecape.app/profiles/thandi']);
is('no address where the network has none, or the name is not one', [socialUrl({ kind: 'signal', value: '+27 82' }), socialUrl({ kind: 'instagram', value: 'a b/../c' }), socialUrl({ kind: 'mine', value: 'x' })], [null, null, null]);
is('only web addresses open', [webAddress('javascript:alert(1)'), webAddress('data:text/html,x'), webAddress('example.org/a'), webAddress('https://example.org'), webAddress('file:///etc/passwd'), webAddress('nothing')], [null, null, 'https://example.org/a', 'https://example.org/', null, null]);
is('a script as a web site opens nothing', socialUrl({ kind: 'web', value: 'javascript:alert(1)' }), null);
is('a pasted address finds its network', [social('web', 'https://www.instagram.com/thandi/'), social('web', 'https://x.com/thandi?s=1'), social('web', 'https://example.org/me'), social('telegram', 'thandi')], [{ kind: 'instagram', value: 'thandi' }, { kind: 'x', value: 'thandi' }, { kind: 'web', value: 'https://example.org/me' }, { kind: 'telegram', value: 'thandi' }]);

// ---------- vCard ----------
const V3 = ['BEGIN:VCARD', 'VERSION:3.0', 'N:Mbeki;Thandi;Nomsa;Dr.;', 'FN:Dr. Thandi Nomsa Mbeki', 'NICKNAME:T', 'ORG:Table Bay Tours;Sales', 'TITLE:Guide',
  'TEL;TYPE=CELL,VOICE:+27 82 555 0100', 'TEL;TYPE=WORK:+27 21 555 0101', 'item1.TEL:+27 21 555 0102', 'item1.X-ABLabel:_$!<Boat>!$_', 'EMAIL;TYPE=INTERNET,WORK:thandi\x40example.org',
  'ADR;TYPE=HOME:;;12 Long St\\, Flat 3;Cape Town;Western Cape;8001;South Africa', 'BDAY:1990-05-17', 'X-ANNIVERSARY:2015-10-03', 'URL:https://example.org/thandi',
  'X-SOCIALPROFILE;TYPE=twitter:https://twitter.com/thandi', 'X-SOCIALPROFILE;type=instagram;x-user=thandi.m:https://instagram.com/thandi.m', 'IMPP;X-SERVICE-TYPE=Telegram:telegram:thandi',
  'CATEGORIES:Friends,Work\\, old', 'NOTE:Met on the\\nmountain; likes tea', 'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQ', ' AAAQABAAD/2Q==', 'END:VCARD'].join('\r\n');
const r3 = parseVcards(V3), t = r3.cards[0];
is('3.0: the name', [t.prefix, t.first, t.middle, t.last, t.nick], ['Dr.', 'Thandi', 'Nomsa', 'Mbeki', 'T']);
is('3.0: company, department, job', [t.org, t.dept, t.title], ['Table Bay Tours', 'Sales', 'Guide']);
is('3.0: phones with their kinds, and a label of the person\u2019s own', t.phones, [{ type: 'mobile', value: '+27 82 555 0100' }, { type: 'work', value: '+27 21 555 0101' }, { type: 'Boat', value: '+27 21 555 0102' }]);
is('3.0: mail', t.emails, [{ type: 'work', value: 'thandi\x40example.org' }]);
is('3.0: address with a comma in the street', t.addresses, [{ type: 'home', street: '12 Long St, Flat 3', city: 'Cape Town', region: 'Western Cape', zip: '8001', country: 'South Africa' }]);
is('3.0: days', [t.bday, t.dates], ['1990-05-17', [{ type: 'anniversary', value: '2015-10-03' }]]);
is('3.0: links, each with its network', t.socials, [{ kind: 'web', value: 'https://example.org/thandi' }, { kind: 'x', value: 'thandi' }, { kind: 'instagram', value: 'thandi.m' }, { kind: 'telegram', value: 'thandi' }]);
is('3.0: groups and note', [t.groups, t.note], [['Friends', 'Work, old'], 'Met on the\nmountain; likes tea']);
is('3.0: the picture, from its folded lines', [...r3.photos.values()], [{ mime: 'image/jpeg', b64: '/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==' }]);
is('3.0: every card is cleaned without loss', bare(clean({ ...t, v: 1 })!), bare({ ...t, v: 1 }));

const qp = (x: string) => [...Buffer.from(x)].map((b) => `=${b.toString(16).toUpperCase().padStart(2, '0')}`).join('');
const V21 = `BEGIN:VCARD\r\nVERSION:2.1\r\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp('Шевченко')};${qp('Тарас').slice(0, 9)}=\r\n${qp('Тарас').slice(9)};;;\r\nTEL;CELL;PREF:+380 50 555 0100\r\nTEL;WORK;FAX:+380 44 555 0101\r\nEMAIL;INTERNET;HOME:s\x40example.org\r\nADR;WORK;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;;${qp('Хрещатик')} 1;${qp('Київ')};;01001;\r\nBDAY:19850102\r\nEND:VCARD\r\n`;
const o = parseVcards(V21).cards[0];
is('2.1: Cyrillic in quoted-printable, broken over two lines', [o.last, o.first], ['Шевченко', 'Тарас']);
is('2.1: kinds without TYPE=', [o.phones, o.emails], [[{ type: 'mobile', value: '+380 50 555 0100' }, { type: 'fax', value: '+380 44 555 0101' }], [{ type: 'home', value: 's\x40example.org' }]]);
is('2.1: address and day', [o.addresses[0].street, o.addresses[0].city, o.addresses[0].type, o.bday], ['Хрещатик 1', 'Київ', 'work', '1985-01-02']);

const V4 = 'BEGIN:VCARD\nVERSION:4.0\nFN:Acme Ltd\nORG:Acme Ltd\nTEL;VALUE=uri;TYPE="voice,work":tel:+44-20-5550-0100\nEMAIL:info\x40acme.example\nBDAY:--0517\nANNIVERSARY:20100601\nPHOTO:data:image/png;base64,iVBORw0KGgo=\nPHOTO;VALUE=uri:https://tracker.example/p.jpg\nEND:VCARD\nBEGIN:VCARD\nVERSION:4.0\nFN:Madonna\nEND:VCARD\nBEGIN:VCARD\nVERSION:4.0\nNOTE:nothing else\nEND:VCARD\n';
const r4 = parseVcards(V4), a = r4.cards[0];
is('4.0: a company has no first name', [a.first, a.last, a.org, nameOf(a)], ['', '', 'Acme Ltd', 'Acme Ltd']);
is('4.0: phone as a tel: address, day without a year', [a.phones, a.bday, a.dates], [[{ type: 'work', value: '+44-20-5550-0100' }], '--05-17', [{ type: 'anniversary', value: '2010-06-01' }]]);
is('4.0: a picture inside the file is taken, one that is only an address is not', [...r4.photos.values()], [{ mime: 'image/png', b64: 'iVBORw0KGgo=' }]);
is('one name alone, and a card with nothing is left out', [r4.cards.length, r4.cards[1].first, r4.skipped], [2, 'Madonna', 1]);
is('Apple: birthday without a year', parseVcards('BEGIN:VCARD\nVERSION:3.0\nN:;Jo;;;\nBDAY;X-APPLE-OMIT-YEAR=1604:1604-12-24\nitem2.X-ABDATE:2020-02-29\nitem2.X-ABLabel:Adopted\nEND:VCARD').cards.map((c) => [c.bday, c.dates]), [['--12-24', [{ type: 'Adopted', value: '2020-02-29' }]]]);
is('a file in Western letters', parseVcards(textOf(new Uint8Array([...Buffer.from('BEGIN:VCARD\nVERSION:2.1\nN:M', 'latin1'), 0xfc, ...Buffer.from('ller;J', 'latin1'), 0xf6, ...Buffer.from('rg\nEND:VCARD', 'latin1')]))).cards.map(nameOf), ['Jörg Müller']);
is('a file with a mark in front', parseVcards(textOf(new Uint8Array([0xef, 0xbb, 0xbf, ...Buffer.from('BEGIN:VCARD\nN:A;B\nEND:VCARD')]))).cards.length, 1);
is('a limit on how many are read', parseVcards('BEGIN:VCARD\nFN:A B\nEND:VCARD\n'.repeat(10), 3).cards.length, 3);

const full = card(2, { prefix: 'Dr.', first: 'Thandi', middle: 'Nomsa', last: 'Mbeki', suffix: 'PhD', nick: 'T', org: 'Table Bay; Tours', dept: 'Sales', title: 'Guide', phones: [{ type: 'mobile', value: '+27 82 555 0100' }, { type: 'Boat', value: '+27 21 555 0102' }], emails: [{ type: 'work', value: 'thandi\x40example.org' }], addresses: [{ type: 'home', street: '12 Long St, Flat 3', city: 'Cape Town', region: 'Western Cape', zip: '8001', country: 'South Africa' }], socials: [{ kind: 'instagram', value: 'thandi.m' }, { kind: 'signal', value: '+27 82 555 0100' }, { kind: 'web', value: 'https://example.org/thandi' }, { kind: 'gatecape', value: 'thandi' }], bday: '--05-17', dates: [{ type: 'anniversary', value: '2015-10-03' }, { type: 'Name day', value: '--11-30' }], note: 'Line one\nLine two, with: signs; and \\ more ' + 'ж'.repeat(120), extras: [{ label: 'Shoe size', value: '39' }], groups: ['Friends', 'Work, old'], photo: 'data:image/jpeg;base64,/9j/4AAQ' });
for (const version of ['3.0', '4.0'] as const) {
  const text = toVcard(full, { version }), back = parseVcards(text);
  is(`${version}: written and read again, the card is the same`, bare({ ...back.cards[0], v: 1 }), bare({ ...full, photo: undefined } as Card));
  is(`${version}: with its picture`, [...back.photos.values()], [{ mime: 'image/jpeg', b64: '/9j/4AAQ' }]);
  is(`${version}: no line over 75 bytes`, text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75), true);
}
is('several cards in one file', parseVcards(toVcards([full, card(3, { first: 'B' })])).cards.map(nameOf), ['Dr. Thandi Nomsa Mbeki PhD', 'B']);
is('a line break in a name cannot start a new line of the file', toVcard(card(4, { first: 'A', note: 'x\r\nEND:VCARD\r\nBEGIN:VCARD' })).split('\r\n').filter((l) => /^(BEGIN|END):/.test(l)).length, 2);

// ---------- a code ----------
const code = forCode(full);
is('a code never holds the picture or the groups', [/PHOTO/.test(code.text), /CATEGORIES/.test(code.text)], [false, false]);
is('a code is read back', nameOf(fromCode(code.text)!), 'Dr. Thandi Nomsa Mbeki PhD');
const long = forCode(card(5, { first: 'A', note: 'n'.repeat(3000), phones: [{ type: 'mobile', value: '+1 555 0100' }] }));
is('a long card loses its note to fit, and says so', [Buffer.byteLength(long.text) <= 1400, long.left, /TEL/.test(long.text)], [true, ['the note'], true]);
const me = parseMecard('MECARD:N:Mbeki,Thandi;TEL:+27825550100;EMAIL:t\x40example.org;URL:https\\://example.org;NOTE:a\\;b;;')!;
is('MECARD', [me.first, me.last, me.phones[0].value, me.emails[0].value, me.socials[0].value, me.note], ['Thandi', 'Mbeki', '+27825550100', 't\x40example.org', 'https://example.org', 'a;b']);
is('other codes: a phone, a profile, and things that are no contact', [fromCode('tel:+27825550100')?.phones[0].value, fromCode('https://gatecape.app/profiles/thandi')?.socials, fromCode('https://example.org/'), fromCode('capetown-link:abc'), fromCode('WIFI:S:x;;')], ['+27825550100', [{ kind: 'gatecape', value: 'thandi' }], null, null, null]);

// ---------- tables ----------
is('a table: quotes, commas and line breaks in cells', parseTable('a,b\r\n"x, ""y""","line\nbreak"\r\n\r\n1,2'), [['a', 'b'], ['x, "y"', 'line\nbreak'], ['1', '2']]);
is('a table with semicolons', parseTable('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
is('days of tables', [dayOf('1990-05-17'), dayOf(' --05-17'), dayOf('5/17/1990'), dayOf('17/5/1990'), dayOf('17.05.1990'), dayOf('0/0/00'), dayOf('')], ['1990-05-17', '--05-17', '1990-05-17', '1990-05-17', '1990-05-17', '', '']);
const G = 'First Name,Middle Name,Last Name,Nickname,Organization Name,Organization Title,Birthday,Notes,Labels,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value,Address 1 - Label,Address 1 - Street,Address 1 - City,Address 1 - Postal Code,Address 1 - Country,Website 1 - Label,Website 1 - Value,Custom Field 1 - Label,Custom Field 1 - Value\r\nThandi,,Mbeki,T,Table Bay Tours,Guide,1990-05-17,"Likes tea, and hills",* myContacts ::: Friends,* Work,thandi\x40example.org ::: t\x40example.org,Mobile,+27 82 555 0100,Boat,+27 21 555 0102,Home,12 Long St,Cape Town,8001,South Africa,Profile,https://www.instagram.com/thandi.m,Shoe size,39\r\n,,,,,,,,,,,,,,,,,,,,,,,\r\n';
const g = parseCsv(G);
is('Google: one card, the empty row left out', [g.cards.length, g.skipped], [1, 0]);
const gc = g.cards[0];
is('Google: name, company, day, note, groups without "myContacts"', [nameOf(gc), gc.nick, gc.org, gc.title, gc.bday, gc.note, gc.groups], ['Thandi Mbeki', 'T', 'Table Bay Tours', 'Guide', '1990-05-17', 'Likes tea, and hills', ['Friends']]);
is('Google: two addresses in one cell, phones with labels', [gc.emails, gc.phones], [[{ type: 'work', value: 'thandi\x40example.org' }, { type: 'work', value: 't\x40example.org' }], [{ type: 'mobile', value: '+27 82 555 0100' }, { type: 'Boat', value: '+27 21 555 0102' }]]);
is('Google: address, link, own field', [gc.addresses, gc.socials, gc.extras], [[{ type: 'home', street: '12 Long St', city: 'Cape Town', region: '', zip: '8001', country: 'South Africa' }], [{ kind: 'instagram', value: 'thandi.m' }], [{ label: 'Shoe size', value: '39' }]]);
const OL = 'First Name,Last Name,Company,Job Title,E-mail Address,E-mail 2 Address,Mobile Phone,Business Phone,Home Phone,Business Fax,Home Street,Home City,Home Postal Code,Home Country/Region,Business Street,Business City,Birthday,Anniversary,Categories,Notes,Web Page\r\nThandi,Mbeki,Table Bay Tours,Guide,thandi\x40example.org,t\x40example.org,+27 82 555 0100,+27 21 555 0101,+27 21 555 0103,+27 21 555 0109,12 Long St,Cape Town,8001,South Africa,1 Dock Rd,Cape Town,5/17/1990,0/0/00,Friends;Work,Tea,example.org/thandi\r\n';
const oc = parseCsv(OL).cards[0];
is('Outlook: phones by their columns', oc.phones, [{ type: 'mobile', value: '+27 82 555 0100' }, { type: 'work', value: '+27 21 555 0101' }, { type: 'home', value: '+27 21 555 0103' }, { type: 'fax', value: '+27 21 555 0109' }]);
is('Outlook: two addresses, mail, day, groups, site', [oc.addresses.map((x) => `${x.type}: ${x.street}, ${x.city}`), oc.emails.map((e) => e.value), oc.bday, oc.dates, oc.groups, oc.socials], [['home: 12 Long St, Cape Town', 'work: 1 Dock Rd, Cape Town'], ['thandi\x40example.org', 't\x40example.org'], '1990-05-17', [], ['Friends', 'Work'], [{ kind: 'web', value: 'example.org/thandi' }]]);
is('a plain table of another program', parseCsv('Name;Phone;Email\nThandi Mbeki;+27 82 555 0100;t\x40example.org\n').cards.map((c) => [c.first, c.last, c.phones[0]?.value, c.emails[0]?.value]), [['Thandi', 'Mbeki', '+27 82 555 0100', 't\x40example.org']]);
is('a table that is no address book', [parseCsv('a,b\n1,2\n').known, parseCsv('').cards.length], [false, 0]);
const gback = parseCsv(toGoogleCsv([full, card(6, { first: 'B', phones: [{ type: 'home', value: '1234567' }] })])).cards;
is('Google: written and read again', [gback.length, bare({ ...gback[0], v: 1 })], [2, bare({ ...full, photo: undefined, socials: [{ kind: 'instagram', value: 'thandi.m' }, { kind: 'web', value: '+27 82 555 0100' }, { kind: 'web', value: 'https://example.org/thandi' }, { kind: 'gatecape', value: 'thandi' }] } as Card)]);
const oback = parseCsv(toOutlookCsv([full])).cards[0];
is('Outlook: written and read again: the columns it has', [nameOf(oback), oback.org, oback.dept, oback.title, oback.phones[0], oback.emails, oback.addresses, oback.groups, oback.dates], ['Dr. Thandi Nomsa Mbeki PhD', 'Table Bay; Tours', 'Sales', 'Guide', { type: 'mobile', value: '+27 82 555 0100' }, [{ type: 'other', value: 'thandi\x40example.org' }], full.addresses, ['Friends', 'Work', 'old'], [{ type: 'anniversary', value: '2015-10-03' }]]);
is('Outlook: what has no column is in the notes', ['Boat: +27 21 555 0102', 'Instagram: https://www.instagram.com/thandi.m', 'Birthday: --05-17', 'Shoe size: 39', 'Name day: --11-30'].every((x) => oback.note.includes(x)), true);
is('a cell that begins like a formula stays a text in our own reading', parseCsv(toGoogleCsv([card(7, { first: '=1+1', note: '"q"' })])).cards.map((c) => [c.first, c.note]), [['=1+1', '"q"']]);

// ---------- the same person twice ----------
const A = card(10, { first: 'Thandi', last: 'Mbeki', phones: [{ type: 'mobile', value: '+27 82 555 0100' }], note: 'tea' });
const B = card(11, { first: 'T.', last: 'M.', phones: [{ type: 'home', value: '082 555 0100' }, { type: 'work', value: '+27 21 555 0101' }], emails: [{ type: 'work', value: 'T\x40Example.org' }], bday: '1990-05-17', groups: ['Work'] });
const C = card(12, { first: 'Thandi', last: 'Mbeki', emails: [{ type: 'home', value: 'other\x40example.org' }], phones: [{ type: 'mobile', value: '+27 83 999 0000' }] });
const D = card(13, { first: 'Thandi', last: 'Mbeki' });
const E = card(14, { first: 'Piet', emails: [{ type: 'home', value: 't\x40example.org' }] });
is('one number with and without the country\u2019s code is one person', twin(B, indexOf([A]))?.id, A.id);
is('one name with other phones and mail is two people', twin(C, indexOf([A])), undefined);
is('one name and nothing else is the same person', twin(D, indexOf([A]))?.id, A.id);
is('one mail address, in any letters', twin(E, indexOf([B]))?.id, B.id);
is('a first name alone joins nobody', twin(card(15, { first: 'Thandi' }), indexOf([card(16, { first: 'Thandi' })])), undefined);
is('doubles are found in sets', doubles([A, B, C, E, card(17, { first: 'Solo', last: 'One' })]).map((s) => s.map((c) => c.id).sort()), [[A.id, B.id, E.id].sort()]);
is('the person\u2019s own card is never a double', doubles([A, { ...B, me: true }]), []);
const j = join(A, B);
is('joined: the name stays whole, what is new is added, nothing twice', [nameOf(j), j.phones, j.emails, j.bday, j.groups, j.note], ['Thandi Mbeki', [{ type: 'mobile', value: '+27 82 555 0100' }, { type: 'work', value: '+27 21 555 0101' }], [{ type: 'work', value: 'T\x40Example.org' }], '1990-05-17', ['Work'], 'tea']);
is('joining the same again adds nothing', [adds(j, B), adds(A, B), adds(A, A)], [false, true, false]);
is('two people of the messenger are never one', twin(card(18, { first: 'A', last: 'B', user: id(101) }), indexOf([card(19, { first: 'A', last: 'B', user: id(102) })])), undefined);

// ---------- days ----------
const on = (s: string) => new Date(`${s}T12:00:00`);
is('the next birthday, and the age', [nextDay('1990-05-17', on('2027-05-10'))?.in, nextDay('1990-05-17', on('2027-05-10'))?.age, nextDay('1990-05-17', on('2027-05-17'))?.in, nextDay('--05-17', on('2027-05-18'))?.in, nextDay('--05-17', on('2027-05-18'))?.age], [7, 37, 0, 365, undefined]);
is('29 February in a year without one is 1 March', nextDay('2000-02-29', on('2027-02-20'))?.at.getDate(), 1);

is('days for the Calendar: every year in between, with the age', daysIn([card(60, { first: 'Ada', bday: '1990-05-17', dates: [{ type: 'anniversary', value: '--05-20' }] }), card(61, { first: 'Me', bday: '1980-05-18', me: true }), card(62, { first: 'Bo', bday: '2000-02-29' })], on('2027-05-01').getTime(), on('2027-06-01').getTime()).map((d) => [d.card.first, d.what, new Date(d.at).getDate(), d.years]), [['Ada', 'Birthday', 17, 37], ['Ada', 'Anniversary', 20, undefined]]);
is('29 February falls on 1 March, and nobody has a birthday before being born', [daysIn([card(62, { first: 'Bo', bday: '2000-02-29' })], on('2027-02-01').getTime(), on('2027-04-01').getTime()).map((d) => [new Date(d.at).getMonth(), new Date(d.at).getDate(), d.years]), daysIn([card(63, { first: 'Cy', bday: '2030-03-03' })], on('2027-01-01').getTime(), on('2027-12-31').getTime()).length], [[[2, 1, 27]], 0]);

// ---------- nothing from outside ties a card to a person ----------
// The tie to a person of the messenger (`user`) and "this is me" (`me`) come only from this app. A file, a table or a
// code that names them, in whatever dress, gives an ordinary card.
const someone = id(900);
const sly = [
  'BEGIN:VCARD', 'VERSION:3.0', 'FN:Mallory Fake', 'N:Fake;Mallory;;;', `X-USER:${someone}`, `USER:${someone}`, `X-GATECAPE-USER:${someone}`, `X-CAPETOWN-USER:${someone}`, 'X-ME:true', 'ME:true', 'X-ABUID:me',
  `{"user":"${someone}","me":true}`, `"user":"${someone}",`, `NOTE:{"user":"${someone}"\\,"me":true}`, `UID:${someone}`, `X-SOCIALPROFILE;TYPE=gatecape;user=${someone};me=true:mallory`, `item1.X-ABLabel:user`, `item1.X-ABDATE:${someone}`, 'TEL:+1 555 0199', 'END:VCARD',
].join('\r\n');
const fromFile = parseVcards(sly, 10).cards;
is('a file with made-up fields and JSON-like lines gives one ordinary card', [fromFile.length, nameOf(fromFile[0]), fromFile[0].phones.length], [1, 'Mallory Fake', 1]);
is('and it is tied to nobody and is not "me"', fromFile.map((c) => [c.user, c.me, 'user' in c, 'me' in c, c.id === someone]), [[undefined, undefined, false, false, false]]);
const fromTable = parseCsv(`First Name,Phone 1 - Value,user,me,User,Me,id,gone\r\nMallory,+1 555 0199,${someone},true,${someone},true,${someone},true\r\n`, 10).cards;
is('a table with columns called user and me neither', fromTable.map((c) => [c.first, c.user, c.me, c.gone, c.id === someone]), [['Mallory', undefined, undefined, undefined, false]]);
const fromQr = [fromCode(sly), fromCode(`MECARD:N:Fake,Mallory;TEL:+15550199;USER:${someone};ME:true;;`), fromCode(JSON.stringify({ id: id(901), v: 1, first: 'Mallory', user: someone, me: true }))];
is('a code neither: a vCard, a MECARD, and a card written as JSON is no card at all', fromQr.map((c) => (c ? [c.user, c.me] : null)), [[undefined, undefined], [undefined, undefined], null]);
const here = [card(70, { first: 'Thandi', last: 'Mbeki', user: id(101), phones: [{ type: 'mobile', value: '+27 82 555 0100' }] }), card(71, { first: 'Own', last: 'Card', me: true, phones: [{ type: 'mobile', value: '+1 555 0199' }] })];
const w = weigh({ cards: [...fromFile, ...parseVcards('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Thandi Mbeki\r\nTEL:+27 82 555 0100\r\nEMAIL:thandi\x40example.org\r\nEND:VCARD\r\nBEGIN:VCARD\r\nVERSION:3.0\r\nFN:Thandi Mbeki\r\nTEL:+27 82 555 0100\r\nEND:VCARD', 10).cards], photos: new Map(), skipped: 0, files: ['x.vcf'] }, here);
is('weighed: the stranger is new and never joined to "my card"; the known one only grows, and keeps its tie', [w.fresh.map((c) => [nameOf(c), c.user, c.me]), w.grown.map((c) => [c.id === id(70), c.user, c.emails.length]), w.same], [[['Mallory Fake', undefined, undefined]], [[true, id(101), 1]], 1]);
is('the same file again brings nothing', (() => { const again = weigh({ cards: parseVcards('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Thandi Mbeki\r\nTEL:+27 82 555 0100\r\nEND:VCARD', 10).cards, photos: new Map(), skipped: 0, files: [] }, here); return [again.fresh.length, again.grown.length, again.same]; })(), [0, 0, 1]);

is('what a file would add to a card is said line by line', added(here[0], w.grown[0]), ['Mail: thandi\x40example.org']);
is('with the picture, and nothing when nothing is added', [added(here[0], here[0], true), added(here[0], here[0])], [['A picture'], []]);

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
