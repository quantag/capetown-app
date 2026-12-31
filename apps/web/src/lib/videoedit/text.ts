// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { FONTS, type TextItem } from './model';

/**
 * VideoEdit: the words on the picture. A plain text with its way of appearing, credits that roll from the bottom to
 * the top, and a ticker: a band across the picture with a line that runs from right to left, again and again.
 * All of it is drawn with the browser's own letters, on the same canvas the film is recorded from.
 */
type Ctx = CanvasRenderingContext2D;
export interface Box { id: string; x: number; y: number; w: number; h: number }
const IN = 0.35;
const fontOf = (x: TextItem, px: number, bold = x.bold) => `${bold ? '700' : '400'} ${px}px ${(FONTS.find((f) => f[0] === x.font) ?? FONTS[0])[2]}`;
const ease = (k: number) => 1 - (1 - k) * (1 - k);

function line(g: Ctx, x: TextItem, s: string, cx: number, y: number, px: number) {
  if (x.outline) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, px * 0.16); g.strokeStyle = x.outline; g.strokeText(s, cx, y); }
  g.fillStyle = x.color; g.fillText(s, cx, y);
}
function round(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill();
}

function plain(g: Ctx, x: TextItem, t: number, W: number, H: number): Box {
  const px = x.size * H, lh = px * 1.25, all = x.text.split('\n').slice(0, 30);
  g.font = fontOf(x, px); g.textAlign = 'center'; g.textBaseline = 'middle';
  // Typed: the letters come one after another, in the first half of its time at the latest.
  const letters = [...x.text].length, shown = x.anim === 'type' ? Math.floor(Math.min(1, t / Math.max(0.3, Math.min(x.dur * 0.5, letters * 0.06))) * letters + 1e-6) : Infinity;
  const w = Math.max(1, ...all.map((s) => g.measureText(s).width)), h = lh * all.length, pad = px * 0.35, cx = x.x * W, cy = x.y * H;
  const k = Math.min(1, t / IN, (x.dur - t) / IN), on = x.anim === 'fade' || x.anim === 'pop' || x.anim === 'slide';
  g.save();
  if (on && k < 1) g.globalAlpha = Math.max(0, ease(Math.max(0, k)));
  g.translate(cx, cy);
  if (x.anim === 'pop' && t < IN) { const s = 0.6 + 0.4 * ease(t / IN) + 0.12 * Math.sin((t / IN) * Math.PI); g.scale(s, s); }
  if (x.anim === 'slide' && t < IN) g.translate(0, (1 - ease(t / IN)) * px * 1.5);
  if (x.box) { g.fillStyle = x.box; round(g, -w / 2 - pad, -h / 2 - pad * 0.6, w + pad * 2, h + pad * 1.2, px * 0.22); }
  else if (!x.outline) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = px * 0.18; g.shadowOffsetY = px * 0.05; }
  let left = shown;
  all.forEach((s, i) => {
    const part = left >= [...s].length ? s : [...s].slice(0, Math.max(0, left)).join('');
    left -= [...s].length + 1;
    // A typed line grows from its left end, so the letters that stand do not move.
    if (x.anim === 'type') { g.textAlign = 'left'; line(g, x, part, -g.measureText(s).width / 2, (i - (all.length - 1) / 2) * lh, px); } else line(g, x, part, 0, (i - (all.length - 1) / 2) * lh, px);
  });
  g.restore();
  return { id: x.id, x: cx - w / 2 - pad, y: cy - h / 2 - pad, w: w + pad * 2, h: h + pad * 2 };
}

/** Credits: the lines come from under the picture and leave over its top in the time they have. After an empty line the next line is a heading. */
function credits(g: Ctx, x: TextItem, t: number, W: number, H: number): Box {
  const px = x.size * H, lh = px * 1.5, all = x.text.split('\n').slice(0, 200), total = all.length * lh, y0 = H + lh / 2 - (t / x.dur) * (H + total + lh);
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (x.box) { g.fillStyle = x.box; g.globalAlpha = 0.6; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  if (!x.outline) { g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = px * 0.2; }
  all.forEach((s, i) => {
    const y = y0 + i * lh;
    if (y < -lh || y > H + lh || !s.trim()) return;
    const head = (i === 0 || !all[i - 1].trim()) && i + 1 < all.length && !!all[i + 1].trim();
    g.font = fontOf(x, head ? px * 0.72 : px, head ? false : true); g.globalAlpha = head ? 0.8 : 1;
    line(g, x, s, W / 2, y, px);
  });
  g.restore();
  return { id: x.id, x: W * 0.1, y: 0, w: W * 0.8, h: H };
}

/** A ticker: a band as wide as the picture, and the line running through it from right to left without an end. */
function ticker(g: Ctx, x: TextItem, t: number, W: number, H: number): Box {
  const px = x.size * H, band = px * 1.9, cy = x.y * H, s = `${x.text.replace(/\s*\n\s*/g, '   •   ')}   •   `;
  g.save(); g.font = fontOf(x, px); g.textAlign = 'left'; g.textBaseline = 'middle';
  if (x.box) { g.fillStyle = x.box; g.fillRect(0, cy - band / 2, W, band); }
  g.beginPath(); g.rect(0, cy - band / 2, W, band); g.clip();
  const w = Math.max(px, g.measureText(s).width);
  // It begins at the right edge and then repeats itself seamlessly.
  let at = W - t * x.speed * W;
  if (at < 0) at = at % w;
  for (let n = 0; at < W && n < 60; at += w, n++) line(g, x, s, at, cy + px * 0.04, px);
  g.restore();
  return { id: x.id, x: 0, y: cy - band / 2, w: W, h: band };
}

/** Draws the texts of one moment and says where each lies, for a finger that wants to move one. */
export function drawTexts(g: Ctx, texts: { item: TextItem; t: number }[], W: number, H: number): Box[] {
  const boxes: Box[] = [];
  for (const { item, t } of texts) {
    if (!item.text.trim()) continue;
    try { boxes.push(item.kind === 'credits' ? credits(g, item, t, W, H) : item.kind === 'ticker' ? ticker(g, item, t, W, H) : plain(g, item, t, W, H)); } catch (e) { console.warn(e); }
  }
  return boxes;
}
