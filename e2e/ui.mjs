// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Small helpers for the sidebar layout: menu (desktop) and Settings sub-pages.
export async function menu(p, item) {
  await p.click('button[title="Menu"]');
  // Browse People is opened from Contacts since the menu took its agreed layout.
  if (item === 'Browse People') { await p.click('.menu button:has-text("Contacts")'); await p.click('button[title="Browse people"]'); return; }
  await p.click(`.menu button:has-text("${item}")`);
}
export async function settingsPage(p, row) {
  await menu(p, 'Settings');
  await p.click(`.settings .rowbtn:has-text("${row}")`);
}
export async function backToChats(p) {
  await p.click('button[aria-label="Back to chats"]');
}
