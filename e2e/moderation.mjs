// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Roles and Report: admin by server command only, moderators by invitation, passkey for every staff call,
// a report shows moderators only what the reporter sent, suspension stops the account without erasing it.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const one = async (q, a = []) => (await db.query(q, a)).rows[0];
const SERVER = fileURLToPath(new globalThis.URL('../apps/server', import.meta.url));
const cli = (...args) => { try { return { code: 0, out: execFileSync('npx', ['tsx', 'src/cli.ts', ...args], { cwd: SERVER, encoding: 'utf8', env: process.env }) }; } catch (e) { return { code: e.status, out: String(e.stdout) }; } };
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const MARK = `cheap watches ${s}`;
async function mk(tag, withAuth) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  if (withAuth) {
    const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  }
  const email = `${tag}${s}@x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const id = (await one('SELECT id FROM users WHERE email=$1', [email])).id;
  return { p, id, email, name: `${tag}${s}` };
}
const publish = (u) => db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [u.id, u.name]);
// A plain request with the page's own session, to see exactly what the server answers.
const call = (u, method, path, body) => u.p.evaluate(async ([api, method, path, body]) => {
  const r = await fetch(api + path, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.text() };
}, [API, method, path, body]);
const settings = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.waitForSelector('.settings'); };
async function addPasskey(p) {
  await settings(p);
  await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test key'); await p.click('.passkeys button:has-text("Add a passkey")');
  await p.click('.modal.confirm button:has-text("Continue")'); await p.waitForSelector('.codelist', { timeout: 15000 });
  const codes = (await p.textContent('.codelist')).trim().split('\n');
  await p.click('.modal.codes button:has-text("I saved them")'); await p.waitForSelector('.passkey:has-text("Test key")');
  await p.reload(); await p.waitForSelector('.sidebar');
  return codes;
}
const moderation = async (p) => { await settings(p); await p.click('.settings .rowbtn:has-text("Moderation")'); };
try {
  const ADM = await mk('adm', true), MOD = await mk('mod', true), U = await mk('usr', false), T = await mk('tgt', false), X = await mk('xtr', false);
  for (const u of [ADM, MOD, T]) await publish(u);

  // Admin: only by the command on the server
  check('no Moderation row for an ordinary user', await (async () => { await settings(U.p); const n = await U.p.$('.settings .rowbtn:has-text("Moderation")'); await U.p.reload(); await U.p.waitForSelector('.sidebar'); return !n; })());
  check('staff addresses do not exist for a user', (await call(U, 'GET', '/mod/reports')).status === 404 && (await call(U, 'POST', '/mod/team', { username: U.name })).status === 404);
  const grant = cli('admin', 'grant', `@${ADM.name}`);
  check('the server command makes an admin', grant.code === 0 && /is now an admin/.test(grant.out) && /passkey/.test(grant.out));
  check('without a passkey the role does not count', JSON.parse((await call(ADM, 'GET', '/mod/me')).body).role === 'user' && (await call(ADM, 'GET', '/mod/team')).status === 404);
  await addPasskey(ADM.p);
  const modCodes = await addPasskey(MOD.p);
  check('with a passkey it does', JSON.parse((await call(ADM, 'GET', '/mod/me')).body).role === 'admin');
  check('a staff call without a fresh passkey is refused', /passkey_required/.test((await call(ADM, 'GET', '/mod/team')).body));

  // Team: invite, accept
  await moderation(ADM.p); await ADM.p.click('button[name=tab-team]');
  await ADM.p.fill('input[name=modname]', `@${MOD.name}`); await ADM.p.click('button[name=invitemod]');
  await ADM.p.waitForSelector(`.modmember:has-text("${MOD.name}"):has-text("invited")`, { timeout: 15000 });
  check('the admin was asked for the passkey and invited a moderator', true);
  await moderation(MOD.p); await MOD.p.waitForSelector('button[name=acceptmod]');
  check('the invitation says what a moderator can and cannot do', /can't read anyone's chats/.test(await MOD.p.textContent('.modinvite')));
  await MOD.p.click('button[name=acceptmod]');
  await MOD.p.waitForSelector('[data-empty=reports], .modcase', { timeout: 15000 }); // reports left by earlier runs may be there
  check('accepted: the moderator sees the queue', (await one('SELECT role FROM users WHERE id=$1', [MOD.id])).role === 'moderator');
  check('a moderator cannot reach admin pages or make anyone staff', (await call(MOD, 'GET', '/mod/log')).status === 404 && (await call(MOD, 'POST', '/mod/team', { username: X.name })).status === 404);
  // Browse: an admin gets every account, private ones too (U never made its profile public); a moderator does not
  const browse = async (u, query = '') => JSON.parse((await call(u, 'GET', `/users/browse?${query}`)).body);
  const found = await browse(ADM, `q=${U.name}`);
  check('the admin finds a private profile in Browse, marked private', found.length === 1 && found[0].id === U.id && found[0].private === true && found[0].suspended === false);
  const every = await browse(ADM);
  check('no email in the admin list', every.length > 0 && !JSON.stringify(every).includes('@x.com') && every.every((u) => !('email' in u)));
  const priv = await browse(ADM, `show=private&q=${U.name}`), privT = await browse(ADM, `show=private&q=${T.name}`);
  check('the admin can list private profiles only', priv.some((u) => u.id === U.id) && !privT.some((u) => u.id === T.id));
  for (const [who, u] of [['a moderator', MOD], ['an ordinary user', X]]) {
    const rows = [...await browse(u, `q=${T.name}`), ...await browse(u, `q=${U.name}`), ...await browse(u, 'show=private'), ...await browse(u, `q=${U.name}&role=admin&everyone=1`)];
    check(`${who} gets public profiles only, without the marks`, rows.some((r) => r.id === T.id) && !rows.some((r) => r.id === U.id || 'private' in r || 'suspended' in r));
  }
  // The page of a profile: an admin sees every part with its switch, nobody else gets that view.
  await call(T, 'POST', '/me/page', { about: 'hello', status: 'busy', links: { instagram: 'tname' }, games: ['chess'], show: { links: false } });
  const whole = JSON.parse((await call(ADM, 'GET', `/users/${T.id}/page`)).body);
  check('the admin sees a page with the hidden parts marked', whole.links?.instagram === 'tname' && whole.show.links === false && whole.status === 'busy');
  check('a moderator and an ordinary user do not', (await call(MOD, 'GET', `/users/${T.id}/page`)).status === 404 && (await call(X, 'GET', `/users/${T.id}/page`)).status === 404);
  await db.query('UPDATE passkeys SET user_id=$2 WHERE user_id=$1', [ADM.id, X.id]);
  check('an admin account without a passkey gets the ordinary list', (await browse(ADM, `q=${U.name}`)).length === 0);
  await db.query('UPDATE passkeys SET user_id=$1 WHERE user_id=$2', [ADM.id, X.id]);
  const openBrowse = async (u, find) => {
    await u.p.reload(); await u.p.waitForSelector('.sidebar');
    await u.p.click('button[title="Menu"]'); await u.p.click('.menu button:has-text("Contacts")'); await u.p.click('button[title="Browse people"]');
    await u.p.fill('.modal input', find.name); await u.p.waitForSelector(`.browse li:has-text("${find.name}")`);
  };
  await openBrowse(ADM, U);
  check('the search in the admin\'s Contacts shows it with a tag and the Private filter', !!(await ADM.p.$('.browse .browsetag:text("Private")')) && !!(await ADM.p.$('button[name=show-private]')) && /sees every account/.test(await ADM.p.textContent('.modal')));
  await ADM.p.screenshot({ path: '/tmp/e2e/admin-browse.png' });
  await openBrowse(MOD, T);
  check('a moderator sees no tags and no Private filter', !(await MOD.p.$('.browsetag')) && !(await MOD.p.$('button[name=show-private]')));

  // The level on the profile page: Admin and Moderator for everybody to see, nothing on other profiles
  const level = async (viewer, u) => {
    const answered = viewer.p.waitForResponse((r) => r.url().endsWith(`/users/${u.id}/role`));
    await openBrowse(viewer, u); await viewer.p.click(`.browse li:has-text("${u.name}") .memberlink`);
    await viewer.p.waitForSelector(`.profilecard h2:has-text("${u.name}")`); await answered; await viewer.p.waitForTimeout(300);
    return viewer.p.$eval('.profilecard .staffmark', (e) => e.textContent).catch(() => '');
  };
  check('an ordinary user sees Admin on the admin\'s profile', (await level(X, ADM)) === 'Admin');
  await X.p.screenshot({ path: '/tmp/e2e/profile-admin.png' });
  check('and Moderator on the moderator\'s', (await level(X, MOD)) === 'Moderator');
  check('an ordinary profile shows no level, to a user or to the admin', (await level(X, T)) === '' && (await level(ADM, U)) === '');
  await MOD.p.reload(); await MOD.p.waitForSelector('.sidebar'); await settings(MOD.p);
  check('and on one\'s own page in Settings', (await MOD.p.textContent('.settings .hero .staffmark')) === 'Moderator');
  for (const u of [ADM, MOD, X]) { await u.p.reload(); await u.p.waitForSelector('.sidebar'); }
  await moderation(MOD.p); await MOD.p.waitForSelector('[data-empty=reports], .modcase', { timeout: 15000 });

  // A recovery code confirms other things, but not moderation
  await db.query('UPDATE sessions SET passkey_at=NULL WHERE user_id=$1', [MOD.id]);
  check('a recovery code is accepted as a confirmation', (await call(MOD, 'POST', '/auth/confirm', { code: modCodes[0] })).status === 200);
  check('but does not open moderation', /passkey_required/.test((await call(MOD, 'GET', '/mod/reports')).body));

  check('nor lets a staff account add a passkey', /confirm_required/.test((await call(MOD, 'POST', '/passkeys/register/options')).body));

  // A report: T writes to U, U reports from the request
  await T.p.click('button[title="New chat"]'); await T.p.fill('.modal input[name=who]', U.email); await T.p.click('.modal button:has-text("Start")');
  await T.p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), U.name);
  await T.p.fill('.composer textarea', `Buy ${MARK} now`); await T.p.waitForTimeout(100); await T.p.keyboard.press('Enter');
  await U.p.click('.convlist li:has-text("Message request")'); await U.p.waitForSelector('.request');
  await U.p.click('.request button[name=reportrequest]'); await U.p.waitForSelector('.reportform');
  await U.p.check('.reportform input[value=spam]');
  await U.p.check('.reportform input[name=evidence]');
  await U.p.fill('.reportform textarea[name=note]', 'Unwanted advert');
  const note = await U.p.textContent('.reportnote');
  check('the dialog says what is sent and that it is readable', /can't read your chats/.test(note) && /1 message you ticked/.test(note) && /own words, sent readable/.test(note) && /not told who reported/.test(note));
  await U.p.screenshot({ path: '/mnt/project-files/capetown/redesign/report-dialog.png' }).catch(() => {});
  await U.p.click('button[name=sendreport]'); await U.p.waitForSelector('button[name=reportdone]');
  const row = await one('SELECT reason, note, evidence FROM reports WHERE target=$1', [T.id]);
  check('the report holds the reason, the note and the ticked message only', row.reason === 'spam' && row.note === 'Unwanted advert' && row.evidence.length === 1 && row.evidence[0].text.includes(MARK));
  await U.p.click('button[name=reportdone]');
  check('a second report about the same person the same day is not stored twice', (await call(U, 'POST', '/reports', { target: T.id, reason: 'spam' })).status === 200 && (await one('SELECT count(*)::int AS n FROM reports WHERE target=$1', [T.id])).n === 1);
  const hidden = await call(X, 'POST', '/reports', { target: U.id, reason: 'spam' }), none = await call(X, 'POST', '/reports', { target: '00000000-0000-4000-8000-000000000000', reason: 'spam' });
  check('a private account one cannot see answers like one that does not exist', hidden.status === 404 && hidden.body === none.body);
  check('a public profile can be reported by anyone', (await call(X, 'POST', '/reports', { target: T.id, reason: 'harassment' })).status === 200);
  // Reports about staff, and by the moderator, stay away from the moderator
  check('a report about the moderator is taken', (await call(U, 'POST', '/reports', { target: MOD.id, reason: 'other' })).status === 200);

  // The moderator's queue
  const got = MOD.p.waitForResponse((r) => r.url().endsWith('/mod/reports') && r.status() === 200);
  await MOD.p.reload(); await MOD.p.waitForSelector('.sidebar'); await moderation(MOD.p);
  const queue = await (await got).text();
  await MOD.p.waitForSelector(`.modcase[data-target="${T.id}"]`);
  const shown = await MOD.p.textContent(`.modcase[data-target="${T.id}"]`);
  check('the moderator sees the account, both reports and the disclosed message, marked as unchecked', shown.includes(MARK) && /2 reports/.test(shown) && /can't be checked/.test(shown) && shown.includes('Unwanted advert'));
  // What the reported person's public page shows to everybody is in front of the moderator; a part that is switched off is not.
  const tPage = JSON.parse(queue).find((g) => g.target.id === T.id)?.target.page;
  check('the moderator sees the public page of the account, without its hidden parts', tPage?.about === 'hello' && tPage.status === 'busy' && !tPage.links.instagram && !queue.includes('tname') && /About: hello/.test(await MOD.p.textContent(`.modcase[data-target="${T.id}"] [data-modpage]`)));
  check('the answer holds no email and not who reported', !queue.includes('@x.com') && !queue.includes(U.id) && !queue.includes(X.id));
  check('the moderator does not get the report about themselves', !queue.includes(MOD.id));
  await MOD.p.screenshot({ path: '/mnt/project-files/capetown/redesign/moderation-reports.png' }).catch(() => {});

  // Suspend
  await call(T, 'PUT', '/me/favorites', { apps: ['g:pit'] });
  const starred = async () => (await one('SELECT count(*)::int AS n FROM app_stars WHERE app=$1', ['g:pit'])).n, hadStar = await starred();
  await MOD.p.click(`.modcase[data-target="${T.id}"] button[name=suspend]`);
  await MOD.p.selectOption('.modsuspend select[name=days]', '1'); await MOD.p.selectOption('.modsuspend select[name=reason]', 'spam');
  await MOD.p.click('button[name=dosuspend]');
  await T.p.waitForSelector('.card.suspended', { timeout: 20000 });
  check('the suspended person sees until when and why', /Until .*Reason: spam or scam/.test(await T.p.textContent('.suspendedtext')));
  await T.p.screenshot({ path: '/mnt/project-files/capetown/redesign/suspended.png' }).catch(() => {});
  check('a suspended account is no longer counted in Favorites', hadStar >= 1 && (await starred()) === hadStar - 1);
  const blocked = await call(T, 'GET', '/conversations');
  check('everything else answers that the account is suspended', blocked.status === 403 && /"code":"suspended"/.test(blocked.body));
  check('closing erased the disclosed message and the note on the server', (await one('SELECT count(*)::int AS n FROM reports WHERE target=$1 AND (evidence IS NOT NULL OR note IS NOT NULL OR closed_at IS NULL)', [T.id])).n === 0);
  check('not found in Browse or by @username while suspended', !(await call(X, 'GET', `/users/browse?q=${T.name}`)).body.includes(T.id) && (await call(X, 'GET', `/users/lookup?q=@${T.name}`)).status === 404);
  await T.p.fill('textarea[name=appeal]', 'This was a mistake, please look again'); await T.p.click('button[name=sendappeal]');
  await T.p.waitForSelector('text=Your message was sent to the admin');
  check('one appeal per suspension', (await call(T, 'POST', '/me/appeal', { text: 'again' })).status === 400);
  await T.p.reload(); await T.p.waitForSelector('.card.suspended');
  check('still suspended after a reload, nothing was erased', await T.p.evaluate(async () => (await indexedDB.databases()).length > 0));

  // Admin: sees the appeal, lifts; the log
  await ADM.p.reload(); await ADM.p.waitForSelector('.sidebar'); await moderation(ADM.p);
  await ADM.p.waitForSelector(`.modcase[data-target="${MOD.id}"]`, { timeout: 15000 });
  check('the report about the moderator goes to the admin', true);
  await ADM.p.click('button[name=tab-suspended]'); await ADM.p.waitForSelector(`.modcase:has-text("${T.name}"):has-text("This was a mistake")`);
  check('totals for the admin', /accounts · .*suspended/.test(await ADM.p.textContent('[data-totals]')));
  await ADM.p.click(`.modcase:has-text("${T.name}") button[name=lift]`);
  await ADM.p.waitForSelector(`.modcase:has-text("${T.name}")`, { state: 'detached', timeout: 15000 });
  await T.p.click('button[name=recheck]'); await T.p.waitForSelector('.sidebar', { timeout: 20000 });
  check('lifted: the app is back with its chats', !!(await T.p.$(`.convlist li:has-text("${U.name}")`)));
  await ADM.p.click('button[name=tab-log]'); await ADM.p.waitForSelector('.modlogrow');
  const log = await ADM.p.textContent('.modlog');
  check('the log shows who did what', log.includes(`@${MOD.name}`) && /Suspended/.test(log) && /1 day, spam/.test(log) && /Lifted the suspension/.test(log) && /server command/.test(log));
  await ADM.p.screenshot({ path: '/mnt/project-files/capetown/redesign/moderation-log.png' }).catch(() => {});

  // A report that arrives after the moderator loaded the queue is not closed along with the ones they saw
  await db.query(`UPDATE reports SET created_at = created_at - interval '2 days' WHERE target=$1`, [T.id]);
  await call(U, 'POST', '/reports', { target: T.id, reason: 'spam' });
  const seen = (await db.query('SELECT id FROM reports WHERE target=$1 AND closed_at IS NULL', [T.id])).rows.map((r) => r.id);
  await db.query(`UPDATE reports SET created_at = created_at - interval '2 days' WHERE target=$1`, [T.id]);
  await call(X, 'POST', '/reports', { target: T.id, reason: 'illegal' });
  await call(MOD, 'POST', '/mod/reports/close', { target: T.id, action: 'dismiss', reports: seen });
  check('only the reports the moderator saw are closed', (await one('SELECT count(*)::int AS n FROM reports WHERE target=$1 AND closed_at IS NULL', [T.id])).n === 1);

  // Remove from Browse (closing the one that was left): the person's own switch does not undo it
  check('the moderator removes a profile from Browse', (await call(MOD, 'POST', '/mod/reports/close', { target: T.id, action: 'unlist', reports: (await db.query('SELECT id FROM reports WHERE target=$1 AND closed_at IS NULL', [T.id])).rows.map((r) => r.id) })).status === 200);
  await call(T, 'POST', '/me/public', { public: false }); await call(T, 'POST', '/me/public', { public: true });
  check('and the owner cannot list it again', (await one('SELECT unlisted FROM users WHERE id=$1', [T.id])).unlisted === true && !(await call(X, 'GET', `/users/browse?q=${T.name}`)).body.includes(T.id));
  check('a removed profile cannot be reported by strangers any more, as if it were not there', (await call(X, 'POST', '/reports', { target: T.id, reason: 'other' })).status === 404);
  check('a moderator cannot act on staff', (await call(MOD, 'POST', '/mod/reports/close', { target: MOD.id, action: 'dismiss', reports: (await db.query('SELECT id FROM reports WHERE target=$1', [MOD.id])).rows.map((r) => r.id) })).status === 404);

  // Deleting a suspended account does not end the suspension for that sign-in, nor for another way it had
  const twin = `twin-${Date.now()}@x.com`;
  check('the person has a second way to sign in', (await call(T, 'POST', '/me/sign-ins/dev', { email: twin })).status === 200);
  await db.query(`UPDATE reports SET created_at = created_at - interval '2 days' WHERE target=$1`, [T.id]);
  await call(U, 'POST', '/reports', { target: T.id, reason: 'spam' });
  await call(MOD, 'POST', '/mod/reports/close', { target: T.id, action: 'suspend', days: 7, reason: 'spam', reports: (await db.query('SELECT id FROM reports WHERE target=$1 AND closed_at IS NULL', [T.id])).rows.map((r) => r.id) });
  await T.p.waitForSelector('.card.suspended', { timeout: 20000 });
  await T.p.click('button[name=deleteaccount]'); await T.p.click('button[name=reallydelete]');
  await T.p.waitForSelector('input[type=email]', { timeout: 20000 });
  check('a suspended person can delete their account', !(await one('SELECT 1 AS x FROM users WHERE id=$1', [T.id])));
  await T.p.fill('input[type=email]', T.email); await T.p.click('.devlogin button:has-text("Sign in")');
  await T.p.waitForSelector('.card.suspended', { timeout: 20000 });
  check('signing in again with the same account is still suspended', /Reason: spam or scam/.test(await T.p.textContent('.suspendedtext')) && (await one('SELECT count(*)::int AS n FROM suspended_signins')).n >= 2);
  const viaTwin = await (await fetch(`${API}/auth/dev`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: twin }) })).json();
  check('and so is a new account by its other way', (await one('SELECT suspended_until > now() AS s FROM users WHERE id=$1', [viaTwin.user.id])).s === true);

  // A staff role does not survive an identity reset (here: a new browser, a recovery code, "I lost my other devices")
  const R = await b.newContext({ viewport: { width: 1000, height: 760 } }).then((c) => c.newPage());
  R.on('dialog', (d) => d.accept());
  await R.goto(URL); await R.fill('input[type=email]', MOD.email); await R.click('.devlogin button:has-text("Sign in")');
  await R.click('button:has-text("Use a recovery code instead")'); await R.fill('input[name=recovery]', modCodes[1]); await R.click('button:has-text("Sign in with recovery code")');
  await R.click('button:has-text("I lost my other devices")', { timeout: 20000 }); await R.click('button:has-text("Start a new identity")');
  await R.waitForSelector('.sidebar, .welcome', { timeout: 30000 }).catch(async (e) => { await R.screenshot({ path: '/tmp/e2e/moderation-reset.png' }); throw e; });
  check('an identity reset ends the role, with a log entry', (await one('SELECT role FROM users WHERE id=$1', [MOD.id])).role === 'user' && !!(await one(`SELECT 1 AS x FROM mod_log WHERE action='role-ended-reset' AND target=$1`, [MOD.id])));

  // The log's chain
  const chain = cli('modlog').out;
  check('the staff log checks out and names its last entry', /^OK/.test(chain) && /last entry: number \d+, hash [0-9a-f]{64}/.test(chain));
  const last = await one('SELECT id, detail FROM mod_log ORDER BY id DESC LIMIT 1');
  await db.query('UPDATE mod_log SET detail=$2 WHERE id=$1', [last.id, 'changed by hand']);
  const bad = cli('modlog');
  check('a changed row is found', bad.code === 2 && /does not fit the chain/.test(bad.out));
  await db.query('UPDATE mod_log SET detail=$2 WHERE id=$1', [last.id, last.detail]);
  check('removing the admin is the same command', /ordinary user again/.test(cli('admin', 'revoke', `@${ADM.name}`).out) && (await call(ADM, 'GET', '/mod/team')).status === 404);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/moderation-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
await db.end();
