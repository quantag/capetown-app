// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  p.on('console', (m) => console.log('page:', m.text()));
  p.on('pageerror', (e) => console.log('page error:', e.message));
  await p.goto('http://localhost:8099/index.html' + (process.argv[2] ?? ''));
  const r = await Promise.race([p.evaluate(() => window.result), new Promise((ok) => setTimeout(() => ok({ failed: "no result in 150 s" }), 150000))]);
  console.log(await p.textContent('#log')); console.log(JSON.stringify(r));
  await b.close(); process.exit(r.failed ? 1 : 0);
})();
