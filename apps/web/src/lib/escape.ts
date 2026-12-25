// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Escape closes the topmost window or menu, as people expect on a computer. Every window and menu already closes
 * when the dimmed area around it is pressed; Escape presses that area for the one on top. A window that must be
 * answered (a new device asking for approval) has no such area and stays.
 */
export function installEscape(): void {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    let top: HTMLElement | null = null, topZ = -Infinity;
    for (const el of document.querySelectorAll<HTMLElement>('.backdrop, .menuback, .menu-backdrop')) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const z = Number(s.zIndex) || 0;
      if (z >= topZ) { top = el; topZ = z; }
    }
    // No window or menu is open: the emoji panel under the message field closes.
    top ??= document.querySelector<HTMLElement>('.emojipanel button.close, .emojipicker button.close');
    // Messages are being selected: that ends.
    top ??= document.querySelector<HTMLElement>('.selbar button[name=selclose]');
    // In a call: the More sheet.
    top ??= document.querySelector<HTMLElement>('.callscreen:has(.sheet) button[title="More"]');
    if (!top) return;
    e.preventDefault();
    top.click();
  });
}
