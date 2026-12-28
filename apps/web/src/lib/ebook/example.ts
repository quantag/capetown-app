// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import url from './example/alice.epub?url';

/**
 * The example book: "Alice's Adventures in Wonderland" by Lewis Carroll (1865), in the public domain. A file of the
 * app itself (made by tools/ebook-example.mjs), fetched when somebody asks for it.
 */
export const EXAMPLE = { name: 'Alice\u2019s Adventures in Wonderland.epub', title: 'Alice\u2019s Adventures in Wonderland', author: 'Lewis Carroll' };
export async function exampleBook(): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('The example book could not be loaded.');
  return new Uint8Array(await r.arrayBuffer());
}
