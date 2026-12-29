// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Fragment, memo, type CSSProperties, type ReactNode } from 'react';
import { TOKENS, isEmpty, type Box, type Deck, type Font, type Inline, type Item, type Line, type Palette, type Para, type Slide } from '../lib/slides/model';
import { outline } from '../lib/slides/shapes';
import { css, sizeStyle } from '../lib/slides/text';
import { FAMILY, decor, palette } from '../lib/slides/themes';
import './slide.css';

/** The colours and letters of a presentation as variables of a slide's element. */
export const slideVars = (p: Palette, h: number): CSSProperties => ({ ...Object.fromEntries(TOKENS.map((t) => [`--s-${t}`, p[t]])), '--s-body': FAMILY[p.body], '--s-head': FAMILY[p.head], height: h } as CSSProperties);
export const placeOf = (i: Item): CSSProperties => ({ left: i.x, top: i.y, width: i.w, height: i.h, ...(i.rot ? { transform: `rotate(${i.rot}deg)` } : {}) });
const mirror = (i: Item): CSSProperties | undefined => (i.fh || i.fv ? { transform: `scale(${i.fh ? -1 : 1}, ${i.fv ? -1 : 1})` } : undefined);
/** How the text of a box looks where nothing else is said. */
export const textStyle = (b: Box): CSSProperties => ({ '--s-fit': b.fit ?? 1, fontSize: sizeStyle(b.pt).slice(10), fontWeight: b.bold ? 700 : 400, color: css(b.color ?? 'fg'), fontFamily: b.font ? FAMILY[b.font as Font] : b.role === 'title' ? 'var(--s-head)' : 'var(--s-body)' } as CSSProperties);

function Run({ n }: { n: Inline }): ReactNode {
  if (n.type === 'hard_break') return <br />;
  let out: ReactNode = n.text;
  for (const m of [...(n.marks ?? [])].reverse()) switch (m.type) {
    case 'strong': out = <strong>{out}</strong>; break;
    case 'em': out = <em>{out}</em>; break;
    case 'underline': out = <u>{out}</u>; break;
    case 'strike': out = <s>{out}</s>; break;
    case 'color': out = <span style={{ color: css(String(m.attrs!.c)) }}>{out}</span>; break;
    case 'size': out = <span style={{ fontSize: sizeStyle(Number(m.attrs!.pt)).slice(10) }}>{out}</span>; break;
    case 'font': out = <span style={{ fontFamily: FAMILY[m.attrs!.f as Font] }}>{out}</span>; break;
    case 'link': out = <a href={String(m.attrs!.href)} target="_blank" rel="noopener noreferrer nofollow">{out}</a>; break;
  }
  return out;
}
export const Paras = ({ text }: { text: Para[] }) => <>{text.map((p, i) => <p key={i} style={p.attrs.align ? { textAlign: p.attrs.align } : undefined} {...(p.attrs.list ? { 'data-list': p.attrs.list, 'data-lvl': p.attrs.lvl } : {})}>{p.content?.length ? p.content.map((n, k) => <Fragment key={k}><Run n={n} /></Fragment>) : <br />}</p>)}</>;

function LineSvg({ l }: { l: Line }) {
  // The point of an arrow ends where the line ends: the line itself stops inside it.
  const len = Math.hypot(l.w, l.h) || 1, ux = l.w / len, uy = l.h / len, a = Math.max(9, l.lw * 3.4), tip = (x: number, y: number, s: number) => `M${x} ${y} L${x - s * ux * a - uy * a * 0.5} ${y - s * uy * a + ux * a * 0.5} L${x - s * ux * a + uy * a * 0.5} ${y - s * uy * a - ux * a * 0.5} Z`, c = css(l.line), off = a * 0.7;
  return <svg aria-hidden="true" style={mirror(l)}><line x1={l.from ? ux * off : 0} y1={l.from ? uy * off : 0} x2={l.w - (l.to ? ux * off : 0)} y2={l.h - (l.to ? uy * off : 0)} style={{ stroke: c, strokeWidth: l.lw }} strokeLinecap={l.dash ? 'butt' : 'round'} strokeDasharray={l.dash ? `${l.lw * 4} ${l.lw * 3}` : undefined} />{l.from && <path d={tip(0, 0, -1)} style={{ fill: c }} />}{l.to && <path d={tip(l.w, l.h, 1)} style={{ fill: c }} />}</svg>;
}
/** What one thing on a slide shows, inside its place. `text`: what stands there in place of its text (the editor). */
export const ItemInside = memo(function ItemInside({ i, src, text }: { i: Item; src?: string; text?: ReactNode }) {
  if (i.k === 'pic') return <img src={src} alt={i.alt} draggable={false} style={mirror(i)} />;
  if (i.k === 'line') return <LineSvg l={i} />;
  const shown = text !== undefined || !isEmpty(i.text);
  return <>
    {i.shape !== 'none' && (i.fill || i.line) && <svg aria-hidden="true" style={mirror(i)}><path d={outline(i, i.w, i.h)} fillRule="evenodd" style={{ fill: i.fill ? css(i.fill) : 'none', fillOpacity: i.op, stroke: i.line ? css(i.line) : 'none', strokeWidth: i.lw ?? 2 }} strokeLinejoin="round" /></svg>}
    {shown && <div className={`svt${i.v ? ` ${i.v}` : ''}${i.nowrap ? ' nowrap' : ''}`} style={textStyle(i)}>{text ?? <div className="svw"><Paras text={i.text} /></div>}</div>}
  </>;
});
/** One slide, 1280 wide. Whoever shows it makes it as large as needed. `hide`: a thing drawn by somebody else meanwhile (the editor). */
export const SlideView = memo(function SlideView({ deck, slide, hide }: { deck: Pick<Deck, 'own' | 'theme' | 'h' | 'pics' | 'backs'>; slide: Slide; hide?: boolean }) {
  const behind: Item[] = [...decor(deck, slide), ...(slide.back !== undefined ? deck.backs?.[slide.back] ?? [] : [])];
  const show = (i: Item) => <div key={i.id} className="svi" style={placeOf(i)}><ItemInside i={i} src={i.k === 'pic' ? deck.pics[i.pic] : undefined} /></div>;
  return <div className="sv" translate="no" style={{ ...slideVars(palette(deck), deck.h), ...(slide.bg ? { background: css(slide.bg) } : {}) }}>{behind.map(show)}{!hide && slide.items.map(show)}</div>;
});
