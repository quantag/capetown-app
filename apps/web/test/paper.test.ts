// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Documents: the reader for XML, the checks on a document from outside, and Word and OpenDocument files written and
// read back, without a browser. Run: npx tsx apps/web/test/paper.test.ts
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { fromDocx, toDocx, unpack } from '../src/lib/paper/docx';
import { fromOdt, toOdt } from '../src/lib/paper/odt';
import { docFrom, fromB64, fromText, paperFrom, plainText, toB64, wordCount, type PNode, type Paper } from '../src/lib/paper/model';
import { parseXml, textOf, kid, esc } from '../src/lib/paper/xml';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g?.slice(0, 600)}, want ${w?.slice(0, 600)}`}`); };
const here = dirname(fileURLToPath(import.meta.url));

// ---------- XML ----------
const x = parseXml('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY big "aaaaaaaaaa">]><a xmlns:q="http://schemas.openxmlformats.org/wordprocessingml/2006/main" one="1 &amp; 2"><!-- no --><q:p q:val=\'x\'>T&lt;&#65;&#x42;&big;<![CDATA[<raw>]]></q:p><empty/></a>');
is('names take the prefix we know', [x.name, kid(x, 'w:p')?.attrs['w:val'], x.attrs.one], ['a', 'x', '1 & 2']);
is('signs, and nothing a file defines itself', textOf(kid(x, 'w:p')!), 'T<AB&big;<raw>');
is('too deep is refused', (() => { try { parseXml('<a>'.repeat(300)); return 'read'; } catch { return 'refused'; } })(), 'refused');
is('escaping', esc('a<b>&"c\u0001'), 'a&lt;b&gt;&amp;&quot;c');
is('base64 there and back', [...fromB64(toB64(new Uint8Array([1, 2, 3, 250, 251])))], [1, 2, 3, 250, 251]);

// ---------- a document from outside ----------
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const wild = docFrom({ type: 'doc', content: [
  { type: 'paragraph', attrs: { align: 'sideways', onclick: 'x' }, content: [
    { type: 'text', text: 'ok', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'strong' }, { type: 'strong' }, { type: 'color', attrs: { c: 'red;background:url(x)' } }, { type: 'nonsense' }] },
    { type: 'image', attrs: { src: 'https://example.com/x.png', w: 10, h: 10 } }, { type: 'image', attrs: { src: 'data:image/svg+xml;base64,AAAA', w: 10, h: 10 } },
    { type: 'script', text: 'x' }, { type: 'text', text: '' },
  ] },
  { type: 'iframe' },
  { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'heading', attrs: { level: 9 } }] }, { type: 'paragraph' }] },
  { type: 'table', content: [{ type: 'table_row', content: [{ type: 'table_cell', attrs: { colspan: 2, rowspan: 5 } }, { type: 'table_cell' }] }, { type: 'table_row', content: [{ type: 'table_cell' }] }] },
] });
is('only what a document can have is taken', wild, { type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text: 'ok', marks: [{ type: 'strong' }] }] },
  { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph' }, { type: 'heading', attrs: { level: 3 } }] }] },
  { type: 'table', content: [
    { type: 'table_row', content: [{ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph' }] }, { type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph' }] }] },
    { type: 'table_row', content: [{ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph' }] }, { type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph' }] }] },
  ] },
] });
is('not a document', [docFrom(null), docFrom({ type: 'paragraph' }), paperFrom({ id: '', doc: { type: 'doc' } })], [null, null, null]);
is('an empty one gets a paragraph', docFrom({ type: 'doc' }), { type: 'doc', content: [{ type: 'paragraph' }] });
is('text into paragraphs, and words counted', [plainText(fromText('one two\r\n\r\nthree')), wordCount(fromText('one two\n\nthree'))], ['one two\n\nthree', 3]);

