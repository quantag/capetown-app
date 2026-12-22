// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * CapeTown's own animated smileys, drawn by us as plain SVG and animated with CSS. The head-on-desk one is a
 * warning sign with a black figure at a desk: our own drawing of an old joke, not anybody's picture. A message carries only the
 * sticker's name (plus a text that older app versions show instead).
 */
export const STICKERS: Record<string, { label: string; fallback: string }> = {
  headdesk: { label: 'Head on desk', fallback: '*bangs head on the desk*' },
};
export const isSticker = (s: unknown): s is string => typeof s === 'string' && Object.prototype.hasOwnProperty.call(STICKERS, s);

export function Sticker({ name, size = 132 }: { name: string; size?: number }) {
  if (name !== 'headdesk') return null;
  return (
    <svg className="sticker headdesk" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={STICKERS.headdesk.label}>
      {/* a yellow warning sign */}
      <path d="M60 6 114 60 60 114 6 60Z" fill="#f7c815" stroke="#14161a" strokeWidth="5" strokeLinejoin="round" />
      <g fill="#14161a" stroke="#14161a" strokeLinecap="round" strokeLinejoin="round" transform="translate(60 60) scale(.8) translate(-61 -67)">
        {/* office chair */}
        <rect x="26" y="50" width="5" height="26" rx="2.5" stroke="none" />
        <rect x="26" y="75" width="25" height="5" rx="2.5" stroke="none" />
        <path d="M38.5 80v12M29 95l9.5-3 9.5 3" strokeWidth="3.4" fill="none" />
        <circle cx="29" cy="97.5" r="2" stroke="none" /><circle cx="48" cy="97.5" r="2" stroke="none" />
        {/* desk and an old boxy monitor */}
        <rect x="57" y="67" width="40" height="5" rx="1.5" stroke="none" />
        <rect x="90" y="70" width="5" height="29" rx="1.5" stroke="none" />
        <path d="M75 44h17a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H75l-4-3V47z" stroke="none" />
        <rect x="79" y="60" width="8" height="8" stroke="none" />
        {/* legs */}
        <path d="M38 74h20v23h6" strokeWidth="8" fill="none" />
        {/* the forearm stays on the desk */}
        <path d="M50 64.5h15" strokeWidth="5.5" fill="none" />
        {/* back and head: swing forward from the hips until the head meets the desk */}
        <g className="head">
          <path d="M38 73l5-22" strokeWidth="13" fill="none" />
          <circle cx="48" cy="35" r="9.5" stroke="none" />
        </g>
        {/* stars on impact */}
        <g className="bang" stroke="none">
          <path d="M60 27l1.7 3.600 3.9.5-2.9 2.7.8 3.9-3.5-1.9-3.5 1.9.8-3.9-2.9-2.7 3.9-.5z" />
          <path d="M74 22l1.200 2.5 2.7.400-2 1.9.5 2.7-2.400-1.300-2.400 1.300.5-2.7-2-1.9 2.7-.400z" />
        </g>
      </g>
    </svg>
  );
}
