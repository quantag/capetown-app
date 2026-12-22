// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Drawing, text and emoji on a photo before it is sent. All sizes are fractions of the picture's width, so the
// result looks the same whatever size the picture is shown at.
export type Stroke = { k: 'stroke'; color: string; w: number; pts: number[] };
export type Label = { k: 'label'; text: string; x: number; y: number; size: number; color: string };
export type Item = Stroke | Label;

export const COLOURS = ['#ffffff', '#14161a', '#e5333a', '#f7c815', '#35c46a', '#3390ec', '#b455e0'];
export const PENS = [0.006, 0.012, 0.024];
export const STICKER_EMOJI = ['😀', '😂', '😍', '😎', '🥳', '😢', '😡', '🤔', '👍', '👎', '👏', '🙏', '💪', '❤️', '🔥', '⭐', '✨', '🎉', '🎂', '🎁', '🌹', '☀️', '🌈', '⚡', '🐱', '🐶', '🍕', '☕', '⚽', '✈️', '📍', '✅'];
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Color Emoji', sans-serif";
const isEmoji = (t: string) => STICKER_EMOJI.includes(t);

/** Where a label lies, in canvas pixels (for picking it with a finger and for the selection frame). */
export function labelBox(ctx: CanvasRenderingContext2D, l: Label): { x: number; y: number; w: number; h: number } {
  const W = ctx.canvas.width, px = l.size * W;
  ctx.font = `${isEmoji(l.text) ? '' : '700 '}${px}px ${FONT}`;
  const w = Math.max(px * 0.6, ctx.measureText(l.text).width), h = px * 1.25;
  return { x: l.x * W - w / 2, y: l.y * W - h / 2, w, h };
}

export function drawItems(ctx: CanvasRenderingContext2D, items: Item[], selected: Label | null = null): void {
  const W = ctx.canvas.width;
  ctx.save();
  for (const it of items) {
    if (it.k === 'stroke') {
      ctx.strokeStyle = it.color; ctx.fillStyle = it.color; ctx.lineWidth = it.w * W; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (it.pts.length === 2) { ctx.beginPath(); ctx.arc(it.pts[0] * W, it.pts[1] * W, (it.w * W) / 2, 0, Math.PI * 2); ctx.fill(); continue; }
      ctx.beginPath(); ctx.moveTo(it.pts[0] * W, it.pts[1] * W);
      for (let i = 2; i < it.pts.length; i += 2) ctx.lineTo(it.pts[i] * W, it.pts[i + 1] * W);
      ctx.stroke();
    } else {
      const px = it.size * W;
      ctx.font = `${isEmoji(it.text) ? '' : '700 '}${px}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (!isEmoji(it.text)) {
        // An outline in the opposite tone keeps text readable on any photo.
        ctx.lineJoin = 'round'; ctx.lineWidth = px * 0.14; ctx.strokeStyle = it.color === '#14161a' ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.6)';
        ctx.strokeText(it.text, it.x * W, it.y * W);
      }
      ctx.fillStyle = it.color; ctx.fillText(it.text, it.x * W, it.y * W);
    }
  }
  if (selected) {
    const b = labelBox(ctx, selected), pad = W * 0.008;
    ctx.setLineDash([W * 0.012, W * 0.008]); ctx.lineWidth = Math.max(2, W * 0.003); ctx.strokeStyle = '#fff';
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
  }
  ctx.restore();
}
/** The top-most label under a point (canvas pixels), or null. */
export function labelAt(ctx: CanvasRenderingContext2D, items: Item[], x: number, y: number): Label | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.k !== 'label') continue;
    const b = labelBox(ctx, it), pad = ctx.canvas.width * 0.02;
    if (x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) return it;
  }
  return null;
}
