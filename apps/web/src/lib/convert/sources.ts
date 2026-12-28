// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The source of the FFmpeg program that the Convert tool serves (./core.ts): FFmpeg is free software under the GNU
 * General Public License, and whoever hands out the program owes its source. These are the archives of exactly what
 * @ffmpeg/core 0.13.0 was built from: the recipe of ffmpeg.wasm at that version, and every library at the commit the
 * recipe names. The build of the site fetches them once, compares the sums, and serves them from our own site
 * (vite.convert.ts), so the source stays there also when another site is gone. Plain data: the build reads this file.
 *
 * A new version of the core: a new folder and a new list, taken from the Dockerfile of that version.
 */
export interface SourceFile { file: string; from: string; sha256: string; bytes: number; what: string; licence: string }
export const SOURCE_DIR = '/sources/ffmpeg-core-0.13.0/';
export const SOURCES: SourceFile[] = [
  { file: 'ffmpeg.wasm-v0.13.0.tar.gz', from: 'https://codeload.github.com/ffmpegwasm/ffmpeg.wasm/tar.gz/refs/tags/v0.13.0', sha256: '5fbc7d5a345d76d458671f19be04de17498ae4dfc2b4fc11c24223778608077c', bytes: 1264257, what: 'ffmpeg.wasm 0.13.0: the build recipe (Dockerfile, build/, patches/) and the glue code', licence: 'MIT' },
  { file: 'FFmpeg-946fcce07b6d.tar.gz', from: 'https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/946fcce07b6dcd0331c8cc609192aeff5e1924f8', sha256: '0aa2b1de2a5698b20a23e93d539a9a8e82ca0117496c5bdf05d198805f42bb3b', bytes: 17333895, what: 'FFmpeg', licence: 'GPL 2.0 or later, as configured' },
  { file: 'x264-b35605ace3dd.tar.gz', from: 'https://codeload.github.com/mirror/x264/tar.gz/b35605ace3ddf7c1a5d67a2eb553f034aef41d55', sha256: 'cd71a7515b0e9a012e1ac9b1f8415bebcaf6fc97d4db32286642ac4c0fbe24f9', bytes: 1040327, what: 'x264', licence: 'GPL 2.0 or later' },
  { file: 'x265-e444744c0397.tar.gz', from: 'https://bitbucket.org/multicoreware/x265_git/get/e444744c03978c1fb4e037168967020cf2648427.tar.gz', sha256: '0a3d41f6b4e2fe5a49d783d6631bd1a49c44cdf999074a3ff09e2cb71ac8ed33', bytes: 1836260, what: 'x265 (built into the multi-thread core only)', licence: 'GPL 2.0 or later' },
  { file: 'libvpx-6df3ec345578.tar.gz', from: 'https://codeload.github.com/webmproject/libvpx/tar.gz/6df3ec34557879fff673706f4a1d9fbd0f3a6f0e', sha256: '073bd6202e4c55c8cb759abbb123aecd4cc8d99f52ba27af790178cfb1108423', bytes: 5675704, what: 'libvpx', licence: 'BSD 3-Clause' },
  { file: 'lame-2badea1974ae.tar.gz', from: 'https://codeload.github.com/ffmpegwasm/lame/tar.gz/2badea1974ae36cb8312afe99cff1e6b3b5decee', sha256: '0d97ba0776988f5730e0ce1fa936e7c5d6836c757993ba55073513fe89cf410a', bytes: 1525181, what: 'LAME', licence: 'LGPL 2.0 or later' },
  { file: 'ogg-be05b13e98b0.tar.gz', from: 'https://codeload.github.com/xiph/ogg/tar.gz/be05b13e98b048f0b5a0f5fa8ce514d56db5f822', sha256: 'b2ff5c003e5697507169f7d614d64dc4e8bf030c85ad081bec75c164566f8246', bytes: 254382, what: 'libogg', licence: 'BSD 3-Clause' },
  { file: 'theora-8e4808736e9c.tar.gz', from: 'https://codeload.github.com/xiph/theora/tar.gz/8e4808736e9c181b971306cc3f05df9e61354004', sha256: '83e1c8682d6496352286fa0967aeda5d78c422110312d111cf99fdf03ed73db0', bytes: 1220802, what: 'libtheora', licence: 'BSD 3-Clause' },
  { file: 'opus-v1.6.1.tar.gz', from: 'https://codeload.github.com/xiph/opus/tar.gz/refs/tags/v1.6.1', sha256: 'bf0b97ec7a65890b8db90ef94c4d6c18de12584c3085031953a10986f5917745', bytes: 4888071, what: 'Opus 1.6.1 (the tag in its repository; the recipe takes the release archive of the same version)', licence: 'BSD 3-Clause' },
  { file: 'vorbis-0657aee69dec.tar.gz', from: 'https://codeload.github.com/xiph/vorbis/tar.gz/0657aee69dec8508a0011f47f3b69d7538e9d262', sha256: '6ccc3fa4cfd3072f9a772025cc8fd712098d081c00171b09b6627ffced7faa88', bytes: 1235008, what: 'libvorbis', licence: 'BSD 3-Clause' },
  { file: 'zlib-da607da739fa.tar.gz', from: 'https://codeload.github.com/madler/zlib/tar.gz/da607da739fa6047df13e66a2af6b8bec7c2a498', sha256: 'b9258cf6254e7f7c37f1cd61dba943a1c5ea3cff5718c789834dac359094f5f7', bytes: 1567269, what: 'zlib', licence: 'zlib' },
  { file: 'libwebp-4fa219123383.tar.gz', from: 'https://codeload.github.com/webmproject/libwebp/tar.gz/4fa21912338357f89e4fd51cf2368325b59e9bd9', sha256: '923f3382a47a2af185c3240c954cf004428b237bd7317413a95146d01eb4b94b', bytes: 3834766, what: 'libwebp', licence: 'BSD 3-Clause' },
  { file: 'freetype-0a0221a1347e.tar.gz', from: 'https://codeload.github.com/freetype/freetype/tar.gz/0a0221a1347e2f1e07c395263540026e9a0aa7c7', sha256: '11cd478953fc1d382f20a233b8e2aed6c31b47cbf0568c4bdb3334bcc1550698', bytes: 2517889, what: 'FreeType', licence: 'FreeType License or GPL 2.0' },
  { file: 'fribidi-b93119f5fdc7.tar.gz', from: 'https://codeload.github.com/fribidi/fribidi/tar.gz/b93119f5fdc7ea47672cc304c1455ffa6dfe7536', sha256: 'f309091695b3b0f2fd5f9caa7941d906ab08df9ab8f9931bf5ee674bc00b489b', bytes: 2161272, what: 'FriBidi', licence: 'LGPL 2.1 or later' },
  { file: 'harfbuzz-863d3f7787c6.tar.gz', from: 'https://codeload.github.com/harfbuzz/harfbuzz/tar.gz/863d3f7787c6df18d20e4535c5906bf3eb803bd5', sha256: '35d6211b9310646c8d6b7c06d697439efd26d787ec8fff2508e6b936836ca492', bytes: 38790161, what: 'HarfBuzz', licence: 'MIT' },
  { file: 'libass-4a05d8127f52.tar.gz', from: 'https://codeload.github.com/libass/libass/tar.gz/4a05d8127f525943ebf45fdc6497c9e665947f0d', sha256: '3546ecc8748c62e100a9dd18e52ea2d17d7facedf89cfcad97000ad60b1bce2b', bytes: 351823, what: 'libass', licence: 'ISC' },
  { file: 'zimg-f819b14e8f39.tar.gz', from: 'https://codeload.github.com/sekrit-twc/zimg/tar.gz/f819b14e8f39d1282400b0d9543e8ef73c1b2bbd', sha256: '4dc9faba466bce429226f0f5454cb7948ec2b70f6b5b6de383898227b38e51da', bytes: 326822, what: 'zimg', licence: 'WTFPL' },
  { file: 'dav1d-54706fc6bc0c.tar.gz', from: 'https://codeload.github.com/videolan/dav1d/tar.gz/54706fc6bc0cdecab7e9593974a4039cc038fca7', sha256: '9edb11a2108b375cc58370354e705feebc93430bb780130363815c1e1ac0c250', bytes: 1751896, what: 'dav1d', licence: 'BSD 2-Clause' },
];
