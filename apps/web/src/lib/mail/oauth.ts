// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Mailboxes whose provider lets mail programs in only through its own sign-in (OAuth): Outlook.com, Hotmail, Live and
 * Microsoft 365. The person signs in at Microsoft in a window of Microsoft; this app never sees that password. What
 * comes back is exchanged by this page itself (authorization code with PKCE, no secret of the app), so the tokens
 * never pass GateCape's server either. They sign in to IMAP, POP3 and SMTP as XOAUTH2 (line.ts).
 *
 * Microsoft's rule for an app in a browser: the token that renews the others lives 24 hours from the sign-in, however
 * often it is renewed. So about once a day the window of Microsoft comes again.
 */
export interface Provider { id: 'microsoft'; name: string; authorize: string; token: string; scope: string; /** The only mail servers that ever get its tokens. */ hosts: string[] }
export interface Tokens { access: string; /** When `access` ends, ms. */ until: number; /** Renews `access`; from Microsoft for 24 hours. */ refresh?: string }
/** The sign-in is needed again: nothing to renew with, or the provider refused to renew. */
export class SignInAgain extends Error { constructor(message = 'Your provider wants you to sign in again.') { super(message); } }

const MICROSOFT: Provider = {
  id: 'microsoft', name: 'Microsoft',
  authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  // One resource in a token: Outlook's mail protocols. offline_access brings the token that renews.
  hosts: ['outlook.office365.com', 'smtp.office365.com', 'smtp-mail.outlook.com'],
  scope: 'https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/POP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access',
};
/** The browser tests play the provider themselves; only a development build reads this. */
function provider(): Provider {
  if (import.meta.env.DEV) { try { const t = localStorage.getItem('mail-test-oauth'); if (t) return { ...MICROSOFT, ...JSON.parse(t) }; } catch { /* the real one */ } }
  return MICROSOFT;
}
/**
 * A token opens the mailbox for an hour to whoever gets it, and a mailbox's servers can be edited or come from another
 * device. So a token is asked for, renewed and handed out only for a mailbox whose two servers are the provider's own;
 * every way to a token goes through here.
 */
export class NotItsServers extends Error { constructor(name: string) { super(`The sign-in at ${name} works only with ${name}\u2019s own mail servers. This mailbox names another server, so Mail does not sign in for it. Put the servers back in the settings of the mailbox, or choose "With a password".`); } }
function own(p: Provider, hosts: string[]): void {
  if (hosts.length !== 2 || !hosts.every((h) => p.hosts.includes(h.trim().toLowerCase().replace(/\.$/, '')))) throw new NotItsServers(p.name);
}
/** The page the provider sends the person back to. It must be registered at the provider letter for letter. */
export const backAddress = (): string => `${location.origin}/mail-signin.html`;

const b64url = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number): string => b64url(crypto.getRandomValues(new Uint8Array(n)));
const WAIT_MS = 10 * 60_000;

async function ask(p: Provider, clientId: string, body: Record<string, string>): Promise<Tokens> {
  let r: Response;
  try {
    r = await fetch(p.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, scope: p.scope, ...body }), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  } catch { throw new Error(`${p.name} could not be reached. Check the connection and try again.`); }
  const j = await r.json().catch(() => null) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; error?: unknown; error_description?: unknown } | null;
  if (!r.ok || !j || typeof j.access_token !== 'string') {
    if (j?.error === 'invalid_grant' || j?.error === 'interaction_required') throw new SignInAgain();
    throw new Error(`${p.name} did not let Mail in${typeof j?.error_description === 'string' ? `: ${j.error_description.split('\n')[0].slice(0, 300)}` : '.'}`);
  }
  const life = typeof j.expires_in === 'number' && j.expires_in > 0 ? j.expires_in : 3600;
  return { access: j.access_token, until: Date.now() + life * 1000, ...(typeof j.refresh_token === 'string' ? { refresh: j.refresh_token } : {}) };
}

/**
 * Opens the provider's window and waits for the person to come back. Call it straight from a press, or the browser
 * holds the window back. `address`: the mailbox, so that the provider offers the right account. `hosts`: its two
 * mail servers.
 */
export async function signIn(clientId: string, address: string, hosts: string[]): Promise<Tokens> {
  const p = provider();
  own(p, hosts);
  const state = random(24), verifier = random(48), back = backAddress();
  // The window first, before anything is awaited: a browser allows it only right after the press.
  const w = window.open('about:blank', 'gatecape-mail-signin', 'popup,width=520,height=680');
  if (!w) throw new Error('The browser did not open the sign-in window. Allow windows for this site and try again.');
  try {
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: back, response_mode: 'query', scope: p.scope, state, code_challenge: challenge, code_challenge_method: 'S256', login_hint: address, prompt: 'select_account' });
    // The page that comes back tells it over a channel of this site alone: no other site can listen or speak there.
    const channel = new BroadcastChannel('gatecape-mail-signin');
    const answer = new Promise<URLSearchParams>((done, fail) => {
      const end = (f: () => void) => { clearInterval(look); clearTimeout(late); channel.close(); f(); };
      const look = setInterval(() => { if (w.closed) setTimeout(() => end(() => fail(new SignInAgain(`The sign-in window was closed.${location.hostname === 'capetown-app.site' ? ` If ${p.name} wrote there about a redirect address: this older address of GateCape is not registered for the sign-in. Open Mail at gatecape.app instead.` : ''}`))), 600); }, 500);
      const late = setTimeout(() => end(() => fail(new SignInAgain('The sign-in took too long.'))), WAIT_MS);
      channel.onmessage = (e) => {
        const got = new URLSearchParams(typeof e.data === 'string' ? e.data : '');
        // Only the answer to this very question.
        if (got.get('state') === state) end(() => done(got));
      };
    });
    w.location.href = `${p.authorize}?${q}`;
    const got = await answer;
    const code = got.get('code');
    if (!code) throw new SignInAgain(got.get('error') === 'access_denied' ? `${p.name} was not allowed to let Mail in.` : `${p.name} did not let Mail in: ${(got.get('error_description') ?? got.get('error') ?? 'no answer').split('\n')[0].slice(0, 300)}`);
    return await ask(p, clientId, { grant_type: 'authorization_code', code, redirect_uri: back, code_verifier: verifier });
  } finally { try { w.close(); } catch { /* it is closed */ } }
}

/** Tokens that are good for a few minutes more, for a mailbox with these two mail servers: the ones given, or renewed ones. */
export async function fresh(clientId: string, t: Tokens, hosts: string[]): Promise<Tokens> {
  own(provider(), hosts);
  if (t.until - Date.now() > 5 * 60_000) return t;
  if (!t.refresh) throw new SignInAgain();
  const next = await ask(provider(), clientId, { grant_type: 'refresh_token', refresh_token: t.refresh });
  return { ...next, refresh: next.refresh ?? t.refresh };
}
