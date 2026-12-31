// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The storage module: the ONLY place of the server that knows how its data is kept.
 *
 * Today everything is kept in PostgreSQL. The aim is a database that runs on any number of servers, and the way there
 * is to move every piece of SQL behind a function here, group by group, with no change in what the server does. A
 * group that lives here can later be written to a second store beside the first, compared, and switched, without the
 * rest of the server knowing.
 *
 * Rules for everything in this folder:
 *  - A function is named by what it does for the server ("count a play", "plays of all games"), never by how
 *    ("upsert", "select"). What it takes and gives back are plain values: no rows, no clients, no SQL, no type of pg.
 *  - Nothing in a signature may need one kind of database: no transaction handle that leaves the module, no serial
 *    number promised to be without gaps, no lock by name. One call is one piece of work that holds or does not.
 *  - What the tables enforce today (one row per key, a number that cannot be missing, rows that go with their owner)
 *    is written down as a test of the group in test/store.test.ts BEFORE the group can live anywhere else: another
 *    store enforces none of it by itself.
 *  - A function that reads or changes something that belongs to somebody takes the owner's id as an argument and keeps
 *    it in its condition. No query that moves here loses its "and this account".
 *  - What takes a right away (a session, a device, a member, a ban) is ONE call that holds in every store or fails.
 *    Never "the first store now, the second later": between the two somebody would still be let in.
 *  - A function says in its comment what may be lost or repeated if a call is made twice or its answer is lost.
 *
 * And for the rest of the server: NO NEW SQL OUTSIDE THIS FOLDER. test/store-rule.test.ts holds the list of files that
 * still have some; the list may only get shorter.
 */
export * as plays from './plays.js';
