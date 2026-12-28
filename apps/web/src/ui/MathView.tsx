// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Fragment, type ReactNode } from 'react';
import type { E } from '../lib/math/expr';
import { layout, text, type D } from '../lib/math/show';

/** Whether a part stands higher than a line of text, so that the brackets around it grow. */
const tall = (d: D): boolean => (d.k === 'frac' || d.k === 'mat' ? true : d.k === 'row' ? d.a.some(tall) : d.k === 'sup' ? tall(d.b) : d.k === 'root' || d.k === 'par' || d.k === 'abs' ? tall(d.x) : false);

function draw(d: D, key?: number): ReactNode {
  switch (d.k) {
    case 'txt': return <span key={key} className={d.up ? 'mxup' : undefined}>{d.s}</span>;
    case 'row': return <span key={key} className="mxrow">{d.a.map((x, i) => draw(x, i))}</span>;
    case 'frac': return <span key={key} className="mxfrac"><span>{draw(d.n)}</span><span>{draw(d.d)}</span></span>;
    case 'sup': return <span key={key} className="mxpow">{draw(d.b)}<sup>{draw(d.e)}</sup></span>;
    case 'root': return <span key={key} className="mxroot">{d.n && <sup>{draw(d.n)}</sup>}<span className="mxsign" aria-hidden="true">√</span><span className="mxunder">{draw(d.x)}</span></span>;
    case 'par': return <span key={key} className={tall(d.x) ? 'mxpar tall' : 'mxpar'}><span aria-hidden="true">(</span>{draw(d.x)}<span aria-hidden="true">)</span></span>;
    case 'abs': return <span key={key} className="mxabs">{draw(d.x)}</span>;
    case 'mat': return <span key={key} className="mxmat" style={{ gridTemplateColumns: `repeat(${d.rows[0].length}, auto)` }}>{d.rows.map((r, i) => <Fragment key={i}>{r.map((x, j) => <span key={j}>{draw(x)}</span>)}</Fragment>)}</span>;
  }
}
/** An expression as it is written by hand: fractions, powers, roots. A screen reader gets the one-line form. */
export function MathView({ e }: { e: E }) {
  const line = text(e);
  return <span className="mx" role="math" aria-label={line} data-math={line}>{draw(layout(e))}</span>;
}
/** A picture that is put together by hand (a number in its primes). */
export const MathParts = ({ d, label }: { d: D; label: string }) => <span className="mx" role="math" aria-label={label} data-math={label}>{draw(d)}</span>;
