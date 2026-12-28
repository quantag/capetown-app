// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Sky } from '../lib/weather/forecast';

const CLOUD = 'M12 37a8.500 8.500 0 0 1-.6-17A12 12 0 0 1 34.500 17.500 9.800 9.800 0 0 1 36 37z';
/** A drawing of the sky, on a grid of 48: sun or moon, clouds, and what falls from them. */
export function Sign({ sky, size }: { sky: Sky | null; size: number }) {
  if (!sky) return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" />;
  const { cloud, night, fall, much, thunder, fog } = sky, wet = !!fall || thunder || fog;
  const small = cloud > 0, heaven = cloud < 3;
  const drops = fall ? (much === 1 ? [18, 29] : much === 2 ? [14, 23.500, 33] : [11, 18.500, 26, 33.500]) : [];
  return (
    <svg className="wxsign" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {heaven && <g transform={small ? `translate(${cloud === 1 ? '15 1' : '18 -1'}) scale(${cloud === 1 ? .66 : .6})` : undefined}>
        {night
          ? <path d="M33 31.500A14.500 14.500 0 0 1 19.500 11a14.500 14.500 0 1 0 18.800 18.800 14 14 0 0 1-5.300 1.700z" className="wxmoon" />
          : <><circle cx="24" cy="24" r="9.500" fill="#ffc531" /><path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.600 10.600l3.500 3.500M33.900 33.900l3.500 3.500M10.600 37.400l3.500-3.500M33.900 14.100l3.500-3.500" stroke="#ffc531" strokeWidth="3.200" strokeLinecap="round" fill="none" /></>}
      </g>}
      {cloud > 0 && <g transform={wet ? (heaven ? 'translate(-2 -1) scale(.82)' : 'translate(1 -7)') : cloud === 1 ? 'translate(0 13) scale(.72)' : cloud === 3 ? 'translate(1 -2)' : undefined}>
        {cloud === 3 && !fog && <path d={CLOUD} fill="#8fa1b3" transform="translate(15 1) scale(.66)" />}
        <path className={wet && (much === 3 || thunder) ? 'wxdark' : 'wxlight'} d={CLOUD} />
      </g>}
      {drops.map((x, i) => (fall === 'snow' || (fall === 'sleet' && i % 2 === 1)
        ? <circle key={x} cx={x - 1} cy={i % 2 ? 41 : 36.500} r="2.300" fill="#fff" stroke="#9fc4e8" strokeWidth=".8" />
        : <path key={x} d={`M${x} ${i % 2 ? 36 : 33.500}l-2.600 7`} stroke="#53b1fb" strokeWidth="3" strokeLinecap="round" />))}
      {fog && <path d="M9 34.500h27M13 40h27" className="wxfog" strokeWidth="3" strokeLinecap="round" />}
      {thunder && <path d="M26 25l-6.500 9.500h5L22 44l9-12h-5.500l3.500-7z" fill="#ffd23f" stroke="#7a5b00" strokeWidth=".6" />}
    </svg>
  );
}
