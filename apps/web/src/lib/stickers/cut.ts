// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { askModel, canDepth } from '../photoedit/depth';
import { CUT } from '../photoedit/depthFiles';
import { boxOf, subjectMask, type Mask } from './mask';

export type CutOut = typeof cutOut;
/**
 * Finds what a photo shows and cuts it out of its background, on this device: the model is downloaded once, and the
 * photo goes nowhere. The public pages do not carry this (ui/StickersInChats.tsx).
 */
export async function cutOut(photo: HTMLCanvasElement, say: (text: string) => void, signal?: AbortSignal): Promise<Mask> {
  if (!canDepth()) throw new Error('This browser cannot cut a photo out by itself. Use a shape or the brush.');
  const raw = await askModel(CUT.model, CUT.side, 'cut-out part', photo, say, signal);
  const g = photo.getContext('2d', { willReadFrequently: true })!, px = g.getImageData(0, 0, photo.width, photo.height);
  const m = subjectMask(raw, CUT.side, px.data, photo.width, photo.height), box = boxOf(m);
  if (!box || box.w * box.h < photo.width * photo.height * 0.002) throw new Error('Nothing in this photo stands out clearly. Use a shape, or paint over what should stay.');
  return m;
}
