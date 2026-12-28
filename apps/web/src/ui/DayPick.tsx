// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { MONTHS } from '../lib/birth';

/**
 * A day, with or without its year: "1990-05-14" or "--05-14". `onChange` gets '' while day and month are not both
 * there; `begun` then says that something is typed all the same (also a year that is not whole yet).
 */
export function DayPick({ value, name, onChange }: { value: string; name: string; onChange: (v: string, begun: boolean) => void }) {
  const m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(value), [d, setD] = useState(m ? String(+m[3]) : ''), [mo, setMo] = useState(m ? String(+m[2]) : ''), [y, setY] = useState(m && m[1] !== '-' ? m[1] : '');
  const set = (nd: string, nm: string, ny: string) => {
    setD(nd); setMo(nm); setY(ny);
    const year = /^\d{4}$/.test(ny);
    onChange(nd && nm ? `${year ? ny : '-'}-${nm.padStart(2, '0')}-${nd.padStart(2, '0')}` : '', nd && nm ? !!ny && !year : !!(nd || nm || ny));
  };
  return <span className="ctday">
    <input name={`${name}-day`} aria-label="Day" placeholder="Day" inputMode="numeric" maxLength={2} value={d} onChange={(e) => set(e.target.value.replace(/\D/g, ''), mo, y)} />
    <select name={`${name}-month`} aria-label="Month" value={mo} onChange={(e) => set(d, e.target.value, y)}><option value="">Month</option>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
    <input name={`${name}-year`} aria-label="Year, if you like" placeholder="Year" inputMode="numeric" maxLength={4} value={y} onChange={(e) => set(d, mo, e.target.value.replace(/\D/g, ''))} />
  </span>;
}
