// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';

const COLORS = ['#e17076', '#7bc862', '#e5ca77', '#65aadd', '#a695e7', '#ee7aae', '#6ec9cb', '#faa774'];

/** The first whole sign of a word: an emoji or an accented letter is several code units and must not be cut in half. */
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
function firstSign(w: string): string {
  if (segmenter) for (const s of segmenter.segment(w)) return s.segment;
  return [...w][0] ?? '';
}

export function Avatar({ name, src, size = 40, group }: { name: string; src?: string; size?: number; group?: boolean }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => firstSign(w).toUpperCase())
    .join('');
  const color = COLORS[[...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORS.length];
  // A photo that fails to load falls back to the letter circle, never a broken-image icon.
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => setFailed(null), [src]);
  // A photo I chose for a contact myself carries a dashed ring, so it is never taken for theirs.
  if (src && failed !== src) return <img className={engine.isOwnPhoto(src) ? 'avatar ownphoto' : 'avatar'} title={engine.isOwnPhoto(src) ? 'Photo set by you' : undefined} src={src} width={size} height={size} alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
  return (
    <span className="avatar" style={{ width: size, height: size, background: color, fontSize: size * 0.4 }}>
      {group && !initials ? '👥' : initials || '?'}
    </span>
  );
}
