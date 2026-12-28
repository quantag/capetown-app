// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Deck, type Order } from './player';

/** The decks in the browser's sound thread: orders come in, two stereo outputs go out, and the window hears where they are. */
declare const sampleRate: number, currentTime: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, c: new () => AudioWorkletProcessor): void;

const TELL = 6;
registerProcessor('dj-decks', class extends AudioWorkletProcessor {
  private decks = [new Deck(sampleRate), new Deck(sampleRate)] as const;
  private n = 0;
  private live = true;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ deck: 0 | 1; order: Order } | 'end'>) => {
      if (e.data === 'end') { this.live = false; return; }
      this.decks[e.data.deck].order(e.data.order, this.decks[1 - e.data.deck]);
    };
  }
  process(_: Float32Array[][], out: Float32Array[][]): boolean {
    const [a, b] = this.decks;
    // The one that is followed goes first.
    for (const i of a.sync ? [1, 0] : [0, 1]) { const o = out[i]; this.decks[i].run(o[0], o[1] ?? o[0], o[0].length, this.decks[1 - i]); }
    if (++this.n % TELL === 0) this.port.postMessage({ t: currentTime, decks: [a.told(b), b.told(a)] });
    return this.live;
  }
});
