// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// On its own, because the monitor (a process of its own) needs it without the API around it.
/** What counts as attacks taken together: not `token`, which old apps cause, and not a ban, which follows tries that are counted. */
export const ATTACK_SQL = `(kind IN ('signin','scan','limit','site') OR (kind = 'ssh' AND what = 'Failed tries'))`;
