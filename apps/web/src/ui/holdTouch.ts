// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * For a field that is drawn on: a finger there draws and never scrolls what lies around it. The style
 * `touch-action: none` says the same, but the iPhone does not keep to it everywhere (an <svg> over a page that
 * scrolls), so the touch itself is refused to the browser, which has to be done by a listener that is not passive;
 * React's own are. Pointer events, which do the drawing, still come. Used as a ref: <svg ref={holdTouch}>.
 */
export const holdTouch = (el: Element | null): (() => void) | undefined => {
  if (!el) return;
  const hold = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  el.addEventListener('touchstart', hold, { passive: false }); el.addEventListener('touchmove', hold, { passive: false });
  return () => { el.removeEventListener('touchstart', hold); el.removeEventListener('touchmove', hold); };
};
