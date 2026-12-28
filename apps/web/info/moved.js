// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// For an address that was a page of its own and is a part of the documentation page now (info/help.ts, movedPage).
// The page forwards without this too; this keeps the part somebody's old link pointed at: /security/#server.
const d = document.documentElement.dataset;
const part = /^#[a-z0-9-]{1,60}$/.test(location.hash) && d.pre !== undefined ? d.pre + location.hash.slice(1) : d.at;
location.replace(d.moved + '#' + part);
