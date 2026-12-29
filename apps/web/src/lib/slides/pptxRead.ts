// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { strFromU8 } from 'fflate';
import { unpack } from '../paper/docx';
import { colour, fontKind, linkHref, pictureSrc } from '../paper/model';
import { find, kid, kids, parseXml, textOf, type El } from '../paper/xml';
import { ITEMS_MAX, LAYOUTS, LAYOUT_NAMES, SLIDES_MAX, THEME_IDS, W, isEmpty, newId, textFrom, type Box, type Deck, type Font, type Inline, type Item, type Line, type List, type Mark, type Palette, type Para, type Pic, type Role, type Shape, type Slide } from './model';
import { OUR_THEME } from './pptxWrite';
import { PPTX_SHAPE } from './shapes';
import { THEMES, mix } from './themes';

/**
 * A .pptx file read on the device, as a presentation of ours. A slide of such a file says little itself: where a text
 * stands and how it looks may be written in its layout, in the master or in the theme, and is looked up there.
 *
 * Read: text with its looks and lists, shapes and free outlines, lines, pictures (also cut ones), groups, backgrounds,
 * what a master draws behind the slides, tables as boxes, notes, hidden slides. `lost` names what could not be taken.
 * Whatever comes out still goes through deckFrom (./model.ts) like everything from outside.
 */
export interface ReadPic extends Pic { /** Cut off at the left, top, right and bottom, as parts of the whole picture. */ cut?: [number, number, number, number] }
interface Xf { x: number; y: number; w: number; h: number; rot: number; fh: boolean; fv: boolean }
interface Frame { (x: Xf): Xf }
interface Part { root: El; rel: (id: string | undefined) => { target: string; outside: boolean; type: string } | undefined; dir: string }
interface TextLook { sz?: number; b?: boolean; i?: boolean; u?: boolean; s?: boolean; c?: string; font?: string; algn?: string; bu?: List | 'none' }

const SHAPE_OF = new Map(Object.entries(PPTX_SHAPE).map(([k, v]) => [v, k as Shape]));
for (const [k, v] of Object.entries({ plus: 'plus', leftArrow: 'arrow', snip1Rect: 'rect', snip2SameRect: 'rect', round1Rect: 'round', round2SameRect: 'round', round2DiagRect: 'round', flowChartProcess: 'rect', flowChartAlternateProcess: 'round', flowChartDecision: 'diamond', flowChartConnector: 'ellipse', flowChartTerminator: 'round', wedgeRectCallout: 'bubble', wedgeEllipseCallout: 'bubble', wedgeRoundRectCallout: 'bubble', isosTriangle: 'triangle', actionButtonBlank: 'rect', upDownArrow: 'rect', star4: 'star', star6: 'star', octagon: 'hex', pentagon: 'hex', flowChartInputOutput: 'para', flowChartPreparation: 'hex' } as Record<string, Shape>)) SHAPE_OF.set(k, v);
const NAMED: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500', darkBlue: '#00008b', navy: '#000080', lightGray: '#d3d3d3', darkGray: '#a9a9a9', purple: '#800080', silver: '#c0c0c0', teal: '#008080' };
const n = (v: string | undefined, or = 0) => { const x = Number(v); return v !== undefined && Number.isFinite(x) ? x : or; };
const yes = (v: string | undefined) => v === '1' || v === 'true';

