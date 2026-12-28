// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: GPL-2.0-or-later
//
// This file, unlike the rest of GateCape, is free software under the GNU General Public License, version 2 or
// (at your option) any later version: it is what loads and starts FFmpeg. It comes with no warranty. The licence:
// ./GPL-2.0.txt. It is served with FFmpeg's source, under /sources/ffmpeg-core-0.13.0/ of the site.

/**
 * FFmpeg for the browser (npm @ffmpeg/core, GPL 2.0 or later; a program of its own that the Convert tool starts in a
 * worker and talks to by messages, see NOTICE). Its two files are copied next to the built site by vite.convert.ts, so
 * a device loads them from us and from nowhere else. Plain data only: the build reads this file too.
 *
 * The sums are those of the files that were checked. Change them only together with the version in package.json.
 */
export const CORE = {
  dir: '/assets/convert-0.13.0/',
  start: 'ffmpeg-core.js',
  files: {
    'ffmpeg-core.js': '3768cf6956aed622263e073851e8fbda70fc18edf6b4daa66d04ae55ed262b5f',
    'ffmpeg-core.wasm': '835a6df221f059011db44c2d3a77bdfc3028518e505e9deb05c380ccc6fd5996',
  } as Record<string, string>,
  /** What a device downloads the first time, for the words on the button. */
  bytes: 34_830_358,
};