// ---------- files there and back ----------
const t = (text: string, ...marks: PNode['marks'] & object): PNode => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content: PNode[]): PNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const cell = (type: string, attrs: object, ...content: PNode[]): PNode => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null, ...attrs }, content });
const rich: PNode = { type: 'doc', content: [
  { type: 'heading', attrs: { level: 1, align: 'center' }, content: [t('Report & <Plan>')] },
  p(t('Plain, '), t('bold', { type: 'strong' }), t(' italic', { type: 'em' }), t(' under', { type: 'underline' }), t(' struck', { type: 'strike' }), t('2', { type: 'sup' }), t('n', { type: 'sub' }), t('  two spaces\tand a tab ')),
  { type: 'paragraph', attrs: { align: 'justify' }, content: [t('Red', { type: 'color', attrs: { c: '#c0392b' } }), t(' marked', { type: 'back', attrs: { c: '#fff2a8' } }), t(' big', { type: 'size', attrs: { pt: 18 } }), t(' serif', { type: 'font', attrs: { f: 'serif' } }), t(' mono', { type: 'font', attrs: { f: 'mono' } }), { type: 'hard_break' }, t('a link', { type: 'link', attrs: { href: 'https://example.com/a?b=1&c=2' } }), t(' Привіт, 你好')] },
  { type: 'heading', attrs: { level: 2 }, content: [t('Lists')] },
  { type: 'bullet_list', content: [
    { type: 'list_item', content: [p(t('one'))] },
    { type: 'list_item', content: [p(t('two')), { type: 'ordered_list', attrs: { start: 1 }, content: [{ type: 'list_item', content: [p(t('two a'))] }, { type: 'list_item', content: [p(t('two b'))] }] }] },
  ] },
  { type: 'ordered_list', attrs: { start: 3 }, content: [{ type: 'list_item', content: [p(t('third'))] }, { type: 'list_item', content: [p(t('fourth'))] }] },
  { type: 'heading', attrs: { level: 3, align: 'right' }, content: [t('Table')] },
  { type: 'table', content: [
    { type: 'table_row', content: [cell('table_header', { colwidth: [100] }, p(t('Item'))), cell('table_header', { colwidth: [200] }, p(t('Note'))), cell('table_header', { colwidth: [120] }, p(t('Sum')))] },
    { type: 'table_row', content: [cell('table_cell', { rowspan: 2, colwidth: [100] }, p(t('tall'))), cell('table_cell', { colspan: 2, colwidth: [200, 120] }, p(t('wide', { type: 'strong' })))] },
    { type: 'table_row', content: [cell('table_cell', { colwidth: [200] }, p(t('x')), { type: 'bullet_list', content: [{ type: 'list_item', content: [p(t('in a cell'))] }] }), cell('table_cell', { colwidth: [120] }, p())] },
  ] },
  p({ type: 'image', attrs: { src: PNG, w: 120, h: 80, alt: 'A dot' } }),
  { type: 'page_break' },
  p(t('On the next page')),
  p(),
] };
const paper: Paper = { id: 'a', name: 'Report', at: 1_800_000_000_000, doc: docFrom(rich)! };
is('the test document is a sound one', paper.doc, rich);

