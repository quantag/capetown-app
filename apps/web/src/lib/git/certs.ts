// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { readCert, type CertSays } from '../db/cert';
import type { Shown } from '../tester/line';
import type { Remote } from './remote';

/**
 * Certificates of git servers that browsers would not take: one that has run out, that is for another name, or that
 * the server signed itself. They are treated as DB treats a database's: shown to the person once with what is wrong and
 * the fingerprint, kept for that one server when accepted, and from then on only that very certificate will do. Another
 * one ends the connection, and there is no way to go on from there but to forget the kept one first, under Accounts.
 *
 * Nothing of a request is sent before this is settled, neither a token nor a password nor the name of a repository. The
 * question is asked with no connection open; after a yes a new one is made, and it must show the accepted certificate.
 *
 * A certificate in order that takes the place of a kept one becomes the kept one. It is then accepted as any kept one is,
 * also after it has run out, without a question: that is what keeping one certificate means, and is meant so.
 */
export interface Question { host: string; port: number; print: string; faults: string[]; says: CertSays | null }
export interface Certs {
  /** The fingerprint that was accepted for this server. */
  known: () => Promise<string | undefined>;
  ask: (q: Question, stop: AbortSignal) => Promise<boolean>;
  keep: (print: string) => Promise<unknown>;
}
export const placeOf = (r: { host: string; port?: number }) => `${r.host}:${r.port ?? 443}`;

/** Large public services. Their certificates are always in order, so a wrong one there is never a matter of taste. */
const PUBLIC = ['github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org', 'dev.azure.com', 'visualstudio.com', 'sr.ht', 'gitea.com'];
export const mayAccept = (host: string): boolean => !PUBLIC.some((p) => host === p || host.endsWith(`.${p}`));

const FAULTS: Record<string, string> = { expired: 'it has expired', early: 'it is not valid yet', name: 'it is for another name than this server’s', unknown: 'it is signed by nobody that browsers trust' };
const wrong = (faults: string[]) => faults.map((f) => FAULTS[f] ?? 'it cannot be checked').join(', and ');

/** Runs one request with the rules above. `run` is called again after a yes. */
export async function judged<T>(r: Pick<Remote, 'host' | 'port'>, certs: Certs, stop: AbortSignal, run: (cert: (c: Shown) => string | null) => Promise<T>): Promise<T> {
  for (let asked = false; ;) {
    const known = await certs.known();
    let open: Shown | null = null, renewed: string | null = null;
    try {
      const got = await run((c) => {
        if (c.trusted) { if (known && known !== c.print) renewed = c.print; return null; }
        if (!mayAccept(r.host)) return `The certificate of ${r.host} was not accepted: ${wrong(c.faults)}. Somebody may stand in between, so nothing was sent.`;
        if (known) return known === c.print ? null : `${r.host} shows another certificate than the one you accepted. Nothing was sent to it. If the certificate was renewed there, press “Forget” beside this server under Accounts; then the new one is shown to you.`;
        if (!asked) open = c;
        return `The certificate of ${r.host} was not accepted: ${wrong(c.faults)}. Nothing was sent to it.`;
      });
      // One that browsers take needs no question, and it is the one that counts from now on.
      if (renewed) await certs.keep(renewed);
      return got;
    } catch (e) {
      const c = open as Shown | null;
      if (!c || stop.aborted) throw e;
      asked = true;
      if (!(await certs.ask({ host: r.host, port: r.port ?? 443, print: c.print, faults: c.faults, says: readCert(c.der) }, stop))) throw e;
      await certs.keep(c.print);
    }
  }
}
