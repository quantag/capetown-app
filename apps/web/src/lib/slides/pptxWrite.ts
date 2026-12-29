// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { strToU8, zipSync, type Zippable } from 'fflate';
import { linkHref, pictureOf } from '../paper/model';
import { esc } from '../paper/xml';
import { LAYOUTS, LAYOUT_NAMES, W, isEmpty, places, type Box, type Deck, type Font, type Inline, type Item, type Line, type Palette, type Para, type Slide } from './model';
import { PPTX_SHAPE } from './shapes';
import { FACE, THEMES, decor, hex, mix, palette } from './themes';

/**
 * A presentation as a .pptx file, made on the device. The theme goes along as a theme of the file, with a layout for
 * each of ours, so that another program offers the same places and colours for new slides. Everything on a slide also
 * says itself where it is and how it looks: a program that knows no layouts shows the same.
 */
export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
/** The theme of a file made here begins its name with this; ./pptxRead.ts then knows the colours by name again. */
export const OUR_THEME = 'Slides';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
const emu = (v: number) => Math.round(v * 9525);
/** The names of our colours in the file. */
const SCHEME: Record<string, string> = { bg: 'bg1', fg: 'tx1', soft: 'tx2', a1: 'accent1', a2: 'accent2', a3: 'accent3', a4: 'accent4', a5: 'accent5', a6: 'accent6' };
const colour = (c: string, op = 1): string => { const a = op < 1 ? `<a:alpha val="${Math.round(op * 100000)}"/>` : ''; return c[0] === '#' ? `<a:srgbClr val="${c.slice(1).toUpperCase()}">${a}</a:srgbClr>` : `<a:schemeClr val="${SCHEME[c]}">${a}</a:schemeClr>`; };
const solid = (c: string, op?: number) => `<a:solidFill>${colour(c, op)}</a:solidFill>`;

