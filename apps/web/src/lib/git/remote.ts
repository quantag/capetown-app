// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Where a repository comes from, and what may be asked there. The worker that reads repositories is treated as a
 * stranger: whatever it asks for, only git's own three addresses of the open repository go out, and the one for
 * pushing only while a push runs that the person pressed.
 */
export interface Remote {
  kind: 'https' | 'ssh';
  host: string;
  /** Not named when it is the usual one (443, 22). */
  port?: number;
  /** 'owner/name.git', with no slash in front (for ssh as it was written). */
  path: string;
  /** Only for ssh. */
  user?: string;
}
const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
/** The signs a path may have. A tilde is left out: inside quotes a server would not open it. */
const PATH = /^[A-Za-z0-9._/-]+$/;
export const pathOk = (p: string) => p.length > 0 && p.length <= 300 && PATH.test(p) && !p.startsWith('-') && !p.split('/').some((x) => x === '..' || x === '.');

/** Reads what people paste: a page's address, git@host:owner/name.git, ssh://…, or just owner/name for GitHub. Throws with words. */
export function readRemote(typed: string): Remote {
  const t = typed.trim().replace(/^git\s+clone\s+/, '').replace(/^git\+(?=https|ssh)/, '');
  if (!t) throw new Error('Type the address of the repository.');
  if (/^http:\/\//i.test(t)) throw new Error('Only https and SSH addresses work here: with plain http everybody on the way could read and change the code.');
  if (/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/.test(t) && pathOk(t)) return { kind: 'https', host: 'github.com', path: t.replace(/(\.git)?$/, '.git') };
  if (/^https:\/\//i.test(t)) {
    let u: URL;
    try { u = new URL(t); } catch { throw new Error('This is not an address of a repository.'); }
    if (u.username || u.password) throw new Error('There is a user or password in this address. Take it out: tokens are kept in your Vault, under Accounts.');
    let path = u.pathname.replace(/^\/+|\/+$/g, '');
    // A page inside a repository of GitHub (a file, a branch) means the repository.
    if (u.hostname === 'github.com' || u.hostname === 'www.github.com') path = `${path.split('/').slice(0, 2).join('/').replace(/\.git$/, '')}.git`;
    if (!HOST.test(u.hostname) || !pathOk(path) || (u.hostname.endsWith('github.com') && path.split('/').length < 2)) throw new Error('This is not an address of a repository.');
    return { kind: 'https', host: u.hostname.replace(/^www\.(?=github\.com$)/, ''), ...(u.port ? { port: Number(u.port) } : {}), path };
  }
  const m = /^ssh:\/\/([^@/\s]+)@([^:/\s]+)(?::(\d{1,5}))?\/+(\S+)$/i.exec(t) ?? /^([^@/\s:]+)@([^:/\s]+):()(\S+)$/.exec(t);
  if (m) {
    const host = m[2].toLowerCase(), port = m[3] ? Number(m[3]) : 22, path = m[4].replace(/\/+$/, '');
    if (!HOST.test(host) || !pathOk(path) || !userOk(m[1]) || port < 1 || port > 65535) throw new Error('This is not an address of a repository.');
    return { kind: 'ssh', host, user: m[1], ...(port !== 22 ? { port } : {}), path: /^ssh:/i.test(t) && host !== 'github.com' ? `/${path}` : path };
  }
  throw new Error('This is not an address of a repository. It looks like https://github.com/owner/name or git\x40github.com:owner/name.git.');
}
export const userOk = (u: string) => /^[A-Za-z0-9._-]{1,100}$/.test(u) && !u.startsWith('-');
export const remoteText = (r: Remote): string => (r.kind === 'https' ? httpsUrl(r) : r.port || r.path.startsWith('/') ? `ssh://${r.user}@${r.host}${r.port ? `:${r.port}` : ''}/${r.path.replace(/^\//, '')}` : `${r.user}@${r.host}:${r.path}`);
export const httpsUrl = (r: Remote): string => `https://${r.host}${r.port ? `:${r.port}` : ''}/${r.path}`;
/** What the worker calls the repository: an address with this shape for both kinds. */
export const workUrl = (r: Remote): string => (r.kind === 'https' ? httpsUrl(r) : `https://ssh.invalid/${r.path.replace(/^\//, '')}`);
export const repoName = (r: Remote): string => r.path.split('/').pop()!.replace(/\.git$/, '') || 'repository';
export const shortName = (r: Remote): string => (r.host === 'github.com' ? r.path.replace(/\.git$/, '') : `${r.host}/${r.path.replace(/^\/|\.git$/g, '')}`);
/** Its page on the web, for a button. Only from the host and the path, never from what a server says. */
export const pageOf = (r: Remote): string | null => (r.host === 'github.com' ? `https://github.com/${r.path.replace(/\.git$/, '')}` : r.kind === 'https' ? httpsUrl(r).replace(/\.git$/, '') : null);

export type Service = 'git-upload-pack' | 'git-receive-pack';
/** Whether a request of the worker is one of git's own for this repository. Null: it is not, and does not go out. */
export function allowed(r: Remote, method: string, url: string, pushing: boolean): { service: Service; first: boolean } | null {
  let u: URL;
  const own = new URL(workUrl(r));
  try { u = new URL(url); } catch { return null; }
  if (u.origin !== own.origin || u.username || u.password || u.hash) return null;
  for (const service of ['git-upload-pack', 'git-receive-pack'] as const) {
    if (service === 'git-receive-pack' && !pushing) continue;
    if (method === 'GET' && u.pathname === `${own.pathname}/info/refs` && u.search === `?service=${service}`) return { service, first: true };
    if (method === 'POST' && u.pathname === `${own.pathname}/${service}` && !u.search) return { service, first: false };
  }
  return null;
}