const docx = toDocx(paper), odt = toOdt(paper);
is('Word file read back', docFrom(fromDocx(docx).doc), rich);
is('nothing was left out of it', [...fromDocx(docx).lost], []);
is('OpenDocument file read back', docFrom(fromOdt(odt).doc), rich);
is('nothing was left out of it', [...fromOdt(odt).lost], []);
const zip = unzipSync(odt);
is('an OpenDocument file names its format first', [Object.keys(zip)[0], strFromU8(zip.mimetype), new TextDecoder().decode(odt.slice(30, 38))], ['mimetype', 'application/vnd.oasis.opendocument.text', 'mimetype']);
is('each file is one of its own kind only', [(() => { try { fromOdt(docx); return 'read'; } catch { return 'refused'; } })(), (() => { try { fromDocx(odt); return 'read'; } catch { return 'refused'; } })()], ['refused', 'refused']);
// A zip that lies: its entry says 100 bytes and would inflate to 300 MB. Unpacking stops at what it says.
{
  const lie = zipSync({ 'word/document.xml': new Uint8Array(300_000_000) }, { level: 6 }), dv = new DataView(lie.buffer, lie.byteOffset, lie.byteLength);
  for (let i = 0; i + 28 < lie.length; i++) { const sig = dv.getUint32(i, true); if (sig === 0x04034b50) dv.setUint32(i + 22, 100, true); else if (sig === 0x02014b50) dv.setUint32(i + 24, 100, true); }
  const t0 = Date.now(), got = unpack(lie, () => true)['word/document.xml'];
  is('a zip that lies about a size gives no more than it says, at once', [got.length, Date.now() - t0 < 1000], [100, true]);
  is('and is not read as a document', (() => { try { fromDocx(lie); return 'read'; } catch { return 'refused'; } })(), 'refused');
}
is('a file that unpacks into too much is refused', (() => { try { fromDocx(zipSync({ 'word/document.xml': new Uint8Array(90_000_000) })); return 'read'; } catch { return 'refused'; } })(), 'refused');

// What other programs write and we do not: named, and the text still comes.
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const foreign = zipSync({
  'word/document.xml': strToU8(`<w:document ${W}><w:body>
    <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Big</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr><w:r><w:t xml:space="preserve">styled </w:t></w:r><w:ins><w:r><w:t>added</w:t></w:r></w:ins><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:rPr><w:b w:val="0"/><w:highlight w:val="yellow"/></w:rPr><w:t> plain</w:t></w:r></w:p>
    <w:p><w:hyperlink r:id="rId9"><w:r><w:t>bad link</w:t></w:r></w:hyperlink><w:r><w:br w:type="page"/><w:t>after</w:t></w:r></w:p>
    <w:sectPr><w:cols w:num="2"/></w:sectPr></w:body></w:document>`),
  'word/styles.xml': strToU8(`<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:sz w:val="56"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:rPr><w:b/><w:i/><w:sz w:val="24"/><w:rFonts w:ascii="Georgia"/></w:rPr></w:style></w:styles>`),
  'word/_rels/document.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Target="javascript:alert(1)" TargetMode="External"/></Relationships>'),
  'word/header1.xml': strToU8(`<w:hdr ${W}><w:p><w:r><w:t>Top</w:t></w:r></w:p></w:hdr>`),
});
const f = fromDocx(foreign);
const q = [{ type: 'strong' }, { type: 'em' }, { type: 'font', attrs: { f: 'serif' } }];
is('styles, changes and breaks of a Word file', docFrom(f.doc), { type: 'doc', content: [
  { type: 'heading', attrs: { level: 1 }, content: [t('Big')] },
  p(t('styled added', ...q), { type: 'text', text: ' plain', marks: [{ type: 'em' }, { type: 'back', attrs: { c: '#ffff00' } }, { type: 'font', attrs: { f: 'serif' } }] }),
  p(t('bad link')), { type: 'page_break' }, p(t('after')),
] });
is('what was left out is named', [...f.lost].sort(), ['columns of text', 'footnotes', 'headers and footers', 'tracked changes (taken as accepted)']);

// Files written by LibreOffice.
for (const kind of ['docx', 'odt'] as const) {
  const made = (kind === 'docx' ? fromDocx : fromOdt)(new Uint8Array(readFileSync(join(here, 'fixtures', `writer.${kind}`))));
  const d = docFrom(made.doc)!, flat = JSON.stringify(d);
  is(`LibreOffice ${kind}: the text`, plainText(d).split('\n').filter(Boolean).slice(0, 4), ['Quarterly report', 'Bold, italic and underlined words, and a link.', 'first', 'second']);
  is(`LibreOffice ${kind}: what it is made of`, ['"heading"', '"strong"', '"em"', '"underline"', '"link"', '"bullet_list"', '"ordered_list"', '"table"', '"image"', '"colspan":2', '"center"'].filter((s) => !flat.includes(s)), []);
}

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
