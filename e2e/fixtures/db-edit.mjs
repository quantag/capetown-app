// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
// Two sections of e2e/db.mjs: editing rows in the grid, and the columns of a table. The page shows the table `items`.

/** Changes wait in the grid until Save. Leaves the table with one row less than before (id 2), as the sections after it expect. */
export async function editing({ A, pg, SCHEMA, check, until, cells, shot }) {
  const I = '[data-table=items]', td = (row, col) => `${I} [data-grid] tbody tr:nth-child(${row}) td:nth-child(${col + 2})`, inp = `${I} input[name=db-in]`;
  const one = async (sql) => Object.values((await pg.query(sql)).rows[0] ?? {})[0], items = (what, id) => one(`SELECT ${what} FROM ${SCHEMA}.items WHERE id = ${id}`);
  const type = async (row, col, text) => { await A.click(td(row, col)); if (!(await A.$(inp))) await A.click(td(row, col)); await A.waitForSelector(inp); await A.fill(inp, text); await A.keyboard.press('Enter'); };
  const draft = () => A.textContent(`${I} [data-draft]`), save = () => A.click(`${I} button[name=db-save]`), press = (name) => A.click(`${I} button[name=${name}]`);
  const saved = () => until(async () => /^Saved/.test(await A.textContent(`${I} [data-said]`, { timeout: 500 }).catch(() => '')) && !(await A.$(`${I} td.chg`)));
  const page = () => A.inputValue(`${I} [data-pager=top] input[name=db-page]`);

  await A.click(td(2, 1));
  check('a press marks a cell, and Save has nothing to do', !!(await A.$(`${td(2, 1)}.sel`)) && !(await A.$(inp)) && await A.isDisabled(`${I} button[name=db-save]`));
  const evil = `O'Brien "x"; DROP TABLE ${SCHEMA}.items; --`;
  await type(2, 1, evil);
  await A.click(td(2, 3)); await press('db-null'); await type(2, 2, 'not a number');
  check('changed cells are marked and counted, and the database has none of them', (await A.$$(`${I} td.chg`)).length === 3 && /^1 row changed, not saved yet/.test(await draft()) && await items('name', 2) === 'Item 2', await draft());
  await save(); await A.waitForSelector(`${I} [data-fault="22P02"]`);
  check('a value the column does not take: the database\u2019s words, the row marked, nothing saved, the changes still here', !!(await A.$(`${I} [data-notsaved]`)) && !!(await A.$(`${I} tr.bad[data-n="1"]`)) && (await A.$$(`${I} td.chg`)).length === 3 && await items('name', 2) === 'Item 2');
  await shot(A, 'db-edit');
  await type(2, 2, '3.5'); await save();
  check('Save writes them together, as values', await saved() && await items('name', 2) === evil && await items('note', 2) === null && await items('price::text', 2) === '3.50' && await one(`SELECT count(*)::int FROM ${SCHEMA}.items WHERE name LIKE 'O''Brien%'`) === 1);
  await until(async () => (await cells(A))[1]?.[1] === evil);

  await type(4, 1, 'left behind'); await press('db-next'); await A.waitForSelector('button[name=db-leavestay]'); await A.click('button[name=db-leavestay]');
  check('turning a page with unsaved changes asks first; Stay keeps them', !!(await A.$(`${I} td.chg`)) && await page() === '1');
  await A.click('button[name=db-close]'); await A.waitForSelector('button[name=db-leavestay]'); await A.click('button[name=db-leavestay]');
  check('and so does the X', !!(await A.$(`${I} td.chg`)));
  await press('db-next'); await A.click('button[name=db-leavedrop]');
  check('Drop the changes goes on without them', await until(async () => await page() === '2' && (await cells(A))[0]?.[0] === '201') && await items('name', 4) === 'Item 4', JSON.stringify([await page(), (await cells(A))[0], await items('name', 4)]));
  await press('db-first'); await until(async () => (await cells(A))[0]?.[0] === '1');
  await type(4, 1, 'saved on the way'); await press('db-next'); await A.click('button[name=db-leavesave]');
  check('Save them saves and goes on', await until(async () => await page() === '2' && (await cells(A))[0]?.[0] === '201') && await items('name', 4) === 'saved on the way');
  await press('db-first'); await until(async () => (await cells(A))[3]?.[1] === 'saved on the way');

  await type(4, 1, 'mine'); await pg.query(`UPDATE ${SCHEMA}.items SET name = 'theirs' WHERE id = 4`); await save();
  check('what somebody else changed meanwhile is not overwritten', await until(async () => /Somebody else changed "name"/.test(await A.textContent(`${I} .dberr`, { timeout: 500 }).catch(() => ''))) && await items('name', 4) === 'theirs');
  await press('db-drop'); await press('db-refresh'); await until(async () => (await cells(A))[3]?.[1] === 'theirs');
  await type(4, 1, 'Item 4'); await save(); await saved();

  // A text with lines has a window of its own. It goes into the grid first as well.
  await A.click(td(1, 1)); await press('db-cellopen'); await A.fill('textarea[name=db-cell]', 'two\nlines'); await A.click('button[name=db-cellsave]');
  check('the window of a cell puts its text into the grid only', /1 row changed/.test(await draft()) && await items('name', 1) === 'Item 1');
  await A.click(td(1, 1)); await A.waitForSelector('textarea[name=db-cell]');
  check('a text with lines opens there by itself', await A.inputValue('textarea[name=db-cell]') === 'two\nlines');
  await A.click('.sxask button:has-text("Close")'); await press('db-drop');

  // Windows' line ends stay as they are, though a text field shows them as plain ones.
  await pg.query(`UPDATE ${SCHEMA}.items SET note = E'one\\r\\ntwo' WHERE id = 5`); await press('db-refresh'); await until(async () => /two/.test((await cells(A))[4]?.[3] ?? ''));
  await A.click(td(5, 3)); await press('db-cellopen'); await A.fill('textarea[name=db-cell]', 'one\ntwo!'); await A.click('button[name=db-cellsave]'); await save();
  check('the line ends of a text stay as they were', await saved() && await items('note', 5) === 'one\r\ntwo!');
  // While a statement of one's own runs, nothing in the grid can be changed.
  const tsql = `${I} textarea[name=db-tsql]`; await A.fill(tsql, 'SELECT pg_sleep(2)'); await press('db-trun');
  check('no editing while a statement still runs', await until(() => A.isDisabled(`${I} button[name=db-rowadd]`), 1500)); await A.waitForSelector(`${I} [data-tout]`); await press('db-trows'); await until(async () => (await cells(A))[0]?.[0] === '1');

  // One row away, one new: with the keyboard alone, from "Add a row" on.
  await A.click(td(2, 1)); await press('db-rowdelete');
  await press('db-rowadd'); await A.waitForSelector(inp); await A.keyboard.type('By keyboard'); await A.keyboard.press('Tab'); await A.keyboard.type('7.25'); await A.keyboard.press('Tab'); await A.keyboard.type('new here');
  check('a deleted and a new row wait too', /1 row added, 1 row deleted/.test(await draft()) && await items('count(*)::int', 2) === 1, await draft());
  await A.keyboard.press('Control+s');
  await until(async () => !!(await one(`SELECT id FROM ${SCHEMA}.items WHERE name = 'By keyboard'`))); const id = await one(`SELECT id FROM ${SCHEMA}.items WHERE name = 'By keyboard'`);
  check('Ctrl+S saves both, and the database gives the number', await saved() && await items('count(*)::int', 2) === 0 && await items(`price || '|' || note`, id) === '7.25|new here');
  // The new row goes again, so that the table is as before but for row 2.
  await press('db-last'); await until(async () => (await cells(A)).at(-1)?.[1] === 'By keyboard');
  await A.click(`${I} [data-grid] tbody tr:last-child td:nth-child(3)`); await press('db-rowdelete'); await save();
  check('a new row can be deleted like any other', await until(async () => await one(`SELECT count(*)::int FROM ${SCHEMA}.items`) === 449));
  await press('db-first'); await until(async () => (await cells(A))[0]?.[0] === '1');
}