export function fromPptx(bytes: Uint8Array): { deck: Omit<Deck, 'id' | 'name' | 'at'>; lost: Set<string> } {
  const lost = new Set<string>(), files = unpack(bytes, (f) => /\.(xml|rels|png|jpe?g|gif|webp)$/i.test(f) && !/^(customXml|docProps)\//.test(f));
  const cache = new Map<string, Part | undefined>();
  const xml = (name: string): El | undefined => { const f = files[name]; if (!f) return undefined; try { return parseXml(strFromU8(f)); } catch { return undefined; } };
  const join = (dir: string, t: string) => { if (t[0] === '/') return t.slice(1); const p = dir.split('/').filter(Boolean); for (const s of t.split('/')) if (s === '..') p.pop(); else if (s !== '.') p.push(s); return p.join('/'); };
  const part = (name: string | undefined): Part | undefined => {
    if (!name) return undefined;
    if (cache.has(name)) return cache.get(name);
    const root = xml(name), cut = name.lastIndexOf('/') + 1, dir = name.slice(0, cut), map = new Map<string, { target: string; outside: boolean; type: string }>();
    for (const r of kids(xml(`${dir}_rels/${name.slice(cut)}.rels`))) { const outside = r.attrs.TargetMode === 'External', t = r.attrs.Target ?? ''; map.set(r.attrs.Id, { target: outside ? t : join(dir, t), outside, type: (r.attrs.Type ?? '').replace(/^.*\//, '') }); }
    const p = root && { root, dir, rel: (id: string | undefined) => (id ? map.get(id) : undefined), all: map }; cache.set(name, p); return p;
  };
  const linked = (p: Part | undefined, type: string): Part | undefined => { const all = (p as (Part & { all: Map<string, { target: string; type: string }> }) | undefined)?.all; for (const r of all?.values() ?? []) if (r.type === type) return part(r.target); return undefined; };
  const main = kids(xml('_rels/.rels')).find((r) => /\/officeDocument$/.test(r.attrs.Type ?? ''))?.attrs.Target?.replace(/^\//, '') ?? 'ppt/presentation.xml';
  const pres = part(main);
  if (!pres || pres.root.name !== 'p:presentation') throw new Error('This is not a presentation.');
  const size = kid(pres.root, 'p:sldSz')?.attrs, wide = Math.max(1, n(size?.cx, 12192000)), K = W / wide, h = Math.max(300, Math.min(2600, Math.round(n(size?.cy, 6858000) * K)));
  /** Letters grow and shrink with the slide. A slide of 13.33 inches keeps its points. */
  const PT = K * 9525;

  // ---------- pictures ----------
  const pics: Record<string, string> = {}, known = new Map<string, string | null>();
  const picture = (target: string | undefined): string | null => {
    if (!target) return null;
    if (!known.has(target)) { const f = files[target], src = f && f.length < 25_000_000 ? pictureSrc(f) : null; let id: string | null = null; if (src) { id = `p${known.size + 1}`; pics[id] = src; } known.set(target, id); }
    return known.get(target)!;
  };

  // ---------- one slide after the other, each with its layout, master and theme ----------
  let own: Palette | undefined, theme: Deck['theme'] = 'white', ours = false, firstTheme: El | undefined;
  const backs: Item[][] = [], backOf = new Map<string, number>(), slides: Slide[] = [];
  const ids = kids(kid(pres.root, 'p:sldIdLst'), 'p:sldId');
  if (ids.length > SLIDES_MAX) lost.add(`the slides after number ${SLIDES_MAX}`);

  for (const ref of ids.slice(0, SLIDES_MAX)) {
    const name = pres.rel(ref.attrs['r:id'])?.target, sl = part(name); if (!sl) continue;
    const layout = linked(sl, 'slideLayout'), master = linked(layout, 'slideMaster') ?? linked(pres, 'slideMaster'), th = linked(master, 'theme') ?? linked(pres, 'theme');
    const scheme = find(th?.root, 'a:clrScheme'), fonts = find(th?.root, 'a:fontScheme'), base = (e: El | undefined): string => { const c = kids(e)[0]; return colour(c?.attrs.val) ?? colour(c?.attrs.lastClr) ?? '#000000'; };
    const map: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', ...(kid(master?.root, 'p:clrMap')?.attrs ?? {}) };
    for (const p of [layout, sl]) Object.assign(map, find(kid(p?.root, 'p:clrMapOvr'), 'a:overrideClrMapping')?.attrs ?? {});
    const inTheme = (v: string): string => base(kid(scheme, `a:${map[v] ?? v}`));
    const face = (v: string | undefined): string | undefined => (v?.startsWith('+mj') ? kid(kid(fonts, 'a:majorFont'), 'a:latin')?.attrs.typeface : v?.startsWith('+mn') ? kid(kid(fonts, 'a:minorFont'), 'a:latin')?.attrs.typeface : v);
    const kind = (v: string | undefined): Font => fontKind(face(v)) ?? 'sans';
    if (!firstTheme) {
      firstTheme = th?.root ?? { name: '', attrs: {}, kids: [] };
      const t = THEME_IDS.find((x) => th?.root.attrs.name === `${OUR_THEME} ${THEMES[x].name}`);
      // Made here: the theme is known, and so is what it draws.
      if (t && base(kid(scheme, 'a:accent1')) === THEMES[t].a1) { theme = t; ours = true; } else {
        const bg = inTheme('bg1'), fg = inTheme('tx1');
        own = { bg, fg, soft: mix(fg, bg, 0.35), a1: inTheme('accent1'), a2: inTheme('accent2'), a3: inTheme('accent3'), a4: inTheme('accent4'), a5: inTheme('accent5'), a6: inTheme('accent6'), head: kind('+mj-lt'), body: kind('+mn-lt') };
      }
    }
    const pal = own ?? THEMES[theme], plainMap = map.bg1 === 'lt1' && map.tx1 === 'dk1';
    /** A colour of the file: ours by name where the theme of the first slide has it unchanged, written out otherwise. */
    const col = (holder: El | undefined, ph?: string): { c: string; op: number } | undefined => {
      const e = kids(holder).find((x) => /^a:(srgbClr|schemeClr|sysClr|prstClr|hslClr|scrgbClr)$/.test(x.name)); if (!e) return undefined;
      const mods = kids(e), op = mods.filter((m) => m.name === 'a:alpha').reduce((a, m) => a * n(m.attrs.val, 100000) / 100000, 1), v = e.attrs.val;
      let c: string | null = null;
      if (e.name === 'a:schemeClr') {
        if (v === 'phClr') c = ph ?? null; else {
          const flat = !mods.some((m) => m.name !== 'a:alpha'), token = ({ bg1: 'bg', lt1: 'bg', tx1: 'fg', dk1: 'fg', accent1: 'a1', accent2: 'a2', accent3: 'a3', accent4: 'a4', accent5: 'a5', accent6: 'a6', ...(ours ? { tx2: 'soft', dk2: 'soft' } : {}) } as Record<string, string>)[v];
          c = inTheme(v);
          if (flat && token && (plainMap || !/^(lt|dk)/.test(v)) && (pal as unknown as Record<string, string>)[token] === c) return { c: token, op };
        }
      } else if (e.name === 'a:sysClr') c = colour(e.attrs.lastClr) ?? (v === 'window' ? '#ffffff' : '#000000');
      else if (e.name === 'a:prstClr') c = NAMED[v] ?? '#000000';
      else if (e.name === 'a:scrgbClr') c = `#${['r', 'g', 'b'].map((k) => Math.round(Math.max(0, Math.min(1, n(e.attrs[k]) / 100000)) ** (1 / 2.2) * 255).toString(16).padStart(2, '0')).join('')}`;
      else if (e.name === 'a:hslClr') c = fromHsl(n(e.attrs.hue) / 21600000, n(e.attrs.sat) / 100000, n(e.attrs.lum) / 100000);
      else c = colour(v);
      if (!c) return undefined;
      if (c[0] !== '#') c = (pal as unknown as Record<string, string>)[c];
      for (const m of mods) c = modified(c, m.name.slice(2), n(m.attrs.val, 100000) / 100000);
      return { c, op };
    };
    /** What fills something: one colour. Of a colour that runs into another the first one is taken, of a pattern its lines. */
    const fillOf = (pr: El | undefined, style?: El): { c: string; op: number } | null | undefined => {
      for (const f of kids(pr)) {
        if (f.name === 'a:noFill') return null;
        if (f.name === 'a:solidFill') return col(f);
        if (f.name === 'a:gradFill') { const stops = kids(kid(f, 'a:gsLst'), 'a:gs'); if (stops.length) return col(stops[Math.floor((stops.length - 1) / 2)]); }
        if (f.name === 'a:pattFill') return col(kid(f, 'a:fgClr'));
      }
      return style && n(style.attrs.idx) > 0 ? col(style) : undefined;
    };

    // ---------- text ----------
    const readLook = (pPr: El | undefined, rPr: El | undefined): TextLook => {
      const l: TextLook = {};
      if (pPr) { if (pPr.attrs.algn) l.algn = pPr.attrs.algn; if (kid(pPr, 'a:buNone')) l.bu = 'none'; else if (kid(pPr, 'a:buAutoNum')) l.bu = 'number'; else if (kid(pPr, 'a:buChar') || kid(pPr, 'a:buBlip')) l.bu = 'bullet'; }
      if (rPr) {
        const a = rPr.attrs, f = kid(rPr, 'a:latin')?.attrs.typeface, c = fillOf(rPr);
        if (a.sz) l.sz = n(a.sz) / 100; if (a.b !== undefined) l.b = yes(a.b); if (a.i !== undefined) l.i = yes(a.i); if (a.u !== undefined) l.u = a.u !== 'none'; if (a.strike !== undefined) l.s = a.strike !== 'noStrike';
        if (c) l.c = c.c; if (f) l.font = f;
      }
      return l;
    };
    const level = (style: El | undefined, lvl: number): TextLook => { const p = kid(style, `a:lvl${lvl + 1}pPr`) ?? (lvl ? undefined : kid(style, 'a:defPPr')); return p ? readLook(p, kid(p, 'a:defRPr')) : {}; };
    /** The place in the layout or master that a place on the slide takes its looks from. */
    const holderOf = (p: Part | undefined, ph: Record<string, string>): El | undefined => {
      const all = kids(find(p?.root, 'p:spTree'), 'p:sp').map((s) => ({ s, ph: find(kid(s, 'p:nvSpPr'), 'p:ph')?.attrs })).filter((x) => x.ph), t = (v: string | undefined) => (v === 'ctrTitle' ? 'title' : v === undefined || v === 'obj' || v === 'subTitle' ? 'body' : v);
      return (ph.idx !== undefined ? all.find((x) => x.ph!.idx === ph.idx && t(x.ph!.type) === t(ph.type)) ?? all.find((x) => x.ph!.idx === ph.idx) : undefined)?.s ?? all.find((x) => (x.ph!.type ?? 'obj') === (ph.type ?? 'obj'))?.s ?? all.find((x) => t(x.ph!.type) === t(ph.type))?.s;
    };
    const styles = kid(master?.root, 'p:txStyles');
    const readText = (body: El | undefined, chain: (El | undefined)[], style: El | undefined, dflt: { pt: number; c?: string; font?: string }, p: Part): { text: Para[]; pt: number; color?: string; bold?: true; font?: Font; fit: number } => {
      const bodyPr = kid(body, 'a:bodyPr'), auto = kid(bodyPr, 'a:normAutofit'), fit = Math.max(0.25, Math.min(1, n(auto?.attrs.fontScale, 100000) / 100000));
      const looks: { l: TextLook; len: number }[] = [], out: { attrs: Para['attrs']; runs: { t: string | null; l: TextLook; href: string | null }[] }[] = [];
      for (const par of kids(body, 'a:p')) {
        const pPr = kid(par, 'a:pPr'), lvl = Math.max(0, Math.min(8, n(pPr?.attrs.lvl))), under: TextLook = { sz: dflt.pt, c: dflt.c, font: dflt.font };
        for (const s of [level(style, lvl), ...chain.map((c) => level(c, lvl)), level(kid(body, 'a:lstStyle'), lvl), readLook(pPr, undefined)]) Object.assign(under, s);
        const runs: { t: string | null; l: TextLook; href: string | null }[] = [];
        for (const r of kids(par)) {
          if (r.name !== 'a:r' && r.name !== 'a:br' && r.name !== 'a:fld') continue;
          const rPr = kid(r, 'a:rPr'), l = { ...under, ...readLook(undefined, rPr) }, link = p.rel(kid(rPr, 'a:hlinkClick')?.attrs['r:id']), href = link?.outside ? linkHref(link.target) : null, t = r.name === 'a:br' ? null : textOf(kid(r, 'a:t') ?? { name: '', attrs: {}, kids: [] });
          if (t === '') continue;
          for (const [i, piece] of (t === null ? [null] : t.split(/[\v\n]/)).entries()) { if (i) runs.push({ t: null, l, href: null }); if (piece !== '') runs.push({ t: piece, l, href }); }
          if (t) looks.push({ l, len: t.length });
        }
        const a = under.algn;
        out.push({ attrs: { align: a === 'ctr' ? 'center' : a === 'r' ? 'right' : a === 'just' || a === 'dist' ? 'justify' : null, list: under.bu && under.bu !== 'none' && runs.length ? under.bu : null, lvl: Math.min(4, lvl) }, runs });
        if (!runs.length) looks.push({ l: under, len: 0.01 });
      }
      // What most of the text has is said once for the box, the rest where it differs.
      const most = <T,>(get: (l: TextLook) => T): T | undefined => { const c = new Map<T, number>(); for (const { l, len } of looks) c.set(get(l), (c.get(get(l)) ?? 0) + len); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; };
      const pt = Math.max(4, Math.min(200, Math.round((most((l) => l.sz) ?? dflt.pt) * PT * 2) / 2)), c = most((l) => l.c), bold = !!most((l) => !!l.b), font = kind(most((l) => l.font) ?? '+mn-lt');
      const text = textFrom(out.map((o) => ({ type: 'paragraph', attrs: o.attrs, content: o.runs.map(({ t, l, href }): Inline => {
        if (t === null) return { type: 'hard_break' };
        const m: Mark[] = [], z = Math.max(4, Math.min(200, Math.round((l.sz ?? dflt.pt) * PT * 2) / 2));
        if (href) m.push({ type: 'link', attrs: { href } }); if (l.b && !bold) m.push({ type: 'strong' }); if (l.i) m.push({ type: 'em' }); if (l.u && !href) m.push({ type: 'underline' }); if (l.s) m.push({ type: 'strike' });
        if (l.c && l.c !== c) m.push({ type: 'color', attrs: { c: l.c } }); if (z !== pt) m.push({ type: 'size', attrs: { pt: z } }); const f = kind(l.font ?? '+mn-lt'); if (f !== font) m.push({ type: 'font', attrs: { f } });
        return { type: 'text', text: t, marks: m };
      }) })));
      return { text, pt, ...(c && c !== 'fg' ? { color: c } : {}), ...(bold ? { bold: true as const } : {}), ...(font !== pal.body ? { font } : {}), fit };
    };

    // ---------- shapes ----------
    const xf = (e: El | undefined): Xf | undefined => { const o = kid(e, 'a:off')?.attrs, x = kid(e, 'a:ext')?.attrs; return o && x ? { x: n(o.x) * K, y: n(o.y) * K, w: n(x.cx) * K, h: n(x.cy) * K, rot: n(e!.attrs.rot) / 60000, fh: yes(e!.attrs.flipH), fv: yes(e!.attrs.flipV) } : undefined; };
    const placed = (x: Xf) => ({ id: newId(), x: x.x, y: x.y, w: x.w, h: x.h, ...(x.rot ? { rot: x.rot } : {}), ...(x.fh ? { fh: true as const } : {}), ...(x.fv ? { fv: true as const } : {}) });
    const outlineOf = (sp: El | undefined, x: Xf): { shape: Shape; path?: string; r?: number; mirror?: boolean } => {
      const g = kid(sp, 'a:prstGeom'), free = kid(sp, 'a:custGeom');
      if (free) { const path = freePath(free, x.w / K, x.h / K); return path ? { shape: 'path', path } : { shape: 'rect' }; }
      if (!g) return { shape: 'none' };
      const p = g.attrs.prst ?? 'rect', shape = SHAPE_OF.get(p);
      if (!shape) { lost.add('some shapes, which are now rectangles'); return { shape: 'rect' }; }
      const adj = /val (-?\d+)/.exec(kids(kid(g, 'a:avLst'), 'a:gd')[0]?.attrs.fmla ?? '');
      return { shape, ...(shape === 'round' ? { r: Math.max(0, Math.min(0.5, n(adj?.[1], 16667) / 100000)) } : {}), ...(p === 'leftArrow' ? { mirror: true } : {}) };
    };
    const stroke = (sp: El | undefined, style: El | undefined): { line?: string; lw?: number } => { const l = kid(sp, 'a:ln'), c = fillOf(l, kid(style, 'a:lnRef')); return c ? { line: c.c, lw: Math.max(0.5, Math.round(n(l?.attrs.w, 9525) * K * 100) / 100) } : {}; };

    const read = (e: El, p: Part, frame: Frame, out: Item[], back: boolean): void => {
      if (out.length >= ITEMS_MAX) { lost.add('a part of a very full slide'); return; }
      if (e.name === 'mc:AlternateContent') { const c = kid(e, 'mc:Fallback'), inside = kids(c).length ? c : kid(e, 'mc:Choice'); for (const k of kids(inside)) read(k, p, frame, out, back); return; }
      if (e.name === 'p:grpSp') {
        const x = kid(kid(e, 'p:grpSpPr'), 'a:xfrm'), g = xf(x), co = kid(x, 'a:chOff')?.attrs, ce = kid(x, 'a:chExt')?.attrs;
        const inner: Frame = !g || !co || !ce ? frame : (c) => {
          const sx = n(ce.cx) ? g.w / (n(ce.cx) * K) : 1, sy = n(ce.cy) ? g.h / (n(ce.cy) * K) : 1, side = Math.abs(((c.rot % 180) + 180) % 180 - 90) < 45;
          // Something lying on its side grows with the other side of its group.
          const w = c.w * (side ? sy : sx), hh = c.h * (side ? sx : sy);
          let cx = g.x + (c.x + c.w / 2 - n(co.x) * K) * sx, cy = g.y + (c.y + c.h / 2 - n(co.y) * K) * sy, { rot, fh, fv } = c;
          if (g.fh) { cx = 2 * g.x + g.w - cx; rot = -rot; fh = !fh; } if (g.fv) { cy = 2 * g.y + g.h - cy; rot = -rot; fv = !fv; }
          if (g.rot) { const a = g.rot * Math.PI / 180, mx = g.x + g.w / 2, my = g.y + g.h / 2, dx = cx - mx, dy = cy - my; cx = mx + dx * Math.cos(a) - dy * Math.sin(a); cy = my + dx * Math.sin(a) + dy * Math.cos(a); rot += g.rot; }
          return frame({ x: cx - w / 2, y: cy - hh / 2, w, h: hh, rot, fh, fv });
        };
        for (const k of kids(e)) read(k, p, inner, out, back);
        return;
      }
      if (e.name === 'p:pic') {
        const sp = kid(e, 'p:spPr'), x0 = xf(kid(sp, 'a:xfrm')) ?? inherited(e, 'p:nvPicPr'), nv = kid(kid(e, 'p:nvPicPr'), 'p:nvPr');
        if (find(nv, 'a:videoFile') || find(nv, 'a:audioFile')) lost.add('videos and sound');
        if (!x0) return;
        const fill = kid(e, 'p:blipFill'), id = picture(p.rel(kid(fill, 'a:blip')?.attrs['r:embed'])?.target), c = kid(fill, 'a:srcRect')?.attrs;
        if (!id) { lost.add('some pictures of a kind that cannot be shown'); return; }
        const cut = c ? (['l', 't', 'r', 'b'].map((k) => Math.max(0, Math.min(0.95, n(c[k]) / 100000))) as [number, number, number, number]) : undefined, x = frame(x0);
        const o: ReadPic = { k: 'pic', ...placed(x), pic: id, alt: kid(kid(e, 'p:nvPicPr'), 'p:cNvPr')?.attrs.descr ?? '', ...(cut?.some((v) => v > 0) ? { cut } : {}) };
        out.push(o);
        return;
      }
      if (e.name === 'p:cxnSp') { const sp = kid(e, 'p:spPr'), x = xf(kid(sp, 'a:xfrm')); if (x) line(sp, kid(e, 'p:style'), frame(x), out); return; }
      if (e.name === 'p:graphicFrame') {
        const x = xf(kid(e, 'p:xfrm')), data = find(e, 'a:graphicData'), tbl = kid(data, 'a:tbl');
        if (tbl && x) { table(tbl, frame(x), p, out); return; }
        const uri = data?.attrs.uri ?? '';
        lost.add(/chart/i.test(uri) ? 'charts' : /diagram/i.test(uri) ? 'diagrams' : 'embedded objects');
        return;
      }
      if (e.name !== 'p:sp') return;
      const nv = kid(e, 'p:nvSpPr'), ph = find(nv, 'p:ph')?.attrs, sp = kid(e, 'p:spPr'), style = kid(e, 'p:style');
      // The places of a layout or master are not drawn behind a slide.
      if (ph && back) return;
      const fromLayout = ph && holderOf(layout, ph), fromMaster = ph && holderOf(master, find(kid(fromLayout, 'p:nvSpPr'), 'p:ph')?.attrs ?? ph), up = [e, fromLayout, fromMaster];
      const x0 = xf(kid(sp, 'a:xfrm')) ?? xf(kid(kid(fromLayout, 'p:spPr'), 'a:xfrm')) ?? xf(kid(kid(fromMaster, 'p:spPr'), 'a:xfrm'));
      if (!x0) return;
      const x = frame(x0), body = kid(e, 'p:txBody');
      if (/^(line|straightConnector1)$/.test(kid(sp, 'a:prstGeom')?.attrs.prst ?? '')) { line(sp, style, x, out); return; }
      const blip = kid(sp, 'a:blipFill');
      if (blip) { const id = picture(p.rel(kid(blip, 'a:blip')?.attrs['r:embed'])?.target); if (id) out.push({ k: 'pic', ...placed(x), pic: id, alt: '' }); }
      const g = outlineOf(sp, x); if (g.mirror) x.fh = !x.fh;
      let fill: { c: string; op: number } | null | undefined; for (const s of up) { fill = fillOf(kid(s, 'p:spPr'), s === e ? kid(style, 'a:fillRef') : undefined); if (fill !== undefined) break; }
      let edge: { line?: string; lw?: number } = {}; for (const s of up) if (kid(kid(s, 'p:spPr'), 'a:ln') || (s === e && style)) { edge = stroke(kid(s, 'p:spPr'), s === e ? style : undefined); break; }
      const type = ph?.type, isTitle = type === 'title' || type === 'ctrTitle', isBody = !!ph && !isTitle && (type === undefined || type === 'body' || type === 'subTitle' || type === 'obj');
      const bodies = up.map((s) => kid(kid(s, 'p:txBody'), 'a:bodyPr')?.attrs), attr = (k: string) => bodies.find((b) => b?.[k] !== undefined)?.[k], anchor = attr('anchor');
      const t = readText(body, [kid(kid(fromMaster, 'p:txBody'), 'a:lstStyle'), kid(kid(fromLayout, 'p:txBody'), 'a:lstStyle')], isTitle ? kid(styles, 'p:titleStyle') : isBody ? kid(styles, 'p:bodyStyle') : kid(styles, 'p:otherStyle'), { pt: 18, c: col(kid(style, 'a:fontRef'))?.c, font: isTitle ? '+mj-lt' : '+mn-lt' }, p);
      const role: Role | undefined = isTitle ? 'title' : type === 'subTitle' ? 'sub' : isBody ? 'body' : undefined;
      if (isTitle) { if (t.font === pal.head || (!t.font && pal.body === pal.head)) delete t.font; else t.font ??= pal.body; }
      const { fit, ...said } = t;
      // An empty place, or a shape with nothing to see, is not taken along.
      if (isEmpty(t.text) && !fill && !edge.line) return;
      out.push({ k: 'box', ...placed(x), shape: g.shape === 'rect' && !fill && !edge.line ? 'none' : g.shape === 'none' && (fill || edge.line) ? 'rect' : g.shape, ...(g.path ? { path: g.path } : {}), ...(g.r !== undefined ? { r: g.r } : {}), ...(fill ? { fill: fill.c, ...(fill.op < 1 ? { op: fill.op } : {}) } : {}), ...edge, ...said, ...(anchor === 'ctr' ? { v: 'middle' as const } : anchor === 'b' ? { v: 'bottom' as const } : {}), ...(role ? { role } : {}), ...(fit < 1 ? { fit } : {}), ...(attr('wrap') === 'none' && !role ? { nowrap: true as const } : {}) } as Box);
    };
    const inherited = (e: El, nv: string): Xf | undefined => { const ph = find(kid(e, nv), 'p:ph')?.attrs; return ph ? xf(kid(kid(holderOf(layout, ph), 'p:spPr'), 'a:xfrm')) ?? xf(kid(kid(holderOf(master, ph), 'p:spPr'), 'a:xfrm')) : undefined; };
    const line = (sp: El | undefined, style: El | undefined, x: Xf, out: Item[]) => {
      const s = stroke(sp, style), l = kid(sp, 'a:ln'), end = (k: string) => { const t = kid(l, k)?.attrs.type; return !!t && t !== 'none'; }, dash = kid(l, 'a:prstDash')?.attrs.val;
      if (s.line) out.push({ k: 'line', ...placed(x), line: s.line, lw: s.lw ?? 1, ...(end('a:headEnd') ? { from: true } : {}), ...(end('a:tailEnd') ? { to: true } : {}), ...(dash && dash !== 'solid' ? { dash: true } : {}) } as Line);
    };
    /** A table becomes boxes side by side, one for each cell. */
    const table = (tbl: El, x: Xf, p: Part, out: Item[]) => {
      lost.add('tables as such: their cells are separate boxes now');
      const cols = kids(kid(tbl, 'a:tblGrid'), 'a:gridCol').map((c) => n(c.attrs.w)), rows = kids(tbl, 'a:tr'), high = rows.map((r) => n(r.attrs.h)), sx = x.w / Math.max(1, cols.reduce((a, b) => a + b, 0)), sy = K, plainStyle = !kid(kid(tbl, 'a:tblPr'), 'a:tableStyleId'), first = yes(kid(tbl, 'a:tblPr')?.attrs.firstRow), bands = yes(kid(tbl, 'a:tblPr')?.attrs.bandRow);
      const sum = (l: number[], i: number) => l.slice(0, i).reduce((a, b) => a + b, 0);
      rows.forEach((r, ri) => kids(r, 'a:tc').forEach((c, ci) => {
        if (yes(c.attrs.hMerge) || yes(c.attrs.vMerge) || out.length >= ITEMS_MAX) return;
        const cw = sum(cols.slice(ci), Math.max(1, n(c.attrs.gridSpan, 1))) * sx, ch = sum(high.slice(ri), Math.max(1, n(c.attrs.rowSpan, 1))) * sy, pr = kid(c, 'a:tcPr'), head = first && !ri && !plainStyle;
        const { fit: _f, ...t } = readText(kid(c, 'a:txBody'), [], kid(styles, 'p:otherStyle'), { pt: 18, c: head ? 'bg' : undefined }, p), f = fillOf(pr) ?? (plainStyle ? null : { c: head ? 'a1' : bands && ri % 2 === (first ? 1 : 0) ? mix(pal.bg, pal.a1, 0.2) : mix(pal.bg, pal.a1, 0.08), op: 1 });
        out.push({ k: 'box', ...placed({ x: x.x + sum(cols, ci) * sx, y: x.y + sum(high, ri) * sy, w: cw, h: ch, rot: 0, fh: false, fv: false }), shape: 'rect', ...(f ? { fill: f.c } : {}), line: plainStyle ? 'fg' : 'bg', lw: 1, ...t, ...(head ? { bold: true } : {}), ...(pr?.attrs.anchor === 'ctr' ? { v: 'middle' } : pr?.attrs.anchor === 'b' ? { v: 'bottom' } : {}) } as Box);
      }));
    };

    // ---------- what lies behind ----------
    const same: Frame = (x) => x, whole = { x: 0, y: 0, w: W, h, rot: 0, fh: false, fv: false };
    let bg: string | undefined;
    const behind: Item[] = [];
    for (const p of [sl, layout, master]) {
      const b = kid(kid(p?.root, 'p:cSld'), 'p:bg'); if (!b) continue;
      const pr = kid(b, 'p:bgPr'), blip = kid(pr, 'a:blipFill'), id = blip && picture(p!.rel(kid(blip, 'a:blip')?.attrs['r:embed'])?.target);
      if (id) behind.push({ k: 'pic', ...placed(whole), pic: id, alt: '' });
      else { const c = pr ? fillOf(pr) : col(kid(b, 'p:bgRef')); if (c && c.c !== 'bg') bg = c.c; }
      break;
    }
    const lay = ours ? LAYOUTS.find((l) => LAYOUT_NAMES[l] === kid(layout?.root, 'p:cSld')?.attrs.name) ?? 'blank' : undefined;
    if (!ours) {
      const shows = (p: Part | undefined) => p?.root.attrs.showMasterSp !== '0';
      if (shows(sl)) for (const p of [shows(layout) ? master : undefined, layout]) for (const e of kids(find(p?.root, 'p:spTree'))) if (p) read(e, p, same, behind, true);
    }
    let back: number | undefined;
    if (behind.length) { const key = JSON.stringify(behind.map(({ id: _i, ...r }) => r)); back = backOf.get(key); if (back === undefined) { back = backs.length; backs.push(behind); backOf.set(key, back); } }

    const items: Item[] = [];
    for (const e of kids(find(sl.root, 'p:spTree'))) read(e, sl, same, items, false);
    if (kid(sl.root, 'p:timing') && find(kid(sl.root, 'p:timing'), 'p:bldLst') || find(kid(sl.root, 'p:timing'), 'p:animEffect') || find(kid(sl.root, 'p:timing'), 'p:anim')) lost.add('animations');
    const page = linked(sl, 'notesSlide'), said = page && kids(find(page.root, 'p:spTree'), 'p:sp').find((s) => find(kid(s, 'p:nvSpPr'), 'p:ph')?.attrs.type === 'body');
    const notes = kids(kid(said, 'p:txBody'), 'a:p').map((q) => kids(q).filter((r) => r.name === 'a:r' || r.name === 'a:br' || r.name === 'a:fld').map((r) => (r.name === 'a:br' ? '\n' : textOf(kid(r, 'a:t') ?? r))).join('')).join('\n').trim();
    const has = (role: Role) => items.filter((i) => i.k === 'box' && i.role === role).length;
    slides.push({ id: newId(), lay: lay ?? (has('title') && has('sub') ? 'title' : has('title') && has('body') > 1 ? 'two' : has('title') && has('body') ? (items.some((i) => i.k === 'pic') ? 'picture' : 'text') : has('title') ? 'head' : 'blank'), items, ...(notes ? { notes } : {}), ...(bg ? { bg } : {}), ...(back !== undefined ? { back } : {}), ...(sl.root.attrs.show === '0' ? { hidden: true } : {}) });
  }
  if (!slides.length) throw new Error('This presentation has no slides.');
  return { deck: { h, theme, ...(own ? { own } : {}), ...(backs.length ? { backs } : {}), pics, slides }, lost };
}

// ---------- colours ----------
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const joined = (v: number[]) => `#${v.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('')}`;
function toHsl(c: string): [number, number, number] {
  const [r, g, b] = parts(c), hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
  if (!d) return [0, 0, l];
  return [(hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h: number, s: number, l: number): string {
  s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const a = s * Math.min(l, 1 - l), f = (k0: number) => { const k = (k0 + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return joined([f(0), f(8), f(4)]);
}
/** What a file does to a colour of its theme: lighter, darker, more or less of it. */
function modified(c: string, how: string, v: number): string {
  if (how === 'lumMod' || how === 'lumOff') { const [h, s, l] = toHsl(c); return fromHsl(h, s, how === 'lumMod' ? l * v : l + v); }
  if (how === 'satMod') { const [h, s, l] = toHsl(c); return fromHsl(h, s * v, l); }
  // Mixed with white or black in light, not in numbers.
  if (how === 'tint') return joined(parts(c).map((x) => (x ** 2.2 * v + (1 - v)) ** (1 / 2.2)));
  if (how === 'shade') return joined(parts(c).map((x) => (x ** 2.2 * v) ** (1 / 2.2)));
  if (how === 'inv') return joined(parts(c).map((x) => 1 - x));
  if (how === 'gray') { const [r, g, b] = parts(c), y = 0.3 * r + 0.59 * g + 0.11 * b; return joined([y, y, y]); }
  return c;
}

/** A free outline on a field of 1000 by 1000. Points given by a formula of the file are not worked out: such an outline is not taken. */
function freePath(g: El, w: number, h: number): string | null {
  let d = '';
  for (const p of kids(kid(g, 'a:pathLst'), 'a:path')) {
    const pw = n(p.attrs.w) || w || 1, ph = n(p.attrs.h) || h || 1;
    let bad = false, x = 0, y = 0;
    const guides: Record<string, number> = { l: 0, t: 0, r: pw, b: ph, w: pw, h: ph, hc: pw / 2, vc: ph / 2 };
    for (const gd of kids(kid(g, 'a:gdLst'), 'a:gd')) { const m = /^\*\/ (\S+) (\S+) (\S+)$/.exec(gd.attrs.fmla ?? ''), v = (s: string) => (/^-?\d+$/.test(s) ? Number(s) : guides[s]); if (m) guides[gd.attrs.name] = v(m[1]) * v(m[2]) / v(m[3]); }
    const at = (v: string | undefined) => { const x0 = v !== undefined && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : guides[v ?? '']; if (x0 === undefined || !Number.isFinite(x0)) { bad = true; return 0; } return x0; };
    const put = (px: number, py: number) => `${Math.round(px / pw * 100000) / 100} ${Math.round(py / ph * 100000) / 100} `;
    for (const c of kids(p)) {
      const pts = kids(c, 'a:pt').map((q) => [at(q.attrs.x), at(q.attrs.y)]), last = pts[pts.length - 1];
      if (c.name === 'a:moveTo' && pts.length === 1) d += `M${put(pts[0][0], pts[0][1])}`;
      else if (c.name === 'a:lnTo' && pts.length === 1) d += `L${put(pts[0][0], pts[0][1])}`;
      else if (c.name === 'a:cubicBezTo' && pts.length === 3) d += `C${pts.map((q) => put(q[0], q[1])).join('')}`;
      else if (c.name === 'a:quadBezTo' && pts.length === 2) d += `Q${pts.map((q) => put(q[0], q[1])).join('')}`;
      else if (c.name === 'a:close') d += 'Z ';
      else if (c.name === 'a:arcTo') {
        const wr = at(c.attrs.wR), hr = at(c.attrs.hR), st = at(c.attrs.stAng) / 60000 * Math.PI / 180, sw = at(c.attrs.swAng) / 60000 * Math.PI / 180, cx = x - wr * Math.cos(st), cy = y - hr * Math.sin(st), steps = Math.max(2, Math.min(48, Math.ceil(Math.abs(sw) / 0.2)));
        for (let i = 1; i <= steps; i++) { const a = st + sw * i / steps; x = cx + wr * Math.cos(a); y = cy + hr * Math.sin(a); d += `L${put(x, y)}`; }
      }
      if (last) [x, y] = last;
      // Counted while it grows: a few signs in a file can ask for very many arcs.
      if (bad || d.length > 60_000) return null;
    }
  }
  return d.startsWith('M') ? d.trim() : null;
}
