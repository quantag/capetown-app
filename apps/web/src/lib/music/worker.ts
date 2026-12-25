// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { RATE, render } from './fm';
import { score } from './score';
import { TUNES, type TuneId } from './tunes';

/** Computes one tune beside the page, so that the game on the screen does not stumble. One tune, then it is closed. */
self.onmessage = (e: MessageEvent<TuneId>) => {
  const s = score(TUNES[e.data]), [left, right] = render(s);
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ rate: RATE, intro: s.intro ?? 0, left, right }, [left.buffer, right.buffer]);
};
