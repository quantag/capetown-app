// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NAME_MAX, TEXT_MAX, type Closed, type Open } from './crypto';

/** Passwords from the CSV file of another manager (Google, Apple, Firefox, Bitwarden, 1Password, KeePass and others). */
export function rows(text: string): string[][] {
  const t = text.replace(/^\ufeff/, ''), first = t.slice(0, (t.indexOf('\n') + 1 || t.length + 1) - 1);
  const by = [',', ';', '\t'].sort((x, y) => first.split(y).length - first.split(x).length)[0];
  const out: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === by) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x)) out.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x)) out.push(row);
  return out;
}
const NAMES: Record<'name' | 'site' | 'user' | 'secret' | 'note', string[]> = {
  name: ['name', 'title', 'account'],
  site: ['url', 'website', 'web site', 'login_uri', 'login uri', 'urls'],
  user: ['username', 'user name', 'login_username', 'login name', 'login', 'email', 'user'],
  secret: ['password', 'login_password'],
  note: ['note', 'notes', 'comments', 'extra'],
};
export const hostOf = (site: string): string => { try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(site) ? site : `https://${site}`).hostname.replace(/^www\./, ''); } catch { return ''; } };
export interface Found { entries: { open: Open; closed: Closed }[]; left: number }
export function fromCsv(text: string): Found {
  const [head, ...body] = rows(text), col = {} as Record<keyof typeof NAMES, number>;
  const heads = (head ?? []).map((h) => h.trim().toLowerCase());
  for (const k of Object.keys(NAMES) as (keyof typeof NAMES)[]) col[k] = NAMES[k].map((n) => heads.indexOf(n)).find((i) => i >= 0) ?? -1;
  if (col.secret < 0) throw new Error('No passwords were found in this file. In the other program, choose to export as CSV.');
  // A code for two-step sign-in is worth keeping even though the Vault does not count it down: it goes into the note.
  const otp = heads.findIndex((h) => ['otpauth', 'login_totp', 'totp', 'otp'].includes(h));
  const entries: Found['entries'] = [];
  let left = 0;
  for (const r of body) {
    const get = (k: keyof typeof NAMES) => (col[k] < 0 ? '' : r[col[k]] ?? '');
    const secret = get('secret'), site = get('site').trim(), user = get('user').trim(), note = [get('note').trim(), otp >= 0 && r[otp] ? `Two-step code: ${r[otp]}` : ''].filter(Boolean).join('\n');
    const name = get('name').trim() || hostOf(site) || user;
    if ((!secret && !note) || !name || secret.length > TEXT_MAX || note.length > TEXT_MAX) { left++; continue; }
    entries.push({ open: { kind: secret ? 'password' : 'note', name: name.slice(0, NAME_MAX), user: user.slice(0, NAME_MAX), site: site.slice(0, 1000) }, closed: { secret, note } });
  }
  return { entries, left };
}
