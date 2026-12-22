// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { animEnabled, emojiAnimation, lottie } from '../lib/animEmoji';

/**
 * One large emoji. If we have an animation for it, it plays twice when it comes on screen and again on a tap;
 * off screen it is stopped. Without an animation (or with animations switched off) it is the plain emoji.
 */
export function AnimatedEmoji({ emoji }: { emoji: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const anim = useRef<any>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!animEnabled() || !box.current) return;
    let gone = false;
    let io: IntersectionObserver | null = null;
    let plays = 0;
    (async () => {
      const dataJson = await emojiAnimation(emoji);
      if (!dataJson || gone) return;
      const l = await lottie();
      if (gone || !box.current) return;
      const a = l.loadAnimation({ container: box.current, renderer: 'svg', loop: false, autoplay: false, animationData: structuredClone(dataJson) });
      anim.current = a;
      a.addEventListener('complete', () => { if (++plays < 2) a.goToAndPlay(0, true); });
      a.addEventListener('DOMLoaded', () => !gone && setReady(true));
      io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) { plays = 0; a.goToAndPlay(0, true); } else a.pause();
      }, { threshold: 0.6 });
      io.observe(box.current);
    })().catch(() => {});
    return () => { gone = true; io?.disconnect(); anim.current?.destroy(); anim.current = null; };
  }, [emoji]);
  const replay = () => anim.current?.goToAndPlay(0, true);
  return (
    <span className={`animemoji ${ready ? 'ready' : ''}`} onClick={replay} role="img" aria-label={emoji}>
      <span className="glyph">{emoji}</span>
      <span className="anim" ref={box} aria-hidden="true" />
    </span>
  );
}