export function toPptx(d: Deck): Uint8Array<ArrayBuffer> {
  const pal: Palette = palette(d), files: Zippable = {}, media = new Map<string, string>(), kinds = new Set<string>(), parts: [string, string][] = [];
  const add = (name: string, xml: string, type?: string) => { files[name] = strToU8(HEAD + xml); if (type) parts.push([`/${name}`, type]); };
  const rels = (list: [string, string, string, boolean?][]) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target, out]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${esc(target)}"${out ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  const picture = (key: string): string | null => {
    const had = media.get(key); if (had) return had;
    const p = pictureOf(d.pics[key] ?? ''); if (!p) return null;
    const name = `image${media.size + 1}.${p.ext}`; kinds.add(p.ext); files[`ppt/media/${name}`] = [p.bytes, { level: 0 }]; media.set(key, name); return name;
  };
  const face = (f: Font, own: Font): string => (f === own ? '' : `<a:latin typeface="${FACE[f]}"/><a:cs typeface="${FACE[f]}"/>`);

  /** One slide, layout or master: its shapes, and what they refer to. */
  const sheet = (first: number) => {
    const list: [string, string, string, boolean?][] = [];
    let id = 1, rid = first;
    const rel = (type: string, target: string, out = false) => { const had = list.find((l) => l[1] === type && l[2] === target); if (had) return had[0]; const r = `rId${++rid}`; list.push([r, type, target, out]); return r; };
    const run = (n: Inline, b: Box, isTitle: boolean): string => {
      const m = (t: string) => n.marks?.find((x) => x.type === t)?.attrs, on = (t: string) => n.marks?.some((x) => x.type === t);
      const pt = (m('size')?.pt as number | undefined) ?? b.pt, c = (m('color')?.c as string | undefined) ?? b.color ?? 'fg', f = (m('font')?.f as Font | undefined) ?? b.font ?? (isTitle ? pal.head : pal.body), href = linkHref(m('link')?.href);
      const pr = `lang="en-US" sz="${Math.round(pt * 100)}" b="${b.bold || on('strong') ? 1 : 0}"${on('em') ? ' i="1"' : ''}${on('underline') ? ' u="sng"' : ''}${on('strike') ? ' strike="sngStrike"' : ''} dirty="0"`;
      const inside = `${solid(c)}${face(f, isTitle ? pal.head : pal.body)}${href ? `<a:hlinkClick r:id="${rel('hyperlink', href, true)}"/>` : ''}`;
      return n.type === 'hard_break' ? `<a:br><a:rPr ${pr}>${inside}</a:rPr></a:br>` : `<a:r><a:rPr ${pr}>${inside}</a:rPr><a:t>${esc(n.text ?? '')}</a:t></a:r>`;
    };
    const para = (p: Para, b: Box, i: number): string => {
      const { align, list: l, lvl } = p.attrs, isTitle = b.role === 'title', step = Math.round(b.pt * 1.1 * 12700);
      const pr = `<a:pPr marL="${l ? step * (lvl + 1) : 0}" indent="${l ? -step : 0}" algn="${align === 'center' ? 'ctr' : align === 'right' ? 'r' : align === 'justify' ? 'just' : 'l'}"${l && lvl ? ` lvl="${lvl}"` : ''}><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPct val="${i ? 20000 : 0}"/></a:spcBef>${l === 'bullet' ? '<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>' : l === 'number' ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>' : '<a:buNone/>'}</a:pPr>`;
      const end = `<a:endParaRPr lang="en-US" sz="${Math.round(b.pt * 100)}" dirty="0"/>`;
      return `<a:p>${pr}${(p.content ?? []).map((n) => run(n, b, isTitle)).join('')}${p.content?.length ? '' : end}</a:p>`;
    };
    const xfrm = (i: Item, tag = 'a:xfrm') => `<${tag}${i.rot ? ` rot="${Math.round(((i.rot % 360) + 360) % 360 * 60000)}"` : ''}${i.fh ? ' flipH="1"' : ''}${i.fv ? ' flipV="1"' : ''}><a:off x="${emu(i.x)}" y="${emu(i.y)}"/><a:ext cx="${emu(i.w)}" cy="${emu(i.h)}"/></${tag}>`;
    const ln = (c: string | undefined, w = 2, more = '') => (c ? `<a:ln w="${emu(w)}">${solid(c)}${more}</a:ln>` : '<a:ln><a:noFill/></a:ln>');
    const geometry = (b: Box): string => {
      if (b.shape === 'path') {
        const cmds = (b.path ?? '').match(/[MLCQZ]|-?\d*\.?\d+/g) ?? [], WANT: Record<string, [string, number]> = { M: ['moveTo', 1], L: ['lnTo', 1], C: ['cubicBezTo', 3], Q: ['quadBezTo', 2] };
        let out = '', cmd = 'M';
        for (let i = 0; i < cmds.length;) {
          if (/[A-Z]/.test(cmds[i])) { cmd = cmds[i++]; if (cmd === 'Z') out += '<a:close/>'; continue; }
          const w = WANT[cmd]; if (!w || i + w[1] * 2 > cmds.length) break;
          let pts = ''; for (let k = 0; k < w[1]; k++, i += 2) pts += `<a:pt x="${Math.round(Number(cmds[i]) * 100)}" y="${Math.round(Number(cmds[i + 1]) * 100)}"/>`;
          out += `<a:${w[0]}>${pts}</a:${w[0]}>`; if (cmd === 'M') cmd = 'L';
        }
        return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="100000" h="100000">${out}</a:path></a:pathLst></a:custGeom>`;
      }
      const adj = b.shape === 'round' && b.r !== undefined ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(b.r * 100000)}"/></a:avLst>` : '<a:avLst/>';
      return `<a:prstGeom prst="${b.shape === 'none' ? 'rect' : PPTX_SHAPE[b.shape]}">${adj}</a:prstGeom>`;
    };
    const shape = (b: Box, ph = '', prompt = ''): string => {
      const n = ++id, text = b.shape === 'none', body = prompt ? `<a:p>${prompt}</a:p>` : b.text.map((p, i) => para(p, b, i)).join('');
      const fit = b.fit && b.fit < 1 ? `<a:normAutofit fontScale="${Math.round(b.fit * 100000)}"/>` : '';
      return `<p:sp><p:nvSpPr><p:cNvPr id="${n}" name="${ph ? 'Placeholder' : text ? 'Text' : 'Shape'} ${n}"/><p:cNvSpPr${text && !ph ? ' txBox="1"' : ''}/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${xfrm(b)}${geometry(b)}${b.fill ? solid(b.fill, b.op) : '<a:noFill/>'}${ln(b.line, b.lw)}</p:spPr><p:txBody><a:bodyPr wrap="${b.nowrap ? 'none' : 'square'}" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="${b.v === 'middle' ? 'ctr' : b.v === 'bottom' ? 'b' : 't'}">${fit}</a:bodyPr><a:lstStyle/>${body}</p:txBody></p:sp>`;
    };
    const line = (l: Line): string => { const n = ++id; return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${n}" name="Line ${n}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(l)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${ln(l.line, l.lw, `${l.dash ? '<a:prstDash val="dash"/>' : ''}<a:round/>${l.from ? '<a:headEnd type="triangle"/>' : ''}${l.to ? '<a:tailEnd type="triangle"/>' : ''}`)}</p:spPr></p:cxnSp>`; };
    const item = (i: Item, ph = ''): string => {
      if (i.k === 'box') return shape(i, ph);
      if (i.k === 'line') return line(i);
      const name = picture(i.pic); if (!name) return '';
      const n = ++id; return `<p:pic><p:nvPicPr><p:cNvPr id="${n}" name="Picture ${n}" descr="${esc(i.alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rel('image', `../media/${name}`)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(i)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    };
    const tree = (inside: string) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${inside}</p:spTree>`;
    return { list, item, shape, tree };
  };
  const ground = (c: string) => `<p:bg><p:bgPr>${solid(c)}<a:effectLst/></p:bgPr></p:bg>`;
  /** Which place of its layout each written item takes. */
  const holders = (s: Slide): Map<string, string> => {
    const out = new Map<string, string>(), offered = places(s.lay, d.h), count: Record<string, number> = {};
    for (const i of s.items) if (i.k === 'box' && (i.role === 'title' || i.role === 'sub' || i.role === 'body')) {
      const nth = count[i.role] = (count[i.role] ?? 0) + 1, at = offered.map((o, k) => ({ o, k })).filter((x) => x.o.role === i.role)[nth - 1];
      if (at) out.set(i.id, holder(i.role, at.k, s.lay === 'title'));
    }
    return out;
  };
  const holder = (role: Box['role'], idx: number, first: boolean) => (role === 'title' ? `<p:ph type="${first ? 'ctrTitle' : 'title'}"/>` : `<p:ph type="${role === 'sub' ? 'subTitle' : 'body'}" idx="${idx + 10}"/>`);

  // ---------- the slides ----------
  const slideRels: [string, string, string, boolean?][] = [], notesOf: number[] = [];
  d.slides.forEach((s, i) => {
    const n = i + 1, sh = sheet(1), hold = holders(s), back = s.back !== undefined ? d.backs?.[s.back] ?? [] : [];
    // An empty place to fill is something for the person who edits here, not for the file.
    const inside = [...back, ...s.items].filter((x) => !(x.k === 'box' && x.role && isEmpty(x.text) && !x.fill && !x.line)).map((x) => sh.item(x, hold.get(x.id) ?? '')).join('');
    if (s.notes) {
      notesOf.push(n);
      sh.list.push(['rId900', 'notesSlide', `../notesSlides/notesSlide${n}.xml`]);
      add(`ppt/notesSlides/notesSlide${n}.xml`, `<p:notes ${NS}><p:cSld>${sheet(1).tree(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${s.notes.split('\n').map((t) => `<a:p>${t ? `<a:r><a:rPr lang="en-US"/><a:t>${esc(t)}</a:t></a:r>` : ''}</a:p>`).join('')}</p:txBody></p:sp>`)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`, 'presentationml.notesSlide');
      add(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, rels([['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'], ['rId2', 'slide', `../slides/slide${n}.xml`]]));
    }
    add(`ppt/slides/slide${n}.xml`, `<p:sld ${NS}${s.hidden ? ' show="0"' : ''}><p:cSld>${s.bg ? ground(s.bg) : ''}${sh.tree(inside)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`, 'presentationml.slide');
    add(`ppt/slides/_rels/slide${n}.xml.rels`, rels([['rId1', 'slideLayout', `../slideLayouts/slideLayout${LAYOUTS.indexOf(s.lay) + 1}.xml`], ...sh.list]));
    slideRels.push([`rId${100 + n}`, 'slide', `slides/slide${n}.xml`]);
  });

  // ---------- layouts, master, theme ----------
  LAYOUTS.forEach((lay, i) => {
    const sh = sheet(1), bg = lay === 'section' ? 'a1' : undefined;
    const PROMPT: Record<string, string> = { title: 'Title', sub: 'Subtitle', body: 'Text' };
    const spots = places(lay, d.h).map((b, k) => (b.role === 'pic' ? '' : sh.shape(b, holder(b.role, k, lay === 'title'), `<a:pPr marL="${b.role === 'body' ? 342900 : 0}" indent="${b.role === 'body' ? -342900 : 0}" algn="${b.text[0].attrs.align === 'center' ? 'ctr' : 'l'}">${b.role === 'body' ? '<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>' : '<a:buNone/>'}</a:pPr><a:r><a:rPr lang="en-US" sz="${b.pt * 100}" b="${b.bold ? 1 : 0}">${solid(b.color ?? 'fg')}</a:rPr><a:t>${PROMPT[b.role!]}</a:t></a:r>`))).join('');
    add(`ppt/slideLayouts/slideLayout${i + 1}.xml`, `<p:sldLayout ${NS} preserve="1"${lay === 'title' ? ' type="title"' : lay === 'blank' ? ' type="blank"' : ''}><p:cSld name="${LAYOUT_NAMES[lay]}">${bg ? ground(bg) : ''}${sh.tree(decor(d, { lay, bg }).map((b) => sh.item(b)).join('') + spots)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`, 'presentationml.slideLayout');
    add(`ppt/slideLayouts/_rels/slideLayout${i + 1}.xml.rels`, rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml'], ...sh.list]));
  });
  const levels = (sz: number, c: string, font: string, bold: boolean, dots: boolean) => Array.from({ length: 9 }, (_, l) => `<a:lvl${l + 1}pPr marL="${dots ? 342900 * (l + 1) : 0}" indent="${dots ? -342900 : 0}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc>${dots ? '<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>' : '<a:buNone/>'}<a:defRPr sz="${sz * 100}" b="${bold ? 1 : 0}" kern="1200">${solid(c)}<a:latin typeface="${font}"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${l + 1}pPr>`).join('');
  const MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const master = sheet(100), [mt, mb] = places('text', d.h);
  add('ppt/slideMasters/slideMaster1.xml', `<p:sldMaster ${NS}><p:cSld>${ground('bg')}${master.tree(master.shape(mt, '<p:ph type="title"/>', '<a:r><a:rPr lang="en-US"/><a:t>Title</a:t></a:r>') + master.shape(mb, '<p:ph type="body" idx="1"/>', '<a:r><a:rPr lang="en-US"/><a:t>Text</a:t></a:r>'))}</p:cSld>${MAP}<p:sldLayoutIdLst>${LAYOUTS.map((_, i) => `<p:sldLayoutId id="${2147483649 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles><p:titleStyle>${levels(36, 'fg', '+mj-lt', true, false)}</p:titleStyle><p:bodyStyle>${levels(24, 'fg', '+mn-lt', false, true)}</p:bodyStyle><p:otherStyle>${levels(18, 'fg', '+mn-lt', false, false)}</p:otherStyle></p:txStyles></p:sldMaster>`, 'presentationml.slideMaster');
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([...LAYOUTS.map((_, i): [string, string, string] => [`rId${i + 1}`, 'slideLayout', `../slideLayouts/slideLayout${i + 1}.xml`]), ['rId50', 'theme', '../theme/theme1.xml']]));
  const c = (name: string, v: string) => `<a:${name}><a:srgbClr val="${hex(pal, v).slice(1).toUpperCase()}"/></a:${name}>`, name = d.own ? 'Own colours' : `${OUR_THEME} ${THEMES[d.theme].name}`;
  const fill3 = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3), ln3 = [6350, 12700, 19050].map((w) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`).join('');
  const theme = `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements><a:clrScheme name="${name}">${c('dk1', 'fg')}${c('lt1', 'bg')}${c('dk2', 'soft')}${c('lt2', mix(pal.bg, pal.fg, 0.08))}${[1, 2, 3, 4, 5, 6].map((i) => c(`accent${i}`, `a${i}`)).join('')}${c('hlink', 'a1')}${c('folHlink', 'a5')}</a:clrScheme><a:fontScheme name="${name}"><a:majorFont><a:latin typeface="${FACE[pal.head]}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${FACE[pal.body]}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Plain"><a:fillStyleLst>${fill3}</a:fillStyleLst><a:lnStyleLst>${ln3}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill3}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  add('ppt/theme/theme1.xml', theme, 'theme');
  if (notesOf.length) {
    add('ppt/theme/theme2.xml', theme, 'theme');
    add('ppt/notesMasters/notesMaster1.xml', `<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${sheet(1).tree('<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Notes</a:t></a:r></a:p></p:txBody></p:sp>')}</p:cSld>${MAP}<p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`, 'presentationml.notesMaster');
    add('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([['rId1', 'theme', '../theme/theme2.xml']]));
  }
  add('ppt/presentation.xml', `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${notesOf.length ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId3"/></p:notesMasterIdLst>' : ''}<p:sldIdLst>${slideRels.map(([r], i) => `<p:sldId id="${256 + i}" r:id="${r}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${emu(W)}" cy="${emu(d.h)}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>`, 'presentationml.presentation.main');
  add('ppt/_rels/presentation.xml.rels', rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'theme', 'theme/theme1.xml'], ...(notesOf.length ? [['rId3', 'notesMaster', 'notesMasters/notesMaster1.xml'] as [string, string, string]] : []), ...slideRels]));
  add('_rels/.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  add('docProps/core.xml', `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(d.name)}</dc:title><dcterms:modified xsi:type="dcterms:W3CDTF">${new Date(d.at).toISOString().slice(0, 19)}Z</dcterms:modified></cp:coreProperties>`);
  const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  files['[Content_Types].xml'] = strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...kinds].map((k) => `<Default Extension="${k}" ContentType="${MIME[k]}"/>`).join('')}${parts.map(([n, t]) => `<Override PartName="${n}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  return zipSync(files, { level: 6 }) as Uint8Array<ArrayBuffer>;
}
