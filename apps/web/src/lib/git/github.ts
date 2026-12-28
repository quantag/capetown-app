// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ask } from './http';
import { pathOk } from './remote';
import { masked } from './tokens';

/**
 * The two questions Git asks GitHub's own service, besides git itself: who this token belongs to, and which
 * repositories it reaches. Both only read. The page asks them, never the worker that reads repositories, and a token
 * for github.com is the only one that comes here.
 */
export const GITHUB = 'github.com';
const API = 'api.github.com';
/** Where GitHub makes a token, with what Git needs filled in: reading and writing code, for the repositories the person chooses there. */
export const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=Git%20in%20GateCape&description=Clone%2C%20pull%20and%20push&contents=write';
export interface Repo { /** owner/name */ full: string; private: boolean; about: string; /** When something was pushed last. */ at: number; branch: string; size: number }
/** The tests play GitHub on this computer. Only a development build reads it. */
const place = (): { host: string; port: number } => { try { const t = import.meta.env.DEV && localStorage.getItem('git-test-api'); if (t) { const [host, port] = t.split(':'); return { host, port: Number(port) }; } } catch { /* none */ } return { host: API, port: 443 }; };

async function get(what: '/user' | `/user/repos?per_page=100&sort=pushed&page=${number}`, token: string, stop?: AbortSignal): Promise<any> {
  const r = await ask({ method: 'GET', ...place(), path: what, headers: [['Accept', 'application/vnd.github+json'], ['X-GitHub-Api-Version', '2022-11-28'], ['User-Agent', 'GateCape-Git'], ['Authorization', `Bearer ${token}`]], max: 8 * 1024 * 1024 }, stop);
  if (r.status === 401) throw new Error('GitHub did not accept this token. It may have run out, or not have been copied whole.');
  if (r.status === 403 || r.status === 429) throw new Error('GitHub did not answer this question: this token may not ask it, or there were too many questions in a short time.');
  let x: any;
  try { x = JSON.parse(new TextDecoder().decode(r.body)); } catch { throw new Error('GitHub gave an answer that could not be read.'); }
  if (r.status !== 200) throw new Error(masked(`GitHub answered ${r.status}${typeof x?.message === 'string' ? `: ${x.message.slice(0, 200)}` : ''}.`, token));
  return x;
}
const text = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/[\x00-\x1f\x7f\u200b-\u200f\u2028-\u202e\u2060-\u2069]/g, '').slice(0, n) : '');
/** Who the token belongs to. `email`: the address GitHub gives everybody for commits, which names no real one. */
export async function whoami(token: string): Promise<{ login: string; name: string; email: string }> {
  const x = await get('/user', token);
  if (typeof x?.login !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(x.login)) throw new Error('GitHub gave an answer that could not be read.');
  return { login: x.login, name: text(x.name, 100) || x.login, email: Number.isSafeInteger(x.id) ? `${x.id}+${x.login}@users.noreply.github.com` : '' };
}
/** The repositories this token reaches, those pushed to last first; at most 500. */
export async function reposOf(token: string, stop?: AbortSignal): Promise<Repo[]> {
  const out: Repo[] = [];
  for (let page = 1; page <= 5; page++) {
    const x = await get(`/user/repos?per_page=100&sort=pushed&page=${page}`, token, stop);
    if (!Array.isArray(x)) break;
    for (const r of x) if (typeof r?.full_name === 'string' && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(r.full_name) && pathOk(r.full_name)) out.push({ full: r.full_name, private: r.private !== false, about: text(r.description, 200), at: Date.parse(r.pushed_at) || 0, branch: text(r.default_branch, 200), size: Number.isFinite(r.size) ? r.size * 1024 : 0 });
    if (x.length < 100) break;
  }
  return out;
}
