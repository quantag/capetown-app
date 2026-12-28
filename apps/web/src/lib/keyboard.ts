// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Whether a field that brings up the phone's keyboard is being typed in. */
function typingIn(): HTMLElement | null {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return null;
  if (el.tagName === 'TEXTAREA' || el.isContentEditable) return el;
  return el instanceof HTMLInputElement && !/^(button|checkbox|color|date|datetime-local|file|image|month|radio|range|reset|submit|time|week)$/.test(el.type) ? el : null;
}

/**
 * An iPhone puts a bar of its own (two arrows and a tick) over its keyboard; a page can't switch it off. When the
 * keyboard goes away but the field keeps the focus, the bar stays at the bottom of the screen, over the message
 * field, and the visible height does not count it. So when the keyboard has gone down, the field lets go of the
 * focus and the bar goes with it. Not on an iPad, where the keyboard can float: there it is up and takes no height.
 */
export function dropFieldWithKeyboard(vv: VisualViewport) {
  if (!/iPhone|iPod/.test(navigator.userAgent)) return;
  let up = false, timer = 0;
  // What the keyboard takes, whatever the zoom of the page.
  const taken = () => document.documentElement.clientHeight - vv.height * vv.scale;
  const look = () => {
    clearTimeout(timer);
    if (taken() > 150) { up = true; return; }
    if (!up) return;
    // It also goes down for a moment between two fields, when the phone is turned, and while another app is open.
    timer = window.setTimeout(() => {
      if (document.hidden || taken() > 150) return;
      up = false;
      typingIn()?.blur();
    }, 500);
  };
  vv.addEventListener('resize', look);
  document.addEventListener('visibilitychange', look);
}

/**
 * Since iOS 26 an iPhone lays its bar with two arrows and a tick over the page, above the keyboard, and does not count
 * it in the visible height; a page can't switch it off. So room is left for it. Older iPhones count it.
 */
export const OWN_BAR = /iPhone|iPod/.test(navigator.userAgent) && typeof CSS !== 'undefined' && CSS.supports('anchor-name: --a');
