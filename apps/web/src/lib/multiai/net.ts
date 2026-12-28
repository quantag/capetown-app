// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import { PROVIDERS, type Provider } from './model';
import { VendorError, type Came, type Http } from './vendors';

/**
 * How a question leaves this device. Anthropic, OpenAI, Google and DeepSeek let a browser ask them directly, so
 * GateCape's server has no part in it. A service of the person's own choice mostly does not, and this page may connect
 * only to places its site names; so such a question goes over the encrypted line that the Tester uses
 * (lib/tester/line.ts), as a kind of its own: our server passes the bytes on and can read neither key, question nor answer.
 */
export const NEEDS = 'MultiAI asks the AIs with your own keys, which lie in your Vault. That works in GateCape, with a free account.';

/** Of a service of one's own choice: its line at our server. A model may think for minutes before its first word. */
const AI_LINE = { path: '/ai-line', wait: 175_000, why: {
  admins: 'On this GateCape server, services of your own choice are open only to its administrators.',
  busy: 'Too many questions in a short time. Please wait a minute and try again.',
  day: 'This account has asked services of its own choice as often as GateCape passes on in a day. Tomorrow it works again.',
  quiet: 'The service sent nothing for three minutes, so the line was closed.',
  long: 'The answer took longer than ten minutes, so the line was closed.',
  off: 'This GateCape server has no line to services of your own choice.',
  unauthorized: 'GateCape did not open the line: this device is signed out or not approved yet, or the server does not know this line yet. Try again in a few minutes.',
} };
const line: Http = async (a, stop) => {
  const [{ openLine, LineError }, { sendStream, HttpError }] = await Promise.all([import('../tester/line'), import('../tester/http')]);
  try {
    return await sendStream({ method: a.method, url: a.url, headers: [...a.headers, ['User-Agent', 'GateCape/1'], ['Accept', 'text/event-stream, application/json']], body: a.body ?? '' }, (t) => openLine(t, stop, AI_LINE));
  } catch (e) {
    stop?.throwIfAborted();
    if (e instanceof LineError || e instanceof HttpError) throw new VendorError(e.message);
    throw e;
  }
};

async function* bytes(r: Response, who: string, stop?: AbortSignal): AsyncGenerator<Uint8Array> {
  const reader = r.body?.getReader();
  if (!reader) return;
  try {
    for (;;) {
      let x: ReadableStreamReadResult<Uint8Array>;
      try { x = await reader.read(); } catch { stop?.throwIfAborted(); throw new VendorError(`The connection to ${who} broke off in the middle of the answer.`); }
      if (x.done) return;
      yield x.value;
    }
  } finally { void reader.cancel().catch(() => {}); }
}
const direct = (provider: Provider): Http => async (a, stop): Promise<Came> => {
  const who = PROVIDERS[provider].label, own = new URL(PROVIDERS[provider].site).origin;
  // A key goes to its own company and nowhere else, whatever a later change here might put into an address.
  if (new URL(a.url).origin !== own) throw new VendorError('This key is not for this address.');
  let shut = false;
  const seen = (e: SecurityPolicyViolationEvent) => { if (e.blockedURI.startsWith(own)) shut = true; };
  document.addEventListener('securitypolicyviolation', seen);
  try {
    // No cookies, no address of this page, nothing kept, and no way to some other place.
    const r = await fetch(a.url, { method: a.method, headers: a.headers, body: a.body, signal: stop, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' });
    return { status: r.status, body: bytes(r, who, stop) };
  } catch {
    stop?.throwIfAborted();
    await new Promise((ok) => setTimeout(ok, 0));
    // OpenAI does not let a page read why it refuses a question (seen 2026-12-28), but does for its list of models:
    // there it says whether the key is the reason.
    if (provider === 'openai' && a.method === 'POST' && !shut && navigator.onLine !== false) {
      const why = await fetch(`${own}/v1/models`, { headers: a.headers.filter(([k]) => /^authorization$/i.test(k)), signal: stop, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' }).catch(() => null);
      stop?.throwIfAborted();
      if (why && !why.ok) return { status: why.status, body: bytes(why, who, stop) };
      if (why) { void why.body?.cancel(); throw new VendorError('OpenAI refused this question and does not tell the browser why. Most often the account has no credit left, or this key may not use this model.'); }
    }
    throw new VendorError(shut ? `This GateCape site may not ask ${who} yet: its server needs an update.` : navigator.onLine === false ? 'This device is offline.' : `${who} could not be reached. Check your connection, and that nothing in the browser blocks ${new URL(own).host}.`);
  } finally { document.removeEventListener('securitypolicyviolation', seen); }
};
export function httpFor(provider: Provider): Http {
  if (isGuest()) throw needAccount(NEEDS);
  return provider === 'custom' ? line : direct(provider);
}