/** The columns in the Structure tab, which is open. */
export async function columns({ A, pg, SCHEMA, check, until, heads, shot }) {
  const last = async () => (await pg.query(`SELECT column_name || ' ' || data_type || coalesce('(' || character_maximum_length || ')', '') || ' ' || is_nullable AS c FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'items' ORDER BY ordinal_position`)).rows.at(-1).c;
  const form = async (f) => { for (const [k, v] of Object.entries(f)) await A.fill(`input[name=db-col${k}]`, v); }, gone = () => A.waitForSelector('.dbcolform', { state: 'detached' });
  await A.click('button[name=db-coladd]');
  await form({ name: 'colour', type: 'character varying', size: '20', default: "'red'", comment: "the buyer's choice" }); await A.check('input[name=db-colnotnull]');
  const sql = await A.textContent('[data-colsql]'); await shot(A, 'db-column');
  check('a new column: the exact statements are shown, and nothing has run', sql === `SET LOCAL lock_timeout = '10s';\nALTER TABLE "${SCHEMA}"."items" ADD COLUMN "colour" character varying(20) DEFAULT 'red' NOT NULL;\nCOMMENT ON COLUMN "${SCHEMA}"."items"."colour" IS 'the buyer''s choice';` && await last() === 'note text YES', sql);
  await A.click('button[name=db-colsave]'); await gone();
  check('Save adds it', await last() === 'colour character varying(20) NO' && await until(async () => /the buyer's choice/.test(await A.textContent('[data-columns]'))));
  await A.click('[data-columns] tbody tr:nth-child(5) td:nth-child(2)'); await A.waitForSelector('.dbcolform[data-column=colour]');
  check('an opened column has its own values, and no statement yet', await A.inputValue('input[name=db-colsize]') === '20' && !(await A.$('[data-colsql]')));
  await form({ name: 'shade', type: 'integer', size: '', default: '' }); await A.click('button[name=db-colsave]'); await A.waitForSelector('.dbcolform [role=alert]');
  check('a change that fails in its second statement takes the first back', /Nothing was changed/.test(await A.textContent('.dbcolform [role=alert]')) && await last() === 'colour character varying(20) NO');
  await form({ type: 'text' }); await A.uncheck('input[name=db-colnotnull]'); await A.click('button[name=db-colsave]'); await gone();
  check('name, type and NOT NULL are changed together', await last() === 'shade text YES');
  await A.click('button[name=db-tabdata]');
  check('and the rows show the column', await until(async () => (await heads(A)).at(-1) === 'shade'));
}
